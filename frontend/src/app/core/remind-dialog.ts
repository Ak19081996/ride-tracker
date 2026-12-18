import { Component, computed, inject, input, output, signal } from '@angular/core';
import { AuthService } from './auth.service';
import {
  ReminderAmount,
  UnpaidRide,
  formatAmount,
  reminderText,
  reminderTotal,
  rideLabel,
  whatsappLink,
} from './remind';

type Mode = 'TOTAL' | 'RATE';

function money(raw: string): number {
  const t = raw.replace(/[,₹\s]/g, '');
  return t === '' ? NaN : Number(t);
}

/**
 * "Remind to pay" popup, used on Payments and People. Asks for the amount
 * (one total, one rate per ride, or an amount for each ride) and opens
 * WhatsApp with the message typed.
 */
@Component({
  selector: 'app-remind-dialog',
  template: `
    <div class="backdrop" (click)="closed.emit()"></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="remind-title">
      <div class="sheet-head">
        <h2 id="remind-title">💬 Remind {{ name() }}</h2>
        <button type="button" class="icon-btn" aria-label="Close" (click)="closed.emit()">✕</button>
      </div>
      <div class="sheet-body">
        <p class="muted-line">
          {{ rides().length }} unpaid {{ rides().length === 1 ? 'ride' : 'rides' }} · {{ days() }} {{ days() === 1 ? 'day' : 'days' }}
        </p>

        <span class="label-like">How do you want to enter the amount?</span>
        <div class="seg" role="radiogroup" aria-label="Amount">
          <button type="button" role="radio" [attr.aria-checked]="mode() === 'TOTAL'" [class.on]="mode() === 'TOTAL'" (click)="mode.set('TOTAL')">Total amount</button>
          <button type="button" role="radio" [attr.aria-checked]="mode() === 'RATE'" [class.on]="mode() === 'RATE'" (click)="mode.set('RATE')">Rate per ride</button>
        </div>

        @if (mode() === 'TOTAL') {
          <label for="remind-total">Total amount (₹)</label>
          <div class="amount-row">
            <span class="rupee" aria-hidden="true">₹</span>
            <input id="remind-total" type="text" inputmode="decimal" autocomplete="off" placeholder="e.g. {{ 100 * rides().length }}" [value]="total()" (input)="total.set($any($event.target).value)" />
          </div>
        } @else {
          <label class="check">
            <input type="checkbox" [checked]="same()" (change)="setSame($any($event.target).checked)" />
            Same amount for every ride
          </label>
          @if (same()) {
            <label for="remind-rate">Rate per ride (₹)</label>
            <div class="amount-row">
              <span class="rupee" aria-hidden="true">₹</span>
              <input id="remind-rate" type="text" inputmode="decimal" autocomplete="off" placeholder="e.g. 100" [value]="rate()" (input)="rate.set($any($event.target).value)" />
            </div>
            @if (totalValue(); as t) {
              <div class="sum">
                <span>{{ rides().length }} {{ rides().length === 1 ? 'ride' : 'rides' }} × ₹{{ fmt(money(rate())) }}</span><b>= ₹{{ fmt(t) }}</b>
              </div>
            }
          } @else {
            <span class="label-like">Amount for each ride</span>
            <div class="rides">
              @for (r of rides(); track $index; let i = $index) {
                <div class="ride">
                  <span>
                    <b>{{ label(r)[0] }}</b>
                    <small>{{ label(r)[1] }}</small>
                  </span>
                  <span class="each">
                    <span aria-hidden="true">₹</span>
                    <input type="text" inputmode="decimal" autocomplete="off" [attr.aria-label]="'Amount for ' + label(r).join(' ')" [value]="each()[i]" (input)="setEach(i, $any($event.target).value)" />
                  </span>
                </div>
              }
            </div>
            <div class="sum">
              <span>Total for {{ rides().length }} {{ rides().length === 1 ? 'ride' : 'rides' }}</span><b>{{ totalValue() ? '₹' + fmt(totalValue()!) : '–' }}</b>
            </div>
          }
        }

        @if (!auth.mobile()) {
          <p class="warn">Your account has no mobile number, so the message won't include a number to pay to.</p>
        }

        <span class="label-like">Message</span>
        <pre class="preview">{{ message() }}</pre>

        @if (link(); as l) {
          <a class="btn wa" [href]="l" target="_blank" rel="noopener" (click)="closed.emit()">Open WhatsApp</a>
        } @else {
          <button type="button" class="btn wa" disabled>Enter the amount</button>
        }
        <p class="small-hint">WhatsApp opens with this message typed. Tap Send there.</p>
      </div>
    </section>
  `,
  styleUrl: './remind-dialog.css',
})
export class RemindDialog {
  protected readonly auth = inject(AuthService);
  readonly name = input.required<string>();
  readonly phone = input.required<string>();
  readonly rides = input.required<UnpaidRide[]>();
  readonly closed = output<void>();

  protected readonly fmt = formatAmount;
  protected readonly money = money;
  protected readonly mode = signal<Mode>('RATE');
  protected readonly same = signal(true);
  protected readonly total = signal('');
  protected readonly rate = signal('');
  protected readonly each = signal<string[]>([]);

  protected readonly days = computed(() => new Set(this.rides().map((r) => r.date)).size);

  private readonly amount = computed<ReminderAmount>(() => {
    if (this.mode() === 'TOTAL') return { mode: 'TOTAL', total: money(this.total()) };
    if (this.same()) return { mode: 'SAME', rate: money(this.rate()) };
    return { mode: 'EACH', amounts: this.each().map(money) };
  });
  protected readonly totalValue = computed(() => reminderTotal(this.rides(), this.amount()));

  protected readonly message = computed(() =>
    reminderText({
      rider: this.name(),
      rides: this.rides(),
      amount: this.amount(),
      payTo: this.auth.mobile(),
      from: this.auth.username(),
    }),
  );
  protected readonly link = computed(() => (this.totalValue() ? whatsappLink(this.phone(), this.message()) : null));

  constructor() {
    // Make sure your own mobile (the number to pay to) is loaded.
    if (!this.auth.mobile()) this.auth.refreshRole(true).subscribe();
  }

  protected label(r: UnpaidRide): [string, string] {
    const [day, slot] = rideLabel(r).split(' – ');
    return [day, slot];
  }

  /** Unticking starts every ride at the rate typed so far (or ₹100). */
  protected setSame(on: boolean): void {
    if (!on) {
      const start = money(this.rate()) > 0 ? this.rate().trim() : '100';
      this.each.set(this.rides().map(() => start));
    }
    this.same.set(on);
  }

  protected setEach(i: number, value: string): void {
    this.each.update((list) => list.map((v, j) => (j === i ? value : v)));
  }
}
