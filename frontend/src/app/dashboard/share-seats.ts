import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import { SHARE_LINK_KEY, SeatRequestsService, requestUrl } from '../requests/seat-requests.service';
import { TripSlot } from '../core/models';
import { RiderLetter } from '../core/month-event';

/** The WhatsApp group the message is meant for. */
export const CARPOOL_GROUP = 'Cherthala CarPoolers 2026';
/** Seats offered when nobody is riding yet. */
const CAR_SEATS = 3;
const STORAGE_KEY = 'ride-tracker.share-seats';
export const GROUP_LINK_KEY = 'ride-tracker.group-link';

/** A group invite link (chat.whatsapp.com/…) opens the group itself. */
export function isGroupLink(url: string): boolean {
  return /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+\/?(\?.*)?$/.test(url.trim());
}

interface Leg {
  from: string;
  to: string;
  time: string; // "08:00"
  withTime: boolean;
  withSeats: boolean;
  seats: number;
}

const DEFAULTS: Record<TripSlot, Pick<Leg, 'from' | 'to' | 'time'>> = {
  MORNING: { from: 'Panavally', to: 'Infopark Phase 1', time: '08:00' },
  EVENING: { from: 'Infopark Phase 1', to: 'Panavally', time: '16:00' },
};

type Choice = TripSlot | 'BOTH';

/** "Share seats" popup: writes a seats-available message and opens WhatsApp to send it. */
@Component({
  selector: 'app-share-seats',
  templateUrl: './share-seats.html',
  styleUrl: './share-seats.css',
})
export class ShareSeatsDialog implements OnInit {
  readonly date = input.required<string>();
  readonly slot = input.required<TripSlot>();
  /** People already on each ride, to work out the seats left. */
  readonly taken = input<Record<TripSlot, RiderLetter[]>>({ MORNING: [], EVENING: [] });
  readonly closed = output<void>();

  protected readonly group = CARPOOL_GROUP;
  /** Seat requests exist only with the Java backend (not on claude.ai). */
  protected readonly canRequest = environment.mode === 'server';
  private readonly requests = inject(SeatRequestsService);
  protected readonly requestLink = this.requests.link;
  /** Optional: add "Ask for a seat" with your request link to the message. Remembered on this phone. */
  protected readonly withLink = signal(this.canRequest && localStorage.getItem(SHARE_LINK_KEY) === 'on');
  /** Seats in the car: from your seat request link settings, else 3. */
  private readonly carSeats = signal(CAR_SEATS);
  /** The request link is in the message (ticked, and the link is on). */
  protected readonly linkIncluded = computed(() => this.withLink() && !!this.requestLink()?.enabled);
  /** Riders can ask for the ride(s) in the message once it's sent or copied. */
  private recordShare(): void {
    if (!this.linkIncluded()) return;
    const slots: TripSlot[] = this.choice() === 'BOTH' ? ['MORNING', 'EVENING'] : [this.choice() as TripSlot];
    void this.requests.shareRides(this.date(), slots);
  }
  protected readonly sharedFor = computed(() => {
    const c = this.choice();
    return `${dayLabel(this.date())} · ${c === 'BOTH' ? 'Morning and Evening' : c === 'MORNING' ? 'Morning' : 'Evening'}`;
  });
  private seatsTouched = false;
  protected readonly choice = signal<Choice>('MORNING');
  protected readonly legs = signal<Record<TripSlot, Leg>>({
    MORNING: this.leg('MORNING'),
    EVENING: this.leg('EVENING'),
  });
  protected readonly copied = signal(false);
  /** Saved invite link of the group (optional; only group admins may be able to get one). */
  protected readonly groupLink = signal(localStorage.getItem(GROUP_LINK_KEY) ?? '');
  protected readonly editingLink = signal(false);
  protected readonly linkError = signal(false);

  protected readonly shown = computed<TripSlot[]>(() =>
    this.choice() === 'BOTH' ? ['MORNING', 'EVENING'] : [this.choice() as TripSlot],
  );

  protected readonly message = computed(() => {
    const legs = this.legs();
    const lines = [`🚗 Seats available – ${dayLabel(this.date())}`];
    const block = (slot: TripSlot, title: string) => {
      const l = legs[slot];
      const out = [title, `📍 ${l.from.trim() || '?'} → ${l.to.trim() || '?'}`];
      if (l.withTime && l.time) out.push(`⏰ Leaving at ${timeLabel(l.time)}`);
      if (l.withSeats) out.push(`💺 ${l.seats} ${l.seats === 1 ? 'seat' : 'seats'} available`);
      return out;
    };
    if (this.choice() === 'BOTH') {
      lines.push('', ...block('MORNING', '🌅 Going (morning)'), '', ...block('EVENING', '🌙 Return (evening)'));
    } else {
      const slot = this.choice() as TripSlot;
      lines.push(...block(slot, slot === 'MORNING' ? '🌅 Morning ride' : '🌙 Evening ride'));
    }
    const link = this.requestLink();
    if (this.linkIncluded()) lines.push('', '🙋 Ask for a seat:', requestUrl(link!.token, this.date(), this.choice()));
    return lines.join('\n');
  });

