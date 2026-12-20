import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { TripSlot } from '../core/models';

/** The WhatsApp group the message is meant for (WhatsApp lets you pick it; apps can't). */
export const CARPOOL_GROUP = 'Cherthala CarPoolers 2026';
const CAR_SEATS = 4;
const STORAGE_KEY = 'ride-tracker.share-seats';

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
  private readonly auth = inject(AuthService);
  readonly date = input.required<string>();
  readonly slot = input.required<TripSlot>();
  /** People already on each ride, to work out the seats left. */
  readonly taken = input<Record<TripSlot, number>>({ MORNING: 0, EVENING: 0 });
  readonly closed = output<void>();

  protected readonly group = CARPOOL_GROUP;
  protected readonly choice = signal<Choice>('MORNING');
  protected readonly legs = signal<Record<TripSlot, Leg>>({
    MORNING: this.leg('MORNING'),
    EVENING: this.leg('EVENING'),
  });
  protected readonly copied = signal(false);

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
    lines.push('', `Reply here if you'd like to join! – ${this.auth.username()}`);
    return lines.join('\n');
  });

  /** No phone number: WhatsApp opens its chat list so you can pick the group. */
  protected readonly link = computed(() => `https://wa.me/?text=${encodeURIComponent(this.message())}`);

  ngOnInit(): void {
    this.choice.set(this.slot());
    const t = this.taken();
    this.legs.update((l) => ({
      MORNING: { ...l.MORNING, seats: Math.max(0, CAR_SEATS - t.MORNING) },
      EVENING: { ...l.EVENING, seats: Math.max(0, CAR_SEATS - t.EVENING) },
    }));
  }

  protected title(slot: TripSlot): string {
    if (this.choice() !== 'BOTH') return slot === 'MORNING' ? '🌅 Morning' : '🌙 Evening';
    return slot === 'MORNING' ? '🌅 Going (morning)' : '🌙 Return (evening)';
  }

  protected takenHint(slot: TripSlot): string {
    const n = this.taken()[slot];
    return n ? `${CAR_SEATS} seats − ${n} already riding` : '';
  }

  protected set<K extends keyof Leg>(slot: TripSlot, key: K, value: Leg[K]): void {
    this.legs.update((l) => ({ ...l, [slot]: { ...l[slot], [key]: value } }));
    if (key === 'from' || key === 'to' || key === 'time') this.remember();
  }

  protected seats(slot: TripSlot, delta: number): void {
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

/** "Mon, 21 Dec" */
function dayLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "16:00" → "4:00 PM" */
export function timeLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
