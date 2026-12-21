import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { toIsoDate } from './dates';
import { PaidItem, Trip } from './models';
import { rideTaken } from './payment';
import { rideLabel } from './remind';
import { TripService, errorMessage } from './trip.service';

/** One ride a person hasn't paid for yet. */
export interface PayRide {
  tripId: Trip['id'];
  date: string;
  slot: Trip['slot'];
}

/** Rides this person has taken and not paid for (oldest first), with their trip ids. */
export function ridesToPay(trips: Trip[], name: string, now = new Date()): PayRide[] {
  const key = name.trim().toLowerCase();
  return trips
    .filter((t) => rideTaken(t, now) && t.riders.some((r) => r.name.trim().toLowerCase() === key && !r.paid))
    .map((t) => ({ tripId: t.id, date: t.date, slot: t.slot }))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.slot === 'MORNING' ? -1 : 1));
}

const LAST_FARE_KEY = 'ride-tracker.last-fare';
const QUICK_FARES = [100, 110, 120];

/** "120", "₹ 1,200" or "100.5" → number; NaN when empty or not a number. */
function money(raw: string): number {
  const t = String(raw ?? '').replace(/[,₹\s]/g, '');
  return t === '' ? NaN : Number(t);
}

function validAmount(n: number): boolean {
  return Number.isFinite(n) && n > 0 && n <= 100000;
}

