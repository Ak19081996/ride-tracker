import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { NavTabs } from '../core/nav-tabs';
import { prettyDate } from '../core/dates';
import { RiderRef, Trip, TripSlot, tripCount } from '../core/models';
import { PayState, payState, rideTaken } from '../core/payment';
import { formatPhone } from '../core/phone';
import { TripService, errorMessage } from '../core/trip.service';

interface DayGroup {
  date: string;
  label: string;
  trips: Trip[];
}

interface MonthGroup {
  key: string;
  label: string;
  days: DayGroup[];
}

const SLOT: Record<TripSlot, { icon: string; label: string }> = {
  MORNING: { icon: '🌅', label: 'Morning' },
  EVENING: { icon: '🌙', label: 'Evening' },
};

/** Every trip, newest first, with a paid / need-to-pay switch for each WhatsApp rider. */
@Component({
  selector: 'app-payments',
  imports: [NavTabs],
  templateUrl: './payments.html',
  styleUrls: ['../dashboard/dashboard.css', './payments.css'],
})
export class PaymentsPage implements OnInit {
  private readonly api = inject(TripService);
  protected readonly auth = inject(AuthService);
  protected readonly formatPhone = formatPhone;
  protected readonly tripCount = tripCount;
  protected readonly slot = SLOT;

  protected readonly trips = signal<Trip[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly filter = signal<'ALL' | 'DUE'>('ALL');
  /**
   * Trips shown under "Need to pay". Fixed when the filter is chosen, so a trip
   * doesn't vanish the moment its last rider is marked paid.
   */
  private readonly dueIds = signal<Set<Trip['id']>>(new Set());
  /** Riders whose change is being saved, as "tripId|name". */
  protected readonly saving = signal<Set<string>>(new Set());

  protected readonly totals = computed(() => {
    const now = new Date();
    const count: Record<PayState, number> = { due: 0, paid: 0, upcoming: 0 };
    for (const t of this.trips()) for (const r of t.riders) count[payState(t, r, now)]++;
    return { ...count, trips: this.trips().length };
  });

  protected readonly months = computed<MonthGroup[]>(() => {
    const due = this.dueIds();
    const list = this.trips()
      .filter((t) => this.filter() === 'ALL' || due.has(t.id))
      .sort((a, b) => b.date.localeCompare(a.date) || (a.slot === 'MORNING' ? -1 : 1));
    const months: MonthGroup[] = [];
    for (const t of list) {
      const key = t.date.slice(0, 7);
      let month = months[months.length - 1];
      if (month?.key !== key) {
        const [y, m] = key.split('-').map(Number);
        const label = new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
        month = { key, label, days: [] };
        months.push(month);
      }
      let day = month.days[month.days.length - 1];
      if (day?.date !== t.date) {
        day = { date: t.date, label: prettyDate(t.date), trips: [] };
        month.days.push(day);
      }
      day.trips.push(t);
    }
    return months;
  });

  ngOnInit(): void {
    this.api.list('2000-01-01', '2100-12-31').subscribe({
      next: (list) => {
        this.trips.set(list);
        this.loading.set(false);
        this.captureDue();
      },
      error: (err) => {
        this.error.set(errorMessage(err));
        this.loading.set(false);
      },
    });
  }

  protected setFilter(f: 'ALL' | 'DUE'): void {
    this.captureDue();
    this.filter.set(f);
  }

  private captureDue(): void {
    // "Need to pay" = rides already taken with someone not paid.
    const now = new Date();
    this.dueIds.set(
      new Set(this.trips().filter((t) => rideTaken(t, now) && t.riders.some((r) => !r.paid)).map((t) => t.id)),
    );
  }

  /** Colour of a rider's button: red not paid, green paid, yellow upcoming. */
  protected state(trip: Trip, rider: RiderRef): PayState {
    return payState(trip, rider);
  }

  protected savingKey(trip: Trip, rider: RiderRef): string {
    return `${trip.id}|${rider.name.toLowerCase()}`;
  }

  /** Tap to switch between "Need to pay" and "Paid". Shows the change at once and undoes it if saving fails. */
  protected toggle(trip: Trip, rider: RiderRef): void {
    const key = this.savingKey(trip, rider);
    if (this.saving().has(key)) return;
    const paid = !rider.paid;
    this.setRiderPaid(trip.id, rider.name, paid);
    this.saving.update((s) => new Set(s).add(key));
    this.error.set('');
    this.api.setPaid(trip.id, rider.name, paid).subscribe({
      next: (saved) => {
        this.trips.update((list) => list.map((t) => (t.id === saved.id ? saved : t)));
        this.doneSaving(key);
      },
      error: (err) => {
        this.setRiderPaid(trip.id, rider.name, !paid);
        this.error.set(`Couldn't update ${rider.name}: ${errorMessage(err)}`);
        this.doneSaving(key);
      },
    });
  }

  private setRiderPaid(id: Trip['id'], name: string, paid: boolean): void {
    this.trips.update((list) =>
      list.map((t) =>
        t.id !== id ? t : { ...t, riders: t.riders.map((r) => (r.name === name ? { ...r, paid } : r)) },
      ),
    );
  }

  private doneSaving(key: string): void {
    this.saving.update((s) => {
      const next = new Set(s);
      next.delete(key);
      return next;
    });
  }
}
