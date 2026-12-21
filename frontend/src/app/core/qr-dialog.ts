import { Component, inject, output, signal } from '@angular/core';
import { QrService } from './qr.service';
import { errorMessage } from './trip.service';

/** "My UPI QR" (account menu): add, replace or remove the QR picture that "Send QR" sends. */
@Component({
  selector: 'app-qr-dialog',
  template: `
    <div class="backdrop" (click)="closed.emit()"></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="qr-title">
      <div class="sheet-head">
        <h2 id="qr-title">▦ My UPI QR</h2>
        <button type="button" class="icon-btn" aria-label="Close" (click)="closed.emit()">✕</button>
      </div>
      <div class="sheet-body">
        @if (qr.blob() === undefined && !error()) {
          <p class="muted-line">Loading…</p>
        } @else if (qr.src(); as src) {
          <div class="qr-saved">
            <img [src]="src" alt="Your UPI QR" />
            <div>
              <b>Saved ✓</b>
              <small>Only you can see it. "Send QR" sends it to people who owe you.</small>
            </div>
          </div>
          <div class="qr-acts">
            <label class="btn ghost-btn">
              Replace
              <input type="file" accept="image/*" (change)="pick($event)" [disabled]="busy()" />
            </label>
            <button type="button" class="btn danger-btn" [disabled]="busy()" (click)="remove()">
              {{ confirmRemove() ? 'Tap again to remove' : 'Remove' }}
            </button>
          </div>
        } @else {
          <p class="lead">Add the QR people scan to pay you. A screenshot from GPay, PhonePe or Paytm works.</p>
          <label class="btn pick-btn">
            {{ busy() ? 'Saving…' : 'Choose your QR picture' }}
            <input type="file" accept="image/*" (change)="pick($event)" [disabled]="busy()" />
          </label>
          <p class="small-hint">It's saved to your account, so it works on any phone you log in from. Only you can see and send it.</p>
        }
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
      </div>
    </section>
  `,
  styleUrls: ['./remind-dialog.css', './qr-dialog.css'],
})
export class QrDialog {
  protected readonly qr = inject(QrService);
  readonly closed = output<void>();
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly confirmRemove = signal(false);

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
    this.confirmRemove.set(false);
    this.qr.upload(file).subscribe({
      next: () => this.busy.set(false),
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  protected remove(): void {
    if (!this.confirmRemove()) {
      this.confirmRemove.set(true);
      return;
    }
    this.busy.set(true);
    this.qr.remove().subscribe({
      next: () => {
        this.busy.set(false);
        this.confirmRemove.set(false);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }
}
