import { Component, computed, input, output, signal } from '@angular/core';
import { TripSlot } from '../core/models';
import { UnpaidRide, whatsappNumber } from '../core/remind';
import { RemindDialog } from '../core/remind-dialog';
import { SendQrDialog } from '../core/send-qr-dialog';

export interface PaidGroup {
  name: string;
  total: number;
  items: { date: string; slot: TripSlot; amount: number; receivedOn: string }[];
}

export interface DueGroup {
  name: string;
  phone: string | null;
  rides: UnpaidRide[];
}

/** How many unpaid rides a person shows before "Show more". */
const FOLD = 3;

/** Tap a money card: who paid in the month, or who still needs to pay, with reminders. */
@Component({
  selector: 'app-money-details',
  imports: [RemindDialog, SendQrDialog],
  styleUrl: './money-details.css',
  template: `
    <div class="backdrop" (click)="closed.emit()"></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="money-title">
      <div class="sheet-head">
        <h2 id="money-title">{{ mode() === 'received' ? '💰 Received' : '🧾 To collect' }} · {{ month() }}</h2>
        <button type="button" class="icon-btn" aria-label="Close" (click)="closed.emit()">✕</button>
      </div>

      @if (mode() === 'received') {
        <div class="sum">
          <div><b>{{ rupees(total()) }}</b>received</div>
          <div><b>{{ paidCount() }}</b>{{ paidCount() === 1 ? 'ride paid' : 'rides paid' }}</div>
          <div><b>{{ paid().length }}</b>{{ paid().length === 1 ? 'person' : 'people' }}</div>
        </div>
        @for (g of paid(); track g.name) {
          <article class="pp">
            <div class="h"><span class="av ok">{{ g.name[0].toUpperCase() }}</span><b>{{ g.name }}</b><span class="amt ok">{{ rupees(g.total) }}</span></div>
            @for (it of g.items; track $index) {
              <div class="rl">
                <span>{{ icon(it.slot) }} {{ day(it.date) }} · {{ slotName(it.slot) }}</span>
                <span>{{ rupees(it.amount) }} <i>paid {{ short(it.receivedOn) }}</i></span>
              </div>
            }
          </article>
        } @empty {
          <p class="empty">Nothing received for {{ month() }} rides yet.</p>
        }
        <p class="fine">By ride date: a ride in {{ month() }} paid in a later month counts here. Quick Ride riders paid in the app and aren't listed.</p>
      } @else {
        <div class="sum">
          <div><b>{{ dueCount() }}</b>{{ dueCount() === 1 ? 'ride not paid' : 'rides not paid' }}</div>
          <div><b>{{ due().length }}</b>{{ due().length === 1 ? 'person' : 'people' }}</div>
        </div>
        @if (hint()) { <p class="hint" role="alert">{{ hint() }}</p> }
        @for (g of due(); track g.name) {
          <article class="pp">
            <div class="h"><span class="av bad">{{ g.name[0].toUpperCase() }}</span><b>{{ g.name }}</b><span class="amt bad">{{ g.rides.length }} {{ g.rides.length === 1 ? 'ride' : 'rides' }}</span></div>
            @for (r of shown(g); track r.date + r.slot) {
              <div class="rl"><span>{{ icon(r.slot) }} {{ day(r.date) }} · {{ slotName(r.slot) }}</span><i>not paid</i></div>
            }
            @if (g.rides.length > fold) {
              <button type="button" class="more" (click)="toggle(g.name)">
                {{ open()[g.name] ? 'Show less ▴' : 'Show ' + (g.rides.length - fold) + ' more ▾' }}
              </button>
            }
            <div class="acts">
              <button type="button" class="rem" [class.off]="!g.phone" (click)="remindOf(g)">💬 Remind to pay</button>
              <button type="button" class="qr" (click)="qrOf(g)">▦ Send QR</button>
              @if (g.phone) {
                <a class="wa" [href]="'https://wa.me/' + wa(g.phone)" target="_blank" rel="noopener" [attr.aria-label]="'Chat with ' + g.name + ' on WhatsApp'">
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.5-.3Z"/></svg>
                </a>
              } @else {
                <button type="button" class="wa off" [attr.aria-label]="'No number for ' + g.name" (click)="noNumber(g)">
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Z"/></svg>
                </button>
              }
            </div>
          </article>
        } @empty {
          <p class="empty">Everyone has paid for {{ month() }} 🎉</p>
        }
        <p class="fine">Rides that have happened and aren't paid yet. Upcoming rides aren't counted.</p>
      }
    </section>

    @if (remind(); as r) {
      <app-remind-dialog [name]="r.name" [phone]="r.phone!" [rides]="r.rides" (closed)="remind.set(null)" />
    }
    @if (sendQr(); as q) {
      <app-send-qr-dialog [name]="q.name" [phone]="q.phone" [rides]="q.rides" (closed)="sendQr.set(null)" />
    }
  `,
})
export class MoneyDetailsDialog {
  readonly mode = input.required<'received' | 'due'>();
  readonly month = input.required<string>();
  readonly paid = input<PaidGroup[]>([]);
  readonly due = input<DueGroup[]>([]);
  readonly closed = output<void>();

  protected readonly fold = FOLD;
  protected readonly open = signal<Record<string, boolean>>({});
  protected readonly hint = signal('');
  protected readonly remind = signal<DueGroup | null>(null);
  protected readonly sendQr = signal<DueGroup | null>(null);
  protected readonly total = computed(() => this.paid().reduce((s, g) => s + g.total, 0));
  protected readonly paidCount = computed(() => this.paid().reduce((s, g) => s + g.items.length, 0));
  protected readonly dueCount = computed(() => this.due().reduce((s, g) => s + g.rides.length, 0));

  protected shown(g: DueGroup): UnpaidRide[] {
    return this.open()[g.name] ? g.rides : g.rides.slice(0, FOLD);
  }
  protected toggle(name: string): void {
    this.open.update((o) => ({ ...o, [name]: !o[name] }));
  }
  protected remindOf(g: DueGroup): void {
    if (!g.phone) return this.noNumber(g);
    this.hint.set('');
    this.remind.set(g);
  }
  protected qrOf(g: DueGroup): void {
    this.hint.set('');
    this.sendQr.set(g);
  }
  protected noNumber(g: DueGroup): void {
    this.hint.set(`Add ${g.name}'s number in People (tap ✎ Edit) to message them on WhatsApp.`);
  }
  protected wa(phone: string): string {
    return whatsappNumber(phone);
  }
  protected rupees(n: number): string {
    return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }
  protected icon(s: TripSlot): string {
    return s === 'MORNING' ? '☀' : '☾';
  }
  protected slotName(s: TripSlot): string {
    return s === 'MORNING' ? 'Morning' : 'Evening';
  }
  protected day(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  }
  protected short(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }
}
