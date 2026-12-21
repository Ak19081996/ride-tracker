import { Component, computed, inject, input, output, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { QrService } from './qr.service';
import { UnpaidRide, formatAmount, whatsappLink } from './remind';
import { errorMessage } from './trip.service';

function money(raw: string): number {
  const t = raw.replace(/[,₹\s]/g, '');
  return t === '' ? NaN : Number(t);
}

/** "15 Dec" */
function shortDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/**
 * "Send QR": your UPI QR picture plus a short message with the amount, shared through the
 * phone's share sheet (pick WhatsApp, then the person). WhatsApp links can't carry a picture.
 */
@Component({
  selector: 'app-send-qr-dialog',
  template: `
    <div class="backdrop" (click)="closed.emit()"></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="sendqr-title">
      <div class="sheet-head">
        <h2 id="sendqr-title">▦ Send QR to {{ name() }}</h2>
        <button type="button" class="icon-btn" aria-label="Close" (click)="closed.emit()">✕</button>
      </div>
      <div class="sheet-body">
        @if (qr.blob() === undefined && !error()) {
          <p class="muted-line">Loading your QR…</p>
        } @else if (qr.src(); as src) {
          <img class="qr-big" [src]="src" alt="Your UPI QR" />

          <label for="sendqr-rate">{{ rides().length }} unpaid {{ rides().length === 1 ? 'ride' : 'rides' }} · rate per ride (₹)</label>
          <div class="amount-row">
            <span class="rupee" aria-hidden="true">₹</span>
            <input id="sendqr-rate" type="text" inputmode="decimal" autocomplete="off" [value]="rate()" (input)="rate.set($any($event.target).value)" />
          </div>
          @if (total(); as t) {
            <div class="sum">
              <span>{{ rides().length }} × ₹{{ fmt(money(rate())) }}</span><b>= ₹{{ fmt(t) }}</b>
            </div>
          }

          <span class="label-like">Message</span>
          <pre class="preview">{{ message() }}</pre>

          <button type="button" class="qr-btn" [disabled]="!total() || sharing()" (click)="share()">
            {{ total() ? 'Share QR on WhatsApp' : 'Enter the amount' }}
          </button>
          <p class="small-hint">Your phone's share menu opens: pick <b>WhatsApp</b>, then <b>{{ name() }}</b>.</p>
        } @else {
          <p class="lead">Add your UPI QR first. It only needs to be done once.</p>
          <label class="btn pick-btn">
            {{ busy() ? 'Saving…' : 'Choose your QR picture' }}
            <input type="file" accept="image/*" (change)="pick($event)" [disabled]="busy()" />
          </label>
          <p class="small-hint">A screenshot from GPay, PhonePe or Paytm works. Only you can see and send it.</p>
        }
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
      </div>
    </section>
  `,
  styleUrls: ['./remind-dialog.css', './qr-dialog.css'],
})
export class SendQrDialog {
  protected readonly qr = inject(QrService);
  private readonly auth = inject(AuthService);
  readonly name = input.required<string>();
  /** Their number, if saved: used only when the phone can't share pictures. */
  readonly phone = input<string | null | undefined>(null);
  readonly rides = input.required<UnpaidRide[]>();
  readonly closed = output<void>();

  protected readonly fmt = formatAmount;
  protected readonly money = money;
  protected readonly rate = signal('100');
  protected readonly busy = signal(false);
  protected readonly sharing = signal(false);
  protected readonly error = signal('');

  protected readonly total = computed(() => {
    const t = money(this.rate()) * this.rides().length;
    return Number.isFinite(t) && t > 0 ? Math.round(t * 100) / 100 : null;
  });

  protected readonly message = computed(() => {
    const first = this.name().trim().split(/\s+/)[0] || this.name();
    const r = this.rides();
    const n = r.length;
    const span = !n ? '' : r[0].date === r[n - 1].date ? ` (${shortDay(r[0].date)})` : ` (${shortDay(r[0].date)} – ${shortDay(r[n - 1].date)})`;
    return [
      `Hi ${first} 👋`,
      `Please pay ₹${formatAmount(this.total() ?? 0)} for ${n} ${n === 1 ? 'ride' : 'rides'}${span}.`,
      'Scan the QR to pay by UPI (GPay / PhonePe / any UPI app).',
      '',
      `Thank you! – ${this.auth.username()}`,
    ].join('\n');
  });

  constructor() {
    this.qr.load().subscribe({ error: (e) => this.error.set(errorMessage(e)) });
  }

  protected pick(e: Event): void {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.busy.set(true);
    this.error.set('');
    this.qr.upload(file).subscribe({
      next: () => this.busy.set(false),
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  /** Opens the share sheet with the picture and message (must run straight from the tap). */
  protected async share(): Promise<void> {
    const blob = this.qr.blob();
    if (!blob || !this.total()) return;
    const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
    const file = new File([blob], `upi-qr.${ext}`, { type: blob.type });
    const text = this.message();
    this.error.set('');
    if (navigator.canShare?.({ files: [file] })) {
      this.sharing.set(true);
      try {
        await navigator.share({ files: [file], text });
        this.closed.emit();
      } catch (err) {
        // Closing the share menu without sending isn't an error.
        if ((err as DOMException)?.name !== 'AbortError') this.error.set("Couldn't open the share menu. Please try again.");
      } finally {
        this.sharing.set(false);
      }
      return;
    }
    // No picture sharing here (e.g. a computer): save the QR, and open WhatsApp with the message.
    const a = document.createElement('a');
    a.href = this.qr.src()!;
    a.download = file.name;
    a.click();
    const phone = this.phone();
    if (phone) window.open(whatsappLink(phone, text), '_blank', 'noopener');
    this.error.set(
      phone
        ? 'This browser can’t share pictures, so the QR was saved to your downloads. Attach it in WhatsApp.'
        : 'This browser can’t share pictures, so the QR was saved to your downloads.',
    );
  }
}
