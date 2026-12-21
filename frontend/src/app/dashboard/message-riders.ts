import { Component, computed, inject, input, output, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { AuthService } from '../core/auth.service';
import { RiderRef, TripSlot } from '../core/models';
import { formatPhone } from '../core/phone';
import { whatsappLink } from '../core/remind';
import { CARPOOL_GROUP, GROUP_LINK_KEY } from './share-seats';

const QUICK: Record<TripSlot, string[]> = {
  MORNING: [
    '🚗 Starting in 10 minutes',
    '⏱️ About to start now',
    '📍 Reached your pickup point',
    '🐢 Running 10 min late',
    '🚦 Stuck in traffic, will be a bit late',
    '🙏 Please be ready at the pickup point',
    '❌ Not driving today, sorry',
    '⭐ Pick up at the usual place',
  ],
  EVENING: [
    '🏢 Leaving office in 10 minutes',
    '🚗 Waiting at the parking',
    '⏱️ Starting now, come down',
    '🐢 Running 10 min late',
    '🕕 Leaving at 6:30 today',
    '❌ Not driving this evening, sorry',
  ],
};
const SAVED_KEY = 'ride-tracker.quick-messages';
const PIN_LINE = /^📍 I'm here now: \S+\n?/;

/**
 * "Message riders" for one ride: ready messages or your own, your live location (started in
 * WhatsApp) or a map link of where you are, sent to each rider's WhatsApp or to the carpool group.
 * WhatsApp only opens one chat at a time, so each person gets their own Send button.
 */
@Component({
  selector: 'app-message-riders',
  template: `
    <div class="backdrop" (click)="closed.emit()"></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="msg-title">
      <div class="sheet-head">
        <h2 id="msg-title">💬 Message riders</h2>
        <button type="button" class="icon-btn" aria-label="Close" (click)="closed.emit()">✕</button>
      </div>
      <div class="sheet-body">
        <p class="sub">{{ slot() === 'MORNING' ? '☀ Morning' : '☾ Evening' }} ride · {{ dayLabel() }}</p>

        @if (live()) {
          <span class="label-like">📍 Share live location</span>
          <ol class="steps">
            <li>Send the typed note: <i>“{{ liveNote() }}”</i></li>
            <li>Tap <b>+</b> → <b>Location</b></li>
            <li><b>Share Live Location</b> → <b>1 hour</b> → Send</li>
          </ol>
          <span class="label-like">Open the chat with</span>
          <a class="grp solid" [href]="groupHref(liveNote())" target="_blank" rel="noopener" (click)="toGroup(liveNote())">👥 Carpool group (everyone at once)</a>
          <p class="or">OR ONE BY ONE</p>
          <ng-container *ngTemplateOutlet="people; context: { text: liveNote(), label: 'Open chat ›', done: 'Opened ✓' }" />
          <button type="button" class="back" (click)="live.set(false)">‹ Back to messages</button>
        } @else {
          <span class="label-like">Location</span>
          <div class="loc">
            <button type="button" class="lv" (click)="live.set(true)">📍 Share live location<small>moves on their map · in WhatsApp</small></button>
            <button type="button" class="pt" [class.on]="pinned()" [disabled]="locating()" (click)="pin()">
              {{ locating() ? 'Finding you…' : pinned() ? '📌 Added ✓' : '📌 Send where I am now' }}
              <small>{{ pinned() ? 'tap to update' : 'map link · one tap' }}</small>
            </button>
          </div>
          @if (locError()) {
            <p class="error" role="alert">{{ locError() }}</p>
          }

          <span class="label-like">Quick messages</span>
          <div class="qm">
            @for (q of quick(); track q) {
              <button type="button" [class.on]="chosen() === q" (click)="choose(q)">{{ q }}</button>
            }
            @for (q of saved(); track q) {
              <span class="mine" [class.on]="chosen() === q">
                <button type="button" (click)="choose(q)">⭐ {{ q }}</button>
                <button type="button" class="del" [attr.aria-label]="'Remove ' + q" (click)="unsave(q)">✕</button>
              </span>
            }
          </div>

          <label class="label-like" for="msg-text">Message</label>
          <textarea id="msg-text" rows="3" placeholder="Type your own message…" [value]="text()" (input)="type($any($event.target).value)"></textarea>
          @if (canSave()) {
            <button type="button" class="save" (click)="save()">⭐ Save as a quick message</button>
          }

          <span class="label-like">Send to</span>
          @if (text().trim()) {
            <ng-container *ngTemplateOutlet="people; context: { text: text(), label: 'Send ›', done: 'Sent ✓' }" />
            <p class="or">OR</p>
            <a class="grp" [href]="groupHref(text())" target="_blank" rel="noopener" (click)="toGroup(text())">👥 Post in the carpool group</a>
            @if (copied()) {
              <p class="hint">Message copied: paste it in the group.</p>
            }
          } @else {
            <p class="hint">Pick a quick message or type one first.</p>
          }
        }
      </div>
    </section>

    <ng-template #people let-text="text" let-label="label" let-done="done">
      <div class="to">
        @for (r of riders(); track r.name) {
          <div class="tr">
            <span class="nm"><b>{{ r.name }}</b><small>{{ r.phone ? formatPhone(r.phone) : 'no number – add it in People' }}</small></span>
            @if (r.phone) {
              <a class="sb" [class.done]="sent().has(r.name + '|' + label)" [href]="link(r.phone, text)" target="_blank" rel="noopener" (click)="mark(r.name + '|' + label)">
                {{ sent().has(r.name + '|' + label) ? done : label }}
              </a>
            } @else {
              <span class="sb off">No number</span>
            }
          </div>
        } @empty {
          <p class="hint">No named riders on this ride. Use the group.</p>
        }
        @if (quickRide()) {
          <p class="hint">Quick Ride riders (×{{ quickRide() }}) aren't included: the app has no numbers for them.</p>
        }
      </div>
    </ng-template>
  `,
  styleUrls: ['../core/remind-dialog.css', './message-riders.css'],
  imports: [NgTemplateOutlet],
})
export class MessageRidersDialog {
  private readonly auth = inject(AuthService);
  readonly date = input.required<string>();
  readonly slot = input.required<TripSlot>();
  readonly riders = input.required<RiderRef[]>();
  readonly quickRide = input(0);
  readonly closed = output<void>();

  protected readonly formatPhone = formatPhone;
  protected readonly groupName = CARPOOL_GROUP;
  protected readonly live = signal(false);
  protected readonly text = signal('');
  protected readonly chosen = signal<string | null>(null);
  protected readonly pinned = signal(false);
  protected readonly locating = signal(false);
  protected readonly locError = signal('');
  protected readonly copied = signal(false);
  protected readonly sent = signal<Set<string>>(new Set());
  protected readonly saved = signal<string[]>(this.loadSaved());

  protected readonly quick = computed(() => QUICK[this.slot()]);
  protected readonly liveNote = computed(() => `Sharing my live location 👇 – ${this.auth.username()}`);
  protected readonly dayLabel = computed(() => {
    const [y, m, d] = this.date().split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  });
  /** Your own wording (not a ready message) that isn't saved yet. */
  protected readonly canSave = computed(() => {
    const body = this.body();
    return !!body && body.length <= 120 && !this.quick().includes(body) && !this.saved().includes(body);
  });

  protected choose(q: string): void {
    this.chosen.set(q);
    const pin = this.text().match(PIN_LINE)?.[0] ?? '';
    this.text.set(`${pin}${q} – ${this.auth.username()}`);
  }

  protected type(v: string): void {
    this.text.set(v);
    this.chosen.set(null);
    if (!PIN_LINE.test(v)) this.pinned.set(false);
  }

  /** Puts a Google Maps link of where you are now at the top of the message. */
  protected pin(): void {
    if (!navigator.geolocation) {
      this.locError.set("This browser can't find your location.");
      return;
    }
    this.locating.set(true);
    this.locError.set('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(5);
        const lng = pos.coords.longitude.toFixed(5);
        const line = `📍 I'm here now: https://maps.google.com/?q=${lat},${lng}\n`;
        this.text.set(line + this.text().replace(PIN_LINE, ''));
        this.pinned.set(true);
        this.locating.set(false);
      },
      (err) => {
        this.locating.set(false);
        this.locError.set(
          err.code === err.PERMISSION_DENIED
            ? 'Location is off for this app. Allow it in iPhone Settings → Privacy → Location Services → Safari Websites.'
            : "Couldn't find your location. Try again in a moment.",
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  }

  protected link(phone: string, text: string): string {
    return whatsappLink(phone, text);
  }

  protected mark(key: string): void {
    this.sent.update((s) => new Set(s).add(key));
  }

  /** The saved group invite link opens the group (message copied to paste); otherwise WhatsApp's Send to list. */
  protected groupHref(text: string): string {
    return localStorage.getItem(GROUP_LINK_KEY) || `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  protected toGroup(text: string): void {
    if (!localStorage.getItem(GROUP_LINK_KEY)) return;
    navigator.clipboard?.writeText(text).then(
      () => this.copied.set(true),
      () => undefined,
    );
  }

  protected save(): void {
    const body = this.body();
    if (!body) return;
    this.saved.update((list) => [...list, body]);
    this.chosen.set(body);
    this.storeSaved();
  }

  protected unsave(q: string): void {
    this.saved.update((list) => list.filter((x) => x !== q));
    this.storeSaved();
  }

  /** The message without the map link and the "– name" ending. */
  private body(): string {
    const sign = ` – ${this.auth.username()}`;
    let b = this.text().replace(PIN_LINE, '').trim();
    if (b.endsWith(sign)) b = b.slice(0, -sign.length).trim();
    return b;
  }

  private key(): string {
    return `${SAVED_KEY}.${this.auth.username().toLowerCase()}`;
  }

  private loadSaved(): string[] {
    try {
      const v = JSON.parse(localStorage.getItem(this.key()) ?? '[]');
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  private storeSaved(): void {
    localStorage.setItem(this.key(), JSON.stringify(this.saved()));
  }
}