function rupees(n: number): string {
  return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

/**
 * "Mark as paid" popup, used on Payments and People, and in the Tracker to add the amount
 * for a ride paid before amounts were recorded (mode "record").
 * Asks how much was received and when. With one ride: one amount. With several, "Mark all"
 * (ticked by default) takes one total; unticked, each chosen ride gets its own amount.
 * Paid is final: only an admin can set it back.
 */
@Component({
  selector: 'app-mark-paid-dialog',
  template: `
    <div class="backdrop" (click)="close()"></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="paid-title">
      <div class="sheet-head">
        <h2 id="paid-title">{{ title() }}</h2>
        <button type="button" class="icon-btn" aria-label="Close" (click)="close()">✕</button>
      </div>
      <div class="sheet-body">
        @if (single()) {
          <p class="muted-line">{{ label(rides()[0]) }}</p>
          <div class="two">
            <div>
              <label for="amt-one">Amount received</label>
              <div class="money"><span>₹</span><input id="amt-one" type="text" inputmode="decimal" placeholder="0" [value]="one()" (input)="one.set($any($event.target).value)" /></div>
            </div>
            <div>
              <label for="recv-on">Received on</label>
              <input id="recv-on" class="date" type="date" [max]="today" [value]="receivedOn()" (change)="receivedOn.set($any($event.target).value)" />
            </div>
          </div>
          <div class="quick">
            @for (f of fares; track f) {
              <button type="button" [class.on]="money(one()) === f" (click)="one.set('' + f)">₹{{ f }}</button>
            }
          </div>
        } @else {
          <p class="muted-line">{{ rides().length }} rides to pay · {{ range() }}</p>
          <label class="all">
            <input type="checkbox" [checked]="all()" (change)="setAll($any($event.target).checked)" />
            Mark all {{ rides().length }} rides as paid
          </label>
          @if (all()) {
            <div class="two top">
              <div>
                <label for="amt-total">Total received</label>
                <div class="money"><span>₹</span><input id="amt-total" type="text" inputmode="decimal" placeholder="0" [value]="total()" (input)="total.set($any($event.target).value)" /></div>
              </div>
              <div>
                <label for="recv-on">Received on</label>
                <input id="recv-on" class="date" type="date" [max]="today" [value]="receivedOn()" (change)="receivedOn.set($any($event.target).value)" />
              </div>
            </div>
            <div class="quick">
              @for (f of fares; track f) {
                <button type="button" [class.on]="money(total()) === f * rides().length" (click)="total.set('' + f * rides().length)">₹{{ f }} × {{ rides().length }}</button>
              }
            </div>
            <div class="list">
              @for (r of rides(); track r.tripId) {
                <div class="row">
                  <span class="d">{{ day(r.date) }}<small [class.evening]="r.slot === 'EVENING'">{{ r.slot === 'MORNING' ? '🌅 Morning' : '🌙 Evening' }}</small></span>
                </div>
              }
            </div>
          } @else {
            <p class="sum-line">
              <span>Pick the rides that are paid, and the amount for each</span>
              <button type="button" class="link" (click)="selectAll()">Select all</button>
            </p>
            <div class="list">
              @for (r of rides(); track r.tripId) {
                <div class="row" [class.sel]="picked().has(r.tripId)">
                  <input type="checkbox" [attr.aria-label]="'Paid for ' + day(r.date) + ' ' + r.slot.toLowerCase()" [checked]="picked().has(r.tripId)" (change)="toggle(r.tripId)" />
                  <span class="d">{{ day(r.date) }}<small [class.evening]="r.slot === 'EVENING'">{{ r.slot === 'MORNING' ? '🌅 Morning' : '🌙 Evening' }}</small></span>
                  <span class="amt" [class.off]="!picked().has(r.tripId)">
                    <span>₹</span>
                    <input type="text" inputmode="decimal" [attr.aria-label]="'Amount for ' + day(r.date)" [disabled]="!picked().has(r.tripId)" [value]="picked().has(r.tripId) ? (each()[r.tripId] ?? '') : ''" (input)="setEach(r.tripId, $any($event.target).value)" />
                  </span>
                </div>
              }
            </div>
            <label for="recv-on">Received on</label>
            <input id="recv-on" class="date" type="date" [max]="today" [value]="receivedOn()" (change)="receivedOn.set($any($event.target).value)" />
            <p class="tot"><span>Total · {{ count() }} {{ count() === 1 ? 'ride' : 'rides' }}</span><b>{{ sum() !== null ? rupees(sum()!) : '—' }}</b></p>
          }
        }

        @if (error()) {
          <p class="err" role="alert">{{ error() }}</p>
        }

        <div class="btns">
          <button type="button" class="btn green" [disabled]="busy() || !count()" (click)="save()">
            {{ busy() ? 'Saving…' : buttonText() }}
          </button>
        </div>
        <p class="small-hint">
          @if (mode() === 'record') {
            Paid earlier: this adds the amount to the 💵 Tracker. It can be entered once.
          } @else {
            🔒 Paid can't be changed back.
            @if (!single() && !all() && count() && left()) {
              {{ left() }} {{ left() === 1 ? 'ride' : 'rides' }} will still be to pay.
            } @else {
              The amount goes to the 💵 Tracker tab.
            }
          }
        </p>
      </div>
    </section>
  `,
  styleUrl: './mark-paid-dialog.css',
})
export class MarkPaidDialog implements OnInit {
  private readonly api = inject(TripService);
  readonly name = input.required<string>();
  readonly rides = input.required<PayRide[]>();
  /** "pay": mark as paid with the amount. "record": add the amount for a ride already paid. */
  readonly mode = input<'pay' | 'record'>('pay');
  /** The saved trips, after marking. */
  readonly done = output<Trip[]>();
  readonly closed = output<void>();

  protected readonly fares = QUICK_FARES;
  protected readonly today = toIsoDate(new Date());
  protected readonly money = money;
  protected readonly rupees = rupees;

  protected readonly all = signal(true);
  protected readonly picked = signal<Set<Trip['id']>>(new Set());
  protected readonly receivedOn = signal(this.today);
  protected readonly one = signal('');
  protected readonly total = signal('');
  protected readonly each = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  private lastFare = '';

  protected readonly single = computed(() => this.rides().length === 1);
  protected readonly chosen = computed(() =>
    this.single() || this.all() ? this.rides() : this.rides().filter((r) => this.picked().has(r.tripId)),
  );
  protected readonly count = computed(() => this.chosen().length);
  protected readonly left = computed(() => this.rides().length - this.count());

  /** What will be saved, or null while an amount is missing or wrong. */
  protected readonly items = computed<PaidItem[] | null>(() => {
    const name = this.name();
    const rides = this.chosen();
    if (!rides.length) return null;
    if (this.single()) {
      const a = money(this.one());
      return validAmount(a) ? [{ tripId: rides[0].tripId, name, amount: a }] : null;
    }
    if (this.all()) {
      const t = money(this.total());
      if (!validAmount(t)) return null;
      // Split the total across the rides; any paise left over go on the last one.
      const cents = Math.round(t * 100);
      const per = Math.floor(cents / rides.length);
      return rides.map((r, i) => ({
        tripId: r.tripId,
        name,
        amount: (i === rides.length - 1 ? cents - per * (rides.length - 1) : per) / 100,
      }));
    }
    const out: PaidItem[] = [];
    for (const r of rides) {
      const a = money(this.each()[String(r.tripId)] ?? '');
      if (!validAmount(a)) return null;
      out.push({ tripId: r.tripId, name, amount: a });
    }
    return out;
  });

  protected readonly sum = computed(() => {
    const items = this.items();
    return items ? Math.round(items.reduce((s, i) => s + i.amount * 100, 0)) / 100 : null;
  });

  protected readonly title = computed(() => {
    if (this.mode() === 'record') return `Add amount · ${this.name()}`;
    return this.single() ? `Mark ${this.name()} as paid` : `💰 ${this.name()} paid`;
  });

  protected readonly buttonText = computed(() => {
    const sum = this.sum();
    const amount = sum !== null ? ` · ${rupees(sum)}` : '';
    if (this.mode() === 'record') return `✓ Save amount${amount}`;
    if (this.single()) return `✓ Mark as paid${amount}`;
    return `✓ Mark ${this.count()} ${this.count() === 1 ? 'ride' : 'rides'} as paid${amount}`;
  });

  protected readonly range = computed(() => {
    const r = this.rides();
    return r.length ? `${this.day(r[0].date)} – ${this.day(r[r.length - 1].date)}` : '';
  });

  ngOnInit(): void {
    // An old ride getting its amount: assume it was paid on the day of the ride.
    if (this.mode() === 'record' && this.rides().length) this.receivedOn.set(this.rides()[0].date);
    // Start from the last fare used on this phone.
    this.lastFare = localStorage.getItem(LAST_FARE_KEY) ?? '';
    const fare = money(this.lastFare);
    if (validAmount(fare)) {
      this.one.set(String(fare));
      this.total.set(String(Math.round(fare * this.rides().length * 100) / 100));
    }
  }

  protected label(r: PayRide): string {
    return rideLabel(r).replace(' – Morning', ' · 🌅 Morning').replace(' – Evening', ' · 🌙 Evening');
  }

  protected day(iso: string): string {
    return rideLabel({ date: iso, slot: 'MORNING' }).split(' – ')[0];
  }

  protected setAll(on: boolean): void {
    this.all.set(on);
    if (!on) this.picked.set(new Set());
  }

  protected selectAll(): void {
    for (const r of this.rides()) this.prefill(r.tripId);
    this.picked.set(new Set(this.rides().map((r) => r.tripId)));
  }

  protected toggle(id: Trip['id']): void {
    const on = !this.picked().has(id);
    if (on) this.prefill(id);
    this.picked.update((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  protected setEach(id: Trip['id'], value: string): void {
    this.each.update((m) => ({ ...m, [String(id)]: value }));
  }

  /** A newly ticked ride starts with the last fare used. */
  private prefill(id: Trip['id']): void {
    if (this.each()[String(id)] === undefined && validAmount(money(this.lastFare))) {
      this.setEach(id, String(money(this.lastFare)));
    }
  }

  protected save(): void {
    if (this.busy()) return;
    const items = this.items();
    if (!items) {
      this.error.set(this.count() ? 'Enter the amount received (more than ₹0).' : 'Pick at least one ride.');
      return;
    }
    if (!this.receivedOn()) {
      this.error.set('Choose the date it was received.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.api.recordPayment(this.receivedOn(), items).subscribe({
      next: (trips) => {
        const fare = items[items.length - 1].amount;
        localStorage.setItem(LAST_FARE_KEY, String(fare));
        this.done.emit(trips);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(`Couldn't save: ${errorMessage(err)}`);
      },
    });
  }

  protected close(): void {
    if (!this.busy()) this.closed.emit();
  }
}
