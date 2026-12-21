import { Injectable } from '@angular/core';
import { Observable, defer, throwError, firstValueFrom } from 'rxjs';
import { PaidItem, PaymentEntry, Rider, RiderRef, Trip, TripRequest, TripSlot, UnrecordedPayment } from './models';
import { normalizePhone } from './phone';
import { FriendlyError, TripService } from './trip.service';

/* Minimal typing for the claude.ai artifact runtime (only what this file uses). */
interface DocSnap {
  id: string;
  exists: boolean;
  data(): Record<string, unknown> | undefined;
}
interface DocRef {
  get(): Promise<DocSnap>;
  set(data: Record<string, unknown>): Promise<void>;
  delete(): Promise<void>;
}
interface Query {
  where(field: string, op: string, value: unknown): Query;
  get(): Promise<{ docs: DocSnap[] }>;
}
interface Db {
  doc(path: string): DocRef;
  collection(path: string): Query;
}
declare global {
  interface Window {
    claude?: { use(name: string): Promise<unknown> };
  }
}

const TIMEOUT_MS = 10_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const DIRECTORY = 'people/directory';

/** Saved phone numbers, keyed by lower-cased name. */
type Directory = Record<string, { name: string; phone: string | null }>;

/**
 * Saves trips in the claude.ai artifact's own storage.
 * - One document per trip at trips/<date>_<slot>, so a day can only ever hold
 *   one Morning and one Evening trip. Its riders are stored as names, and the
 *   lower-cased names of those who paid as `paid`.
 * - Phone numbers live in one document, people/directory, keyed by name.
 */
@Injectable()
export class ClaudeDbTripService extends TripService {
  private dbPromise?: Promise<Db | null>;

  list(from: string, to: string): Observable<Trip[]> {
    return defer(async () => {
      const db = await this.db();
      const [snap, dir] = await Promise.all([
        timed(db.collection('trips').where('date', '>=', from).where('date', '<=', to).get()),
        this.directory(db),
      ]);
      return snap.docs
        .map((d) => toTrip(d, dir))
        .filter((t): t is Trip => !!t)
        .sort((a, b) => a.date.localeCompare(b.date) || slotOrder(a.slot) - slotOrder(b.slot));
    });
  }

  create(req: TripRequest): Observable<Trip> {
    return defer(async () => {
      const db = await this.db();
      const body = toBody(req);
      const ref = db.doc(`trips/${docId(body.date, body.slot)}`);
      if ((await timed(ref.get())).exists) throw conflict(body.date, body.slot);
      await timed(ref.set({ ...stored(body, []), createdAt: new Date().toISOString() }));
      return { id: docId(body.date, body.slot), ...body, riders: await this.savePhones(db, body.riders, []) };
    });
  }

  update(id: Trip['id'], req: TripRequest): Observable<Trip> {
    return defer(async () => {
      const db = await this.db();
      const body = toBody(req);
      const oldRef = db.doc(`trips/${String(id)}`);
      const old = await timed(oldRef.get());
      const createdAt = (old.data()?.['createdAt'] as string) ?? new Date().toISOString();
      // Paid is final: someone who has paid stays on the trip.
      const names = new Set(body.riders.map((r) => r.name.toLowerCase()));
      const paid = paidNames(old.data());
      const dropped = paid.find((n) => !names.has(n));
      if (dropped) throw new FriendlyError(`${dropped} has paid for this ride, so they can't be removed.`);
      const newId = docId(body.date, body.slot);
      if (newId === String(id)) {
        await timed(oldRef.set({ ...stored(body, paid), createdAt }));
      } else {
        const newRef = db.doc(`trips/${newId}`);
        if ((await timed(newRef.get())).exists) throw conflict(body.date, body.slot);
        await timed(newRef.set({ ...stored(body, paid), createdAt }));
        await timed(oldRef.delete());
      }
      return { id: newId, ...body, riders: await this.savePhones(db, body.riders, paid) };
    });
  }

  delete(id: Trip['id']): Observable<void> {
    return defer(async () => {
      const db = await this.db();
      const ref = db.doc(`trips/${String(id)}`);
      if (paidNames((await timed(ref.get())).data()).length) {
        throw new FriendlyError("Can't delete this ride: someone has paid for it.");
      }
      await timed(ref.delete());
    });
  }

  move(id: Trip['id'], date: string): Observable<Trip> {
    return defer(async () => {
      const db = await this.db();
      const [snap, dir] = await Promise.all([timed(db.doc(`trips/${String(id)}`).get()), this.directory(db)]);
      const trip = toTrip(snap, dir);
      if (!trip) throw new FriendlyError('Trip not found');
      const req: TripRequest = {
        date,
        slot: trip.slot,
        riders: trip.riders.map((r) => ({ name: r.name, phone: r.phone })),
        quickRide: trip.quickRide,
      };
      return await firstValueFrom(this.update(id, req));
    });
  }

