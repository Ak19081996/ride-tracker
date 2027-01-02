import { Component, OnInit, inject, output, signal } from '@angular/core';
import { errorMessage } from '../core/trip.service';
import { RequestLink, SeatRequestsService, requestUrl } from './seat-requests.service';

/** Your seat request link: on/off, copy or share it, how far ahead riders can ask, seats, and a new link. */
@Component({
  selector: 'app-seat-link',
  styleUrl: './seat-requests.css',
  template: `
    <div class="backdrop" (click)="closed.emit()"></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="link-title">
      <div class="sheet-head">
        <h2 id="link-title">🙋 Seat request link</h2>
        <button type="button" class="icon-btn" aria-label="Close" (click)="closed.emit()">✕</button>
      </div>
      <p class="soft small">Riders open this link to ask for a seat, with no app or account. You add them with one tap.</p>

      @if (error()) { <p class="err" role="alert">{{ error() }}</p> }
      @if (link(); as l) {
        <label class="row" style="border-top: 0">
          <span><b>Accept requests</b><small>{{ l.enabled ? 'Riders can ask through the link' : 'The link is off: riders see it isn\\'t working' }}</small></span>
          <input class="switch" type="checkbox" aria-label="Accept requests" [checked]="l.enabled" (change)="save({ enabled: $any($event.target).checked })" />
        </label>

        <div class="lbl">Your link</div>
        <div class="url" [class.dim]="!l.enabled">{{ url(l) }}</div>
        <div class="two">
          <button type="button" [disabled]="!l.enabled" (click)="copy(l)">{{ copied() ? 'Copied ✓' : '📋 Copy' }}</button>
          @if (l.enabled) {
            <a class="wa2" [href]="shareHref(l)" target="_blank" rel="noopener">💬 Share on WhatsApp</a>
          } @else {
            <button type="button" class="wa2" disabled>💬 Share on WhatsApp</button>
          }
        </div>

        <div class="lbl">Riders can ask for</div>
        <div class="chips" role="radiogroup" aria-label="Days ahead">
          @for (d of days; track d) {
            <button type="button" role="radio" [attr.aria-checked]="l.daysAhead === d" [class.on]="l.daysAhead === d" (click)="save({ daysAhead: d })">
              {{ d }} days
            </button>
          }
        </div>

        <div class="lbl">Seats in your car (for riders)</div>
        <div class="chips" role="radiogroup" aria-label="Seats">
          @for (n of seatChoices; track n) {
            <button type="button" role="radio" [attr.aria-checked]="l.seats === n" [class.on]="l.seats === n" (click)="save({ seats: n })">{{ n }}</button>
          }
        </div>
        <p class="soft small">A ride shows as Full to riders once this many people (Quick Ride included) are on it.</p>

        <button type="button" class="renew" (click)="renew()">
          {{ renewAsk() ? 'Tap again: the old link stops working' : '↻ Make a new link' }}
        </button>
        @if (renewed()) { <p class="soft small">✓ New link made. Share it again in your group.</p> }
      } @else if (!error()) {
        <p class="empty">Loading…</p>
      }
    </section>
  `,
})
export class SeatLinkDialog implements OnInit {
  private readonly svc = inject(SeatRequestsService);
  readonly closed = output<void>();

  protected readonly link = this.svc.link;
  protected readonly error = signal('');
  protected readonly copied = signal(false);
  protected readonly renewAsk = signal(false);
  protected readonly renewed = signal(false);
  protected readonly days = [3, 7, 14];
  protected readonly seatChoices = [1, 2, 3, 4, 5, 6];

  ngOnInit(): void {
    this.svc.loadLink().subscribe({ error: (e) => this.error.set(errorMessage(e)) });
  }

  protected url(l: RequestLink): string {
    return requestUrl(l.token);
  }

  protected shareHref(l: RequestLink): string {
    return `https://wa.me/?text=${encodeURIComponent('🙋 Need a seat in my car? Ask here:\n' + requestUrl(l.token))}`;
  }

  protected save(change: Partial<Omit<RequestLink, 'token'>>): void {
    this.error.set('');
    this.svc.updateLink(change).subscribe({ error: (e) => this.error.set(errorMessage(e)) });
  }

  protected async copy(l: RequestLink): Promise<void> {
    try {
      await navigator.clipboard.writeText(requestUrl(l.token));
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      /* clipboard not allowed: the link can still be selected */
    }
  }

  protected renew(): void {
    if (!this.renewAsk()) {
      this.renewAsk.set(true);
      return;
    }
    this.renewAsk.set(false);
    this.svc.newLink().subscribe({
      next: () => this.renewed.set(true),
      error: (e) => this.error.set(errorMessage(e)),
    });
  }
}
