import { Component, OnInit, inject, output, signal } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { TripSlot } from '../core/models';
import { formatPhone } from '../core/phone';
import { whatsappLink } from '../core/remind';
import { errorMessage } from '../core/trip.service';
import { dayLabel, leavingTime, timeLabel } from '../dashboard/share-seats';
import { CONFIRM_KEY, SeatRequest, SeatRequestsService } from './seat-requests.service';

const SLOT: Record<TripSlot, { icon: string; label: string }> = {
  MORNING: { icon: '☀', label: 'Morning' },
  EVENING: { icon: '☾', label: 'Evening' },
};

/** The message a rider gets when added: the ride, pickup, time and the driver's number. */
export function confirmText(r: SeatRequest, driver: string, driverMobile: string | null): string {
  const first = r.name.split(' ')[0];
  const lines = [
    `Hi ${first} 👋`,
    `You're confirmed for my ride 🚗`,
    '',
    `${SLOT[r.slot].icon} ${dayLabel(r.date)} – ${SLOT[r.slot].label}`,
  ];
  if (r.pickup) lines.push(`📍 Pickup: ${r.pickup}`);
  lines.push(`⏰ Around ${timeLabel(leavingTime(r.slot))}`);
  if (driverMobile) {
    lines.push('', `If anything changes or there's any issue, contact me on ${formatPhone(driverMobile)} (WhatsApp or call).`);
  }
  lines.push('', `– ${driver}`);
  return lines.join('\n');
}

/** The seat requests sheet: add each rider to the ride, or decline. */
@Component({
  selector: 'app-seat-requests',
  styleUrl: './seat-requests.css',
  template: `
    <div class="backdrop" (click)="closed.emit()"></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="req-title">
      <div class="sheet-head">
        <h2 id="req-title">🙋 Seat requests</h2>
        <button type="button" class="icon-btn" aria-label="Close" (click)="closed.emit()">✕</button>
      </div>

      <label class="check wa-opt">
        <input type="checkbox" [checked]="confirmWa()" (change)="setConfirm($any($event.target).checked)" />
        <span>💬 Send a WhatsApp confirmation when I add someone <small>with the ride, pickup and your number</small></span>
      </label>

      @if (loading() && !svc.list().length) {
        <p class="empty">Loading…</p>
      } @else if (!svc.list().length) {
        <p class="empty">No seat requests yet. Share your link from the account menu (🙋 Seat request link).</p>
      }

      @for (r of svc.list(); track r.id) {
        <article class="rq" [class.done]="r.status === 'ACCEPTED'" [class.off]="r.status !== 'PENDING' && r.status !== 'ACCEPTED'">
          <div class="t">
            <b>{{ r.name }}</b>
            @switch (r.status) {
              @case ('PENDING') {
                @if (r.sameNameOtherNumber) { <span class="pill warn">Same name, new number</span> }
                @else if (r.person) { <span class="pill in">In People</span> }
                @else { <span class="pill new">New person</span> }
              }
              @case ('ACCEPTED') { <span class="st ok">Added ✓</span> }
              @case ('DECLINED') { <span class="st">Declined</span> }
              @case ('CANCELLED') { <span class="st">Cancelled by rider</span> }
              @case ('EXPIRED') { <span class="st">Ride time passed</span> }
            }
          </div>
          <div class="m">
            {{ slot[r.slot].icon }} <b>{{ day(r.date) }} · {{ slot[r.slot].label }}</b>
            @if (r.status === 'PENDING') { · {{ r.seatsLeft > 0 ? r.seatsLeft + (r.seatsLeft === 1 ? ' seat left' : ' seats left') : 'Full' }} }
            <br />
            @if (r.pickup) { 📍 {{ r.pickup }} · }📞 {{ phone(r.phone) }}
            @if (r.person && r.person !== r.name) { <br /><span class="soft">Saved as {{ r.person }}</span> }
          </div>
          @if (r.status === 'PENDING') {
            @if (r.sameNameOtherNumber) {
              <label class="check same">
                <input type="checkbox" [checked]="same()[r.id]" (change)="setSame(r.id, $any($event.target).checked)" />
                <span>This is my saved {{ r.name }} <small>(keeps the saved number)</small></span>
              </label>
              @if (!same()[r.id]) { <p class="soft small">Will be saved as a new person: {{ r.name }} ({{ last4(r.phone) }})</p> }
            }
            @if (errors()[r.id]; as e) { <p class="err" role="alert">{{ e }}</p> }
            <div class="rb">
              <button type="button" class="dec" [disabled]="busy() === r.id" (click)="decline(r)">✕ Decline</button>
              <button type="button" class="acc" [disabled]="busy() === r.id" (click)="accept(r)">
                {{ busy() === r.id ? 'Adding…' : full()[r.id] ? 'Add anyway (ride is full)' : confirmWa() ? '✓ Add & tell on WhatsApp' : '✓ Add to ride' }}
              </button>
            </div>
          } @else if (r.status === 'ACCEPTED' && confirmWa() && !isPast(r.date)) {
            <a class="wa" [class.sent]="sent()[r.id]" [href]="waLink(r)" target="_blank" rel="noopener" (click)="markSent(r.id)">
              💬 {{ sent()[r.id] ? 'Send again' : 'Tell ' + first(r.name) + ' on WhatsApp' }} ›
            </a>
          }
        </article>
      }
      @if (confirmWa() && hasAccepted()) {
        <p class="tip">WhatsApp opens with the message ready. Tap <b>Send ➤</b> there: apps can't send from your WhatsApp by themselves.</p>
      }
    </section>
  `,
})
export class SeatRequestsDialog implements OnInit {
  protected readonly svc = inject(SeatRequestsService);
  private readonly auth = inject(AuthService);
  readonly closed = output<void>();
  /** A rider was added: the calendar needs reloading. */
  readonly changed = output<void>();