  setPaid(id: Trip['id'], name: string, paid: boolean): Observable<Trip> {
    return defer(async () => {
      const db = await this.db();
      const ref = db.doc(`trips/${String(id)}`);
      const [snap, dir] = await Promise.all([timed(ref.get()), this.directory(db)]);
      const trip = toTrip(snap, dir);
      if (!trip) throw new FriendlyError('Trip not found');
      const key = name.trim().replace(/\s+/g, ' ').toLowerCase();
      if (!trip.riders.some((r) => r.name.toLowerCase() === key)) throw new FriendlyError(`${name} isn't on this trip`);
      const set = new Set(paidNames(snap.data()));
      if (paid) set.add(key);
      else if (set.has(key)) throw new FriendlyError(`${name} has already paid. Paid can't be changed back.`);
      await timed(ref.set({ ...snap.data(), paid: [...set] }));
      return { ...trip, riders: trip.riders.map((r) => ({ ...r, paid: set.has(r.name.toLowerCase()) })) };
    });
  }

  /** One document per paid ride: payments/<tripId>__<name>. */
  recordPayment(receivedOn: string, items: PaidItem[]): Observable<Trip[]> {
    return defer(async () => {
      const db = await this.db();
      const batch = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const changed = new Map<string, Trip>();
      for (const item of items) {
        const ref = db.doc(`payments/${payDocId(item.tripId, item.name)}`);
        if ((await timed(ref.get())).exists) throw new FriendlyError(`${item.name}'s payment is already recorded.`);
        const tripSnap = await timed(db.doc(`trips/${String(item.tripId)}`).get());
        const trip = toTrip(tripSnap);
        if (!trip) throw new FriendlyError('Trip not found');
        const key = item.name.trim().replace(/\s+/g, ' ').toLowerCase();
        if (!paidNames(tripSnap.data()).includes(key)) {
          changed.set(String(item.tripId), await firstValueFrom(this.setPaid(item.tripId, item.name, true)));
        }
        await timed(
          ref.set({
            tripId: String(item.tripId),
            date: trip.date,
            slot: trip.slot,
            name: item.name,
            amount: Math.round(item.amount * 100) / 100,
            receivedOn,
            batch,
            createdAt: new Date().toISOString(),
          }),
        );
      }
      return [...changed.values()];
    });
  }

  payments(from: string, to: string): Observable<PaymentEntry[]> {
    return defer(async () => {
      const db = await this.db();
      const snap = await timed(db.collection('payments').where('receivedOn', '>=', from).where('receivedOn', '<=', to).get());
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentEntry, 'id'> & { createdAt?: string }) }))
        .sort((a, b) => b.receivedOn.localeCompare(a.receivedOn) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
        .map(({ createdAt: _c, ...p }) => p as PaymentEntry);
    });
  }

  ridePayments(from: string, to: string): Observable<PaymentEntry[]> {
    return defer(async () => {
      const db = await this.db();
      const snap = await timed(db.collection('payments').get());
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentEntry, 'id'> & { createdAt?: string }) }))
        .filter((p) => p.date >= from && p.date <= to)
        .map(({ createdAt: _c, ...p }) => p as PaymentEntry);
    });
  }

  unrecorded(): Observable<UnrecordedPayment[]> {
    return defer(async () => {
      const db = await this.db();
      const [trips, pays] = await Promise.all([
        timed(db.collection('trips').get()),
        timed(db.collection('payments').get()),
      ]);
      const recorded = new Set(pays.docs.map((d) => d.id));
      const out: UnrecordedPayment[] = [];
      for (const t of trips.docs.map((d) => toTrip(d)).filter((t): t is Trip => !!t)) {
        for (const r of t.riders) {
          if (r.paid && !recorded.has(payDocId(t.id, r.name))) out.push({ tripId: t.id, date: t.date, slot: t.slot, name: r.name });
        }
      }
      return out.sort((a, b) => a.date.localeCompare(b.date) || slotOrder(a.slot) - slotOrder(b.slot));
    });
  }

  // The claude.ai copy has no People page; people come from past trips.
  addPerson(): Observable<Rider> {
    return throwError(() => new FriendlyError('Saving people is available in the full app only.'));
  }

  updatePerson(): Observable<Rider> {
    return throwError(() => new FriendlyError('Editing people is available in the full app only.'));
  }

  deletePerson(): Observable<void> {
    return throwError(() => new FriendlyError('Removing people is available in the full app only.'));
  }

  /** Everyone who has ridden, taken from saved trips (for name suggestions). */
  riders(): Observable<Rider[]> {
    return defer(async () => {
      const db = await this.db();
      const [snap, dir] = await Promise.all([timed(db.collection('trips').get()), this.directory(db)]);
      const people = new Map<string, RiderRef>();
      for (const t of snap.docs.map((d) => toTrip(d, dir))) {
        t?.riders.forEach((r) => people.has(r.name.toLowerCase()) || people.set(r.name.toLowerCase(), r));
      }
      return [...people.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, r], i) => ({ id: i + 1, name: r.name, phone: r.phone ?? null }));
    });
  }

  private async directory(db: Db): Promise<Directory> {
    const snap = await timed(db.doc(DIRECTORY).get());
    const people = snap.data()?.['people'];
    return people && typeof people === 'object' ? { ...(people as Directory) } : {};
  }

  /** Saves any new or changed phone numbers; returns the riders with their current phones. */
  private async savePhones(db: Db, riders: RiderRef[], paid: string[]): Promise<RiderRef[]> {
    const dir = await this.directory(db);
    let changed = false;
    for (const r of riders) {
      const key = r.name.toLowerCase();
      if (r.phone && dir[key]?.phone !== r.phone) {
        dir[key] = { name: r.name, phone: r.phone };
        changed = true;
      }
    }
    if (changed) await timed(db.doc(DIRECTORY).set({ people: dir }));
    const paidSet = new Set(paid);
    return riders.map((r) => ({
      name: r.name,
      phone: r.phone ?? dir[r.name.toLowerCase()]?.phone ?? null,
      paid: paidSet.has(r.name.toLowerCase()),
    }));
  }

  private async db(): Promise<Db> {
    this.dbPromise ??= window.claude
      ? (window.claude.use('db') as Promise<Db | null>)
      : Promise.resolve(null);
    const db = await timed(this.dbPromise, 20_000);
    if (!db) throw new FriendlyError('Storage is not available. Make sure you are signed in to Claude.');
    return db;
  }
}