  /** With the group link the group opens (message copied to paste); otherwise WhatsApp's Send to list. */
  protected readonly link = computed(() =>
    this.groupLink() ? this.groupLink() : `https://wa.me/?text=${encodeURIComponent(this.message())}`,
  );

  ngOnInit(): void {
    this.choice.set(this.slot());
    this.fillSeats();
    if (this.canRequest) {
      this.requests.loadLink().subscribe({
        next: (l) => {
          this.carSeats.set(l.seats);
          if (!this.seatsTouched) this.fillSeats();
        },
        error: () => {},
      });
    }
  }

  private fillSeats(): void {
    const t = this.taken();
    const seats = this.carSeats();
    this.legs.update((l) => ({
      MORNING: { ...l.MORNING, seats: Math.max(0, seats - t.MORNING.length) },
      EVENING: { ...l.EVENING, seats: Math.max(0, seats - t.EVENING.length) },
    }));
  }

  protected setWithLink(on: boolean): void {
    this.withLink.set(on);
    localStorage.setItem(SHARE_LINK_KEY, on ? 'on' : 'off');
  }

  protected title(slot: TripSlot): string {
    if (this.choice() !== 'BOTH') return slot === 'MORNING' ? '🌅 Morning' : '🌙 Evening';
    return slot === 'MORNING' ? '🌅 Going (morning)' : '🌙 Return (evening)';
  }

  protected seatsHint(slot: TripSlot): string {
    const n = this.taken()[slot].length;
    const seats = this.carSeats();
    return `${n} · ${seats} − ${n} = ${Math.max(0, seats - n)} seats`;
  }

  /** Group link mode: copy the message first so it can be pasted in the group. */
  /** Sending hands over to WhatsApp, so the popup closes: it's gone when you come back. */
  protected onSend(): void {
    this.recordShare();
    if (this.groupLink()) void this.copy();
    // A moment later, so the copy and the WhatsApp link both go through first.
    setTimeout(() => this.closed.emit(), 400);
  }

  protected saveLink(value: string): void {
    const v = value.trim();
    if (v && !isGroupLink(v)) {
      this.linkError.set(true);
      return;
    }
    if (v) localStorage.setItem(GROUP_LINK_KEY, v);
    else localStorage.removeItem(GROUP_LINK_KEY);
    this.groupLink.set(v);
    this.linkError.set(false);
    this.editingLink.set(false);
  }

  protected set<K extends keyof Leg>(slot: TripSlot, key: K, value: Leg[K]): void {
    this.legs.update((l) => ({ ...l, [slot]: { ...l[slot], [key]: value } }));
    if (key === 'from' || key === 'to' || key === 'time') this.remember();
  }

  protected seats(slot: TripSlot, delta: number): void {
    this.seatsTouched = true;
    const n = Math.min(7, Math.max(0, this.legs()[slot].seats + delta));
    this.set(slot, 'seats', n);
  }

  protected swap(slot: TripSlot): void {
    const l = this.legs()[slot];
    this.legs.update((all) => ({ ...all, [slot]: { ...l, from: l.to, to: l.from } }));
    this.remember();
  }

  protected reset(): void {
    localStorage.removeItem(STORAGE_KEY);
    this.legs.update((l) => ({
      MORNING: { ...l.MORNING, ...DEFAULTS.MORNING },
      EVENING: { ...l.EVENING, ...DEFAULTS.EVENING },
    }));
  }

  protected async copy(): Promise<void> {
    this.recordShare();
    try {
      await navigator.clipboard.writeText(this.message());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      /* clipboard not allowed: nothing to do */
    }
  }

  /** Your edited places and times are remembered on this phone for next time. */
  private remember(): void {
    const l = this.legs();
    const pick = (x: Leg) => ({ from: x.from, to: x.to, time: x.time });
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ MORNING: pick(l.MORNING), EVENING: pick(l.EVENING) }));
  }

  private leg(slot: TripSlot): Leg {
    let saved: Partial<Leg> = {};
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')[slot] ?? {};
    } catch {
      /* ignore */
    }
    return { ...DEFAULTS[slot], ...saved, withTime: true, withSeats: true, seats: CAR_SEATS };
  }
}

/** The leaving time saved in Share seats for a ride ("08:00"), or the usual one. */
export function leavingTime(slot: TripSlot): string {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')[slot]?.time;
    if (typeof saved === 'string' && /^\d{2}:\d{2}$/.test(saved)) return saved;
  } catch {
    /* ignore */
  }
  return DEFAULTS[slot].time;
}

/** "Mon, 21 Dec" */
export function dayLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "16:00" → "4:00 PM" */
export function timeLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
