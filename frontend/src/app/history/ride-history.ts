import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { forkJoin } from 'rxjs';
import { toIsoDate } from '../core/dates';
import { PaymentEntry, RiderRef, Trip, TripSlot } from '../core/models';
import { PayState, payState } from '../core/payment';
import { formatAmount } from '../core/remind';
import { TripService, errorMessage } from '../core/trip.service';

type Range = 'THIS' | 'LAST' | 'CUSTOM';

interface Row {
  name: string;
  state: PayState;
  /** Money recorded for this ride, if any. */
  amount: number | null;
}

interface SlotRow {
  slot: TripSlot;
  riders: Row[];
  quickRide: number;
}

interface Day {
  date: string;
  weekday: string;
  day: string;
  slots: SlotRow[];
}

const SLOT_LABEL: Record<TripSlot, string> = { MORNING: '☀ Morning', EVENING: '☾ Evening' };

function monthStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/**
 * Ride history: every ride between two dates, newest first, with who rode and what they paid.
 * Uses whichever TripService is provided, so an admin's "Act as user" shows that user's rides.
 */
@Component({
  selector: 'app-ride-history',
  template: `
    <div class="chips" role="radiogroup" aria-label="Dates">
      <button type="button" role="radio" [attr.aria-checked]="range() === 'THIS'" [class.on]="range() === 'THIS'" (click)="range.set('THIS')">This month</button>
      <button type="button" role="radio" [attr.aria-checked]="range() === 'LAST'" [class.on]="range() === 'LAST'" (click)="range.set('LAST')">Last month</button>
      <button type="button" role="radio" [attr.aria-checked]="range() === 'CUSTOM'" [class.on]="range() === 'CUSTOM'" (click)="range.set('CUSTOM')">📅 Custom</button>
    </div>

    @if (range() === 'CUSTOM') {
      <div class="dates">
        <label>
          <small>From</small>
          <input type="date" [value]="customFrom()" [attr.max]="customTo()" (change)="setFrom($any($event.target).value)" />
        </label>
        <label>
          <small>To</small>
          <input type="date" [value]="customTo()" [attr.min]="customFrom()" (change)="setTo($any($event.target).value)" />
        </label>
      </div>
    }

    <p class="span">{{ spanLabel() }}</p>

    <div class="boxes">
      <div class="box"><strong>{{ sums().rides }}</strong><span>{{ sums().rides === 1 ? 'Ride' : 'Rides' }}</span></div>
      <div class="box"><strong>{{ sums().people }}</strong><span>People</span></div>
      <div class="box got"><strong>₹{{ fmt(sums().received) }}</strong><span>Received</span></div>
      <div class="box due"><strong>{{ sums().due }}</strong><span>To collect</span></div>
    </div>

    <input class="who" type="search" placeholder="🔍 Filter by person" aria-label="Filter by person" [value]="person()" (input)="person.set($any($event.target).value)" />

    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    } @else if (loading()) {
      <p class="empty">Loading…</p>
    } @else if (!days().length) {
      <p class="empty">{{ person().trim() ? 'No rides with ' + person().trim() + ' in these dates.' : 'No rides in these dates.' }}</p>
    }

    @for (d of days(); track d.date) {
      <article class="hday">
        <div class="dhead"><b>{{ d.day }}</b><span>{{ d.weekday }}</span></div>
        @for (s of d.slots; track s.slot) {
          <div class="srow">
            <span class="slot" [class.pm]="s.slot === 'EVENING'">{{ slotLabel[s.slot] }}</span>
            <div class="people">
              @for (r of s.riders; track r.name) {
                <span class="p" [class]="'p ' + r.state">
                  {{ r.name }}
                  @if (r.state === 'paid') {
                    <em>✓ {{ r.amount !== null ? '₹' + fmt(r.amount) : 'Paid' }}</em>
                  } @else if (r.state === 'due') {
                    <em>Not paid</em>
                  } @else {
                    <em>Upcoming</em>
                  }
                </span>
              }
              @if (s.quickRide) {
                <span class="p qr">Quick Ride{{ s.quickRide > 1 ? ' ×' + s.quickRide : '' }} <em>paid in app</em></span>
              }
              @if (!s.riders.length && !s.quickRide) {
                <span class="nobody">No riders</span>
              }
            </div>
          </div>
        }
      </article>
    }
  `,
  styleUrl: './ride-history.css',
})
export class RideHistory {
  private readonly api = inject(TripService);
  protected readonly fmt = formatAmount;
  protected readonly slotLabel = SLOT_LABEL;