function payDocId(tripId: Trip['id'], name: string): string {
  return `${String(tripId)}__${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

function docId(date: string, slot: TripSlot): string {
  return `${date}_${slot}`;
}

function slotOrder(slot: TripSlot): number {
  return slot === 'MORNING' ? 0 : 1;
}

function conflict(date: string, slot: TripSlot): FriendlyError {
  return new FriendlyError(`${slot === 'MORNING' ? 'A morning' : 'An evening'} trip already exists on ${date}`);
}

/** Validates and tidies a request the same way the Java backend does. */
type Body = { date: string; slot: TripSlot; riders: RiderRef[]; quickRide: number };

function toBody(req: TripRequest): Body {
  if (!DATE_RE.test(req.date)) throw new FriendlyError('Pick a valid date');
  if (req.slot !== 'MORNING' && req.slot !== 'EVENING') throw new FriendlyError('Pick Morning or Evening');
  const unique = new Map<string, RiderRef>();
  for (const raw of req.riders ?? []) {
    const name = String(raw?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
    if (!name) continue;
    const phone = normalizePhone(raw?.phone);
    if (phone === undefined) throw new FriendlyError(`Phone number for ${name} doesn't look right`);
    const prev = unique.get(name.toLowerCase());
    unique.set(name.toLowerCase(), { name: prev?.name ?? name, phone: phone ?? prev?.phone ?? null });
  }
  const quickRide = Math.trunc(Number(req.quickRide ?? 0));
  if (!(quickRide >= 0 && quickRide <= 20)) throw new FriendlyError('Quick Ride riders must be between 0 and 20');
  if (!unique.size && !quickRide) throw new FriendlyError('Add at least one person');
  return { date: req.date, slot: req.slot, riders: [...unique.values()], quickRide };
}

/** What a trip document holds: riders as plain names (phones are kept in the directory). */
function stored(body: Body, paid: string[]) {
  return { date: body.date, slot: body.slot, riders: body.riders.map((r) => r.name), quickRide: body.quickRide, paid };
}

/** Lower-cased names of the riders who paid, as stored on a trip document. */
function paidNames(d: Record<string, unknown> | undefined): string[] {
  const list = d?.['paid'];
  return Array.isArray(list) ? list.map((n) => String(n).toLowerCase()) : [];
}

function toTrip(snap: DocSnap, dir: Directory = {}): Trip | null {
  const d = snap.data();
  if (!snap.exists || !d) return null;
  const date = String(d['date'] ?? '');
  const slot = d['slot'];
  if (!DATE_RE.test(date) || (slot !== 'MORNING' && slot !== 'EVENING')) return null;
  const names = Array.isArray(d['riders']) ? d['riders'].map((r) => String(r)) : [];
  const paid = new Set(paidNames(d));
  const riders = names.map((name) => ({
    name,
    phone: dir[name.toLowerCase()]?.phone ?? null,
    paid: paid.has(name.toLowerCase()),
  }));
  const quickRide = Number.isInteger(d['quickRide']) ? Math.max(0, d['quickRide'] as number) : 0;
  return { id: snap.id, date, slot, riders, quickRide };
}

function timed<T>(p: Promise<T>, ms = TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new FriendlyError("Can't reach storage right now. Check your connection and try again.")),
      ms,
    );
    p.then(
      (v) => (clearTimeout(timer), resolve(v)),
      (e) => (clearTimeout(timer), reject(e)),
    );
  });
}
