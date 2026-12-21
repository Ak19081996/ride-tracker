import { TopBar } from '../core/top-bar';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { addDays, toIsoDate } from '../core/dates';
import { MarkPaidDialog, PayRide } from '../core/mark-paid-dialog';
import { PaymentEntry, TripSlot, UnrecordedPayment } from '../core/models';
import { NavTabs } from '../core/nav-tabs';
import { TripService, errorMessage } from '../core/trip.service';

type Filter = 'MONTH' | 'LAST' | 'ALL' | 'CUSTOM';

/** Payments received together (one "Mark as paid"). */
interface Batch {
  key: string;
  name: string;
  total: number;
  rides: { date: string; slot: TripSlot; amount: number }[];
}

interface Day {
  date: string;
  total: number;
  batches: Batch[];
}

/** The 💵 Tracker tab: money received, this month by default, filterable by dates. */
@Component({
  selector: 'app-tracker',
  imports: [TopBar, NavTabs, MarkPaidDialog],
  templateUrl: './tracker.html',
  styleUrls: ['../dashboard/dashboard.css', './tracker.css'],
})
export class TrackerPage implements OnInit {
  private readonly api = inject(TripService);
  protected readonly auth = inject(AuthService);

  protected readonly today = toIsoDate(new Date());
  private readonly monthStart = this.today.slice(0, 8) + '01';
  protected readonly monthName = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  protected readonly filter = signal<Filter>('MONTH');
  protected readonly customFrom = signal(this.monthStart);
  protected readonly customTo = signal(this.today);
  protected readonly entries = signal<PaymentEntry[]>([]);
  protected readonly month = signal<PaymentEntry[]>([]);
  protected readonly unrecorded = signal<UnrecordedPayment[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly open = signal<Set<string>>(new Set());
  protected readonly adding = signal<{ name: string; rides: PayRide[] } | null>(null);

  /** The dates shown, from the filter. */
  protected readonly range = computed(() => {
    switch (this.filter()) {
      case 'MONTH':
        return { from: this.monthStart, to: this.today };
      case 'LAST': {
        const firstThis = new Date(Number(this.monthStart.slice(0, 4)), Number(this.monthStart.slice(5, 7)) - 1, 1);
        const lastPrev = addDays(firstThis, -1);
        return { from: toIsoDate(lastPrev).slice(0, 8) + '01', to: toIsoDate(lastPrev) };
      }
      case 'ALL':
        return { from: '2000-01-01', to: '2100-12-31' };
      default: {
        const a = this.customFrom() || this.monthStart;
        const b = this.customTo() || this.today;
        return a <= b ? { from: a, to: b } : { from: b, to: a };
      }
    }
  });

  protected readonly monthTotals = computed(() => summary(this.month()));
  protected readonly totals = computed(() => summary(this.entries()));

  protected readonly days = computed<Day[]>(() => {
    const byDay = new Map<string, Map<string, Batch>>();
    for (const e of this.entries()) {
      const day = byDay.get(e.receivedOn) ?? new Map<string, Batch>();
      const key = `${e.batch}|${e.name.toLowerCase()}`;
      const b = day.get(key) ?? { key, name: e.name, total: 0, rides: [] };
      b.total = round(b.total + Number(e.amount));
      b.rides.push({ date: e.date, slot: e.slot, amount: Number(e.amount) });
      day.set(key, b);
      byDay.set(e.receivedOn, day);
    }
    return [...byDay.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, batches]) => {
        const list = [...batches.values()].map((b) => ({
          ...b,
          rides: b.rides.sort((x, y) => x.date.localeCompare(y.date) || (x.slot === 'MORNING' ? -1 : 1)),
        }));
        return { date, total: round(list.reduce((s, b) => s + b.total, 0)), batches: list };
      });
  });

  ngOnInit(): void {
    this.load(true);
  }

  protected setFilter(f: Filter): void {
    this.filter.set(f);
    this.load(false);
  }

  protected setCustom(which: 'from' | 'to', value: string): void {
    (which === 'from' ? this.customFrom : this.customTo).set(value);
    this.load(false);
  }

  protected toggle(key: string): void {
    this.open.update((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  protected addAmount(u: UnrecordedPayment): void {
    this.adding.set({ name: u.name, rides: [{ tripId: u.tripId, date: u.date, slot: u.slot }] });
  }

  protected onAdded(): void {
    this.adding.set(null);
    this.load(true);
  }

  /** Always loads the shown range; with `all`, also this month's total and rides without an amount. */
  private load(all: boolean): void {
    const { from, to } = this.range();
    this.loading.set(true);
    this.error.set('');
    forkJoin({
      list: this.api.payments(from, to),
      month: all ? this.api.payments(this.monthStart, this.today) : [null],
      unrecorded: all ? this.api.unrecorded() : [null],
    }).subscribe({
      next: ({ list, month, unrecorded }) => {
        // Ignore an older answer if the filter changed meanwhile.
        const now = this.range();
        if (now.from === from && now.to === to) this.entries.set(list);
        if (month) this.month.set(month);
        if (unrecorded) this.unrecorded.set(unrecorded);
        if (this.filter() === 'MONTH' && now.from === from) this.month.set(list);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  protected rupees(n: number): string {
    return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }

  /** "Mon, 21 Dec" */
  protected dayLabel(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  }

  /** "1 – 21 Dec", "28 Nov – 4 Dec" or "All dates" */
  protected rangeLabel(): string {
    if (this.filter() === 'ALL') return 'All dates';
    const { from, to } = this.range();
    const f = this.short(from);
    const t = this.short(to);
    if (from === to) return t;
    return from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))} – ${t}` : `${f} – ${t}`;
  }

  /** "3 rides · 15–17 Dec" or "Wed 16 Dec · 🌅 Morning" */
  protected ridesLabel(b: Batch): string {
    if (b.rides.length === 1) {
      const r = b.rides[0];
      return `${this.dayLabel(r.date).replace(',', '')} · ${r.slot === 'MORNING' ? '🌅 Morning' : '🌙 Evening'}`;
    }
    const first = b.rides[0].date;
    const last = b.rides[b.rides.length - 1].date;
    const span = first.slice(0, 7) === last.slice(0, 7) ? `${Number(first.slice(8))}–${this.short(last)}` : `${this.short(first)} – ${this.short(last)}`;
    return `${b.rides.length} rides · ${span}`;
  }

  protected initial(name: string): string {
    return name.trim().charAt(0).toUpperCase();
  }

  /** "21 Dec" */
  private short(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

function summary(list: PaymentEntry[]) {
  return {
    total: round(list.reduce((s, e) => s + Number(e.amount), 0)),
    rides: list.length,
    people: new Set(list.map((e) => e.name.toLowerCase())).size,
    payments: new Set(list.map((e) => `${e.batch}|${e.name.toLowerCase()}`)).size,
  };
}