  protected readonly slot = SLOT;
  protected readonly loading = signal(false);
  protected readonly busy = signal<number | null>(null);
  protected readonly errors = signal<Record<number, string>>({});
  /** Ride full: the next tap adds them anyway. */
  protected readonly full = signal<Record<number, boolean>>({});
  protected readonly same = signal<Record<number, boolean>>({});
  protected readonly sent = signal<Record<number, boolean>>({});
  protected readonly confirmWa = signal(localStorage.getItem(CONFIRM_KEY) !== 'off');
  private driverMobile: string | null = null;

  ngOnInit(): void {
    this.loading.set(true);
    this.svc.load().subscribe({
      next: () => this.loading.set(false),
      error: () => this.loading.set(false),
    });
  }

  protected setConfirm(on: boolean): void {
    this.confirmWa.set(on);
    localStorage.setItem(CONFIRM_KEY, on ? 'on' : 'off');
  }

  protected setSame(id: number, on: boolean): void {
    this.same.update((s) => ({ ...s, [id]: on }));
  }

  protected accept(r: SeatRequest): void {
    this.busy.set(r.id);
    this.setError(r.id, '');
    this.svc.accept(r.id, !!this.full()[r.id], !!this.same()[r.id]).subscribe({
      next: (res) => {
        this.busy.set(null);
        this.driverMobile = res.driverMobile;
        this.changed.emit();
      },
      error: (err) => {
        this.busy.set(null);
        const msg = errorMessage(err);
        if (err?.status === 409 && /full/i.test(msg)) this.full.update((f) => ({ ...f, [r.id]: true }));
        else if (err?.status === 409) this.svc.load().subscribe();
        this.setError(r.id, msg);
      },
    });
  }

  protected decline(r: SeatRequest): void {
    this.busy.set(r.id);
    this.setError(r.id, '');
    this.svc.decline(r.id).subscribe({
      next: () => this.busy.set(null),
      error: (err) => {
        this.busy.set(null);
        this.setError(r.id, errorMessage(err));
        if (err?.status === 409) this.svc.load().subscribe();
      },
    });
  }

  protected waLink(r: SeatRequest): string {
    const mobile = this.driverMobile ?? this.auth.mobile();
    return whatsappLink(r.phone, confirmText(r, this.auth.username() ?? 'Driver', mobile));
  }

  protected markSent(id: number): void {
    this.sent.update((s) => ({ ...s, [id]: true }));
  }

  protected hasAccepted(): boolean {
    return this.svc.list().some((r) => r.status === 'ACCEPTED' && !this.isPast(r.date));
  }

  protected isPast(date: string): boolean {
    const t = new Date();
    const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    return date < today;
  }

  protected day(iso: string): string {
    return dayLabel(iso);
  }
  protected phone(p: string): string {
    return formatPhone(p);
  }
  protected first(name: string): string {
    return name.split(' ')[0];
  }
  protected last4(p: string): string {
    return p.replace(/\D/g, '').slice(-4);
  }

  private setError(id: number, msg: string): void {
    this.errors.update((e) => ({ ...e, [id]: msg }));
  }
}