  protected readonly range = signal<Range>('THIS');
  protected readonly customFrom = signal(toIsoDate(monthStart(new Date())));
  protected readonly customTo = signal(toIsoDate(new Date()));
  protected readonly person = signal('');
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  private readonly trips = signal<Trip[]>([]);
  private readonly paid = signal<Map<string, number>>(new Map());

  /** The dates shown: this month = 1st to today, last month = the whole month. */
  protected readonly span = computed<[string, string]>(() => {
    const now = new Date();
    if (this.range() === 'THIS') return [toIsoDate(monthStart(now)), toIsoDate(now)];
    if (this.range() === 'LAST') {
      const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return [toIsoDate(first), toIsoDate(new Date(now.getFullYear(), now.getMonth(), 0))];
    }
    return [this.customFrom(), this.customTo()];
  });

  protected readonly spanLabel = computed(() => {
    const [a, b] = this.span();
    const f = (iso: string) => {
      const [y, m, d] = iso.split('-').map(Number);
      return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    };
    return a === b ? f(a) : `${f(a)} – ${f(b)}`;
  });

  /** Rides newest first, narrowed to one person when the filter is filled in. */
  private readonly shown = computed(() => {
    const q = this.person().trim().toLowerCase();
    const sorted = [...this.trips()].sort(
      (a, b) => b.date.localeCompare(a.date) || (a.slot === b.slot ? 0 : a.slot === 'EVENING' ? -1 : 1),
    );
    if (!q) return sorted;
    return sorted
      .map((t) => ({ ...t, riders: t.riders.filter((r) => r.name.toLowerCase().includes(q)), quickRide: 0 }))
      .filter((t) => t.riders.length);
  });

  protected readonly days = computed<Day[]>(() => {
    const now = new Date();
    const out: Day[] = [];
    for (const t of this.shown()) {
      let day = out[out.length - 1];
      if (day?.date !== t.date) {
        const [y, m, d] = t.date.split('-').map(Number);
        const dt = new Date(y, m - 1, d);
        day = {
          date: t.date,
          weekday: dt.toLocaleDateString('en-IN', { weekday: 'long' }),
          day: dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
          slots: [],
        };
        out.push(day);
      }
      day.slots.push({
        slot: t.slot,
        quickRide: t.quickRide ?? 0,
        riders: t.riders.map((r: RiderRef) => ({
          name: r.name,
          state: payState(t, r, now),
          amount: this.paid().get(`${t.id}|${r.name.trim().toLowerCase()}`) ?? null,
        })),
      });
    }
    // Morning above evening within a day.
    for (const d of out) d.slots.sort((a, b) => (a.slot === b.slot ? 0 : a.slot === 'MORNING' ? -1 : 1));
    return out;
  });

  protected readonly sums = computed(() => {
    let people = 0;
    let due = 0;
    let received = 0;
    for (const d of this.days()) {
      for (const s of d.slots) {
        people += s.riders.length + s.quickRide;
        for (const r of s.riders) {
          if (r.state === 'due') due++;
          if (r.state === 'paid' && r.amount !== null) received += r.amount;
        }
      }
    }
    const rides = this.days().reduce((n, d) => n + d.slots.length, 0);
    return { rides, people, due, received: Math.round(received * 100) / 100 };
  });

  constructor() {
    effect(() => {
      const [from, to] = this.span();
      untracked(() => this.load(from, to));
    });
  }

  protected setFrom(v: string): void {
    if (!v) return;
    this.customFrom.set(v);
    if (v > this.customTo()) this.customTo.set(v);
  }

  protected setTo(v: string): void {
    if (!v) return;
    this.customTo.set(v);
    if (v < this.customFrom()) this.customFrom.set(v);
  }

  private load(from: string, to: string): void {
    this.loading.set(true);
    this.error.set('');
    forkJoin([this.api.list(from, to), this.api.ridePayments(from, to)]).subscribe({
      next: ([trips, pays]: [Trip[], PaymentEntry[]]) => {
        // Ignore an answer for dates no longer shown (the user tapped another filter meanwhile).
        const [f, t] = this.span();
        if (f !== from || t !== to) return;
        const map = new Map<string, number>();
        for (const p of pays) {
          const key = `${p.tripId}|${p.name.trim().toLowerCase()}`;
          map.set(key, (map.get(key) ?? 0) + Number(p.amount));
        }
        this.paid.set(map);
        this.trips.set(trips);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(errorMessage(err));
        this.loading.set(false);
      },
    });
  }
}
