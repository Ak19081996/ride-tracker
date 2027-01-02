import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { environment } from '../../environments/environment';
import { TripSlot } from '../core/models';
import { formatPhone, normalizePhone } from '../core/phone';
import { whatsappNumber } from '../core/remind';
import { errorMessage } from '../core/trip.service';
import { dayLabel } from '../dashboard/share-seats';

interface RideOption {
  date: string;
  slot: TripSlot;
  state: 'OPEN' | 'FULL' | 'CLOSED' | 'NOT_PLANNED';
  seatsLeft: number;
}
interface MyRequest {
  id: number;
  date: string;
  slot: TripSlot;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED';
  pickup: string | null;
  contact: string | null;
}
interface Info {
  driver: string;
  /** The ride(s) from the shared link. */
  shared: RideOption[];
  /** Other planned rides still open. */
  rides: RideOption[];
  mine: MyRequest[];
}
interface Result {
  date: string;
  slot: TripSlot;
  outcome: 'SENT' | 'UPDATED' | 'ALREADY_ON' | 'ALREADY_CONFIRMED' | 'FULL' | 'CLOSED' | 'NOT_OPEN';
}

const CLIENT_KEY = 'ride-tracker.rider.client';
const ME_KEY = 'ride-tracker.rider.me';
const SLOT = { MORNING: { icon: '☀', label: 'Morning' }, EVENING: { icon: '☾', label: 'Evening' } } as const;
const STATUS: Record<MyRequest['status'], string> = {
  PENDING: 'Waiting',
  ACCEPTED: 'Confirmed ✓',
  DECLINED: 'Not this time',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Not confirmed',
};
const OUTCOME: Record<Result['outcome'], string> = {
  SENT: 'Request sent',
  UPDATED: 'Request updated',
  ALREADY_ON: "You're already on this ride",
  ALREADY_CONFIRMED: 'Already confirmed',
  FULL: 'Just filled up, not sent',
  CLOSED: 'Too late for this ride, not sent',
  NOT_OPEN: "Can't be booked yet, not sent",
};

/** A random id kept on this phone, so the rider sees (and can cancel) their own requests. */
function clientId(): string {
  let id = localStorage.getItem(CLIENT_KEY);
  if (!id || id.length > 64) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(CLIENT_KEY, id);
  }
  return id;
}

/** The page riders open from the WhatsApp group to ask for a seat. No account needed. */
@Component({
  selector: 'app-ride-request',
  styleUrl: './ride-request-page.css',
  template: `
    <main class="rp">
      <header class="rph">
        <img src="icon.svg" alt="" width="40" height="40" />
        <div>
          <b>{{ info() ? 'Ride with ' + info()!.driver : 'Ask for a seat' }}</b>
          <small>{{ name() ? 'Hi ' + first() + ' 👋' : 'Ask for a seat in the car' }}</small>
        </div>
      </header>

      @if (broken()) {
        <section class="rc center">
          <div class="big">🔗</div>
          <b>This link isn't working</b>
          <p class="soft">{{ broken() }}</p>
        </section>
      } @else if (!info()) {
        <section class="rc center"><p class="soft">Loading…</p></section>
      } @else {
        @if (results().length) {
          <section class="rc">
            <b class="h">{{ anySent() ? '✅ Request sent' : 'Nothing new was sent' }}</b>
            @if (anySent()) { <p class="soft">{{ info()!.driver }} will confirm on WhatsApp. You can close this page.</p> }
            @for (r of results(); track $index) {
              <div class="res" [class.bad]="r.outcome !== 'SENT' && r.outcome !== 'UPDATED'">
                {{ slotIcon(r.slot) }} {{ day(r.date) }} · {{ slotLabel(r.slot) }} <span>{{ outcome(r.outcome) }}</span>
              </div>
            }
          </section>
        }

        @for (c of confirmedWithContact(); track c.id) {
          <section class="rc ok">
            <b class="h">✅ You're confirmed · {{ day(c.date) }} {{ slotLabel(c.slot) }}</b>
            <p class="soft">Any issue or change? Contact {{ info()!.driver }} on <b class="dark">{{ phone(c.contact!) }}</b></p>
            <div class="cta">
              <a class="call" [href]="'tel:' + c.contact">📞 Call</a>
              <a class="wa" [href]="'https://wa.me/' + waNumber(c.contact!)" target="_blank" rel="noopener">💬 WhatsApp</a>
            </div>
          </section>
        }

        @if (info()!.mine.length) {
          <section class="rc">
            <div class="lbl top">Your requests</div>
            @for (m of info()!.mine; track m.id) {
              <div class="stat">
                <span>{{ slotIcon(m.slot) }} <b>{{ day(m.date) }}</b> · {{ slotLabel(m.slot) }}</span>
                <span class="pill" [class]="'pill s-' + m.status">{{ statusLabel(m.status) }}</span>
              </div>
              @if (m.status === 'PENDING') {
                <button type="button" class="cancel" [disabled]="busy()" (click)="cancel(m)">
                  {{ cancelAsk() === m.id ? 'Tap again to cancel this request' : 'Cancel this request' }}
                </button>
              }
            }
          </section>
        }

        <section class="rc">
          <label class="fld">
            <small>Your name</small>
            <input autocomplete="name" maxlength="60" [value]="name()" (input)="name.set($any($event.target).value)" />
          </label>
          <label class="fld">
            <small>WhatsApp number (so {{ info()!.driver }} can confirm)</small>
            <input type="tel" inputmode="tel" autocomplete="tel" maxlength="25" [value]="phoneIn()" (input)="phoneIn.set($any($event.target).value)" />
          </label>

          @if (sharedOpts().length) {
            <div class="sec">🔗 The ride {{ info()!.driver }} shared</div>
            @if (sharedNote(); as note) {
              <div class="gone">⏰ {{ note }}</div>
            } @else {
              <div class="shared">
                <div class="sday">{{ day(sharedOpts()[0].date) }}{{ sharedOpts().length === 2 ? ' · going and return' : '' }}</div>
                <div class="one">
                  @for (o of sharedOpts(); track o.slot) {
                    <button type="button" class="sl" [class.on]="picked().has(key(o))" [disabled]="!pickable(o)" [attr.aria-pressed]="picked().has(key(o))" (click)="toggle(o)">
                      {{ slotIcon(o.slot) }} {{ slotLabel(o.slot) }}{{ picked().has(key(o)) ? ' ✓' : '' }}
                      <small>{{ optionNote(o) }}</small>
                    </button>
                  }
                </div>
              </div>
            }
            <div class="sec">Other rides {{ info()!.driver }} is driving</div>
          } @else {
            <div class="sec">Rides {{ info()!.driver }} is driving</div>
          }
          @for (d of days(); track d.date) {
            <div class="dayr">
              <b>{{ day(d.date) }}</b>
              @for (o of d.options; track o.slot) {
                <button type="button" class="sl" [class.on]="picked().has(key(o))" [disabled]="!pickable(o)" [attr.aria-pressed]="picked().has(key(o))" (click)="toggle(o)">
                  {{ slotIcon(o.slot) }} {{ slotLabel(o.slot) }}{{ picked().has(key(o)) ? ' ✓' : '' }}
                  <small>{{ optionNote(o) }}</small>
                </button>
              }
            </div>
          } @empty {
            <p class="info">{{ sharedOpts().length ? 'No other rides planned right now.' : 'No rides planned right now.' }}</p>
          }
          @if (nothingOpen()) {
            <p class="info center">{{ info()!.driver }} has no open rides right now. Check the group for the next one.</p>
          } @else if (days().length) {
            <p class="info">Only rides {{ info()!.driver }} has shared or planned are shown.</p>
          }

          <label class="fld">
            <small>Pickup spot (optional)</small>
            <input maxlength="80" placeholder="e.g. Thuravoor signal" [value]="pickup()" (input)="pickup.set($any($event.target).value)" />
          </label>
          <!-- Left empty by people; filled in by spam bots. -->
          <input class="hp" tabindex="-1" autocomplete="off" aria-hidden="true" name="website" (input)="website = $any($event.target).value" />

          @if (error()) { <p class="err" role="alert">{{ error() }}</p> }
          <button type="button" class="send" [disabled]="busy() || !picked().size" (click)="send()">
            {{ busy() ? 'Sending…' : picked().size ? 'Send request (' + picked().size + (picked().size === 1 ? ' ride)' : ' rides)') : 'Pick a ride above' }}
          </button>
          <p class="fine">Only {{ info()!.driver }} sees your request. Other riders' names are never shown here.</p>
        </section>
      }
    </main>
  `,
})
export class RideRequestPage implements OnInit {
  private readonly http = inject(HttpClient);
  /** From the address: /ride/<token> */
  private readonly route = inject(ActivatedRoute).snapshot;
  private readonly token = this.route.paramMap.get('token') ?? '';
  /** From a Share seats link: ?day=2027-01-03&rides=m|e|b */
  private readonly sharedDay = /^\d{4}-\d{2}-\d{2}$/.test(this.route.queryParamMap.get('day') ?? '') ? this.route.queryParamMap.get('day')! : '';
  private readonly sharedRides = ['m', 'e', 'b'].includes(this.route.queryParamMap.get('rides') ?? '') ? this.route.queryParamMap.get('rides')! : 'b';
  /** The shared ride is picked for the rider the first time the page loads. */
  private prePicked = false;

  protected readonly info = signal<Info | null>(null);
  protected readonly broken = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly results = signal<Result[]>([]);
  protected readonly picked = signal<Set<string>>(new Set());
  protected readonly cancelAsk = signal<number | null>(null);
  protected readonly name = signal('');
  protected readonly phoneIn = signal('');
  protected readonly pickup = signal('');
  protected website = '';
  private readonly client = clientId();

  protected readonly first = computed(() => this.name().trim().split(/\s+/)[0] ?? '');
  protected readonly anySent = computed(() => this.results().some((r) => r.outcome === 'SENT' || r.outcome === 'UPDATED'));
  protected readonly confirmedWithContact = computed(() => (this.info()?.mine ?? []).filter((m) => m.status === 'ACCEPTED' && m.contact));

  /** The shared ride(s): one day. */
  protected readonly sharedOpts = computed(() => this.info()?.shared ?? []);
  protected readonly sharedNote = computed(() => {
    const s = this.sharedOpts();
    if (!s.length || s.some((o) => o.state === 'OPEN' || o.state === 'FULL' || this.mineFor(o))) return '';
    const what = `${dayLabel(s[0].date)} · ${s.length === 2 ? 'Morning and Evening' : SLOT[s[0].slot].label}`;
    if (s.every((o) => o.state === 'CLOSED')) {
      const t = new Date();
      const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
      if (s[0].date < today) return `${what} has already passed.`;
      const cut = s.length === 2 ? '1 PM for morning, 8 PM for evening' : s[0].slot === 'MORNING' ? '1 PM' : '8 PM';
      return `${what} has closed (requests close at ${cut} on the day).`;
    }
    return `${what} isn't open for requests.`;
  });
  protected readonly nothingOpen = computed(() => {
    const i = this.info();
    if (!i) return false;
    return ![...i.shared, ...i.rides].some((o) => this.pickable(o));
  });

  protected readonly days = computed(() => {
    const out: { date: string; options: RideOption[] }[] = [];
    for (const o of this.info()?.rides ?? []) {
      const last = out[out.length - 1];
      if (last?.date === o.date) last.options.push(o);
      else out.push({ date: o.date, options: [o] });
    }
    return out;
  });

  ngOnInit(): void {
    try {
      const me = JSON.parse(localStorage.getItem(ME_KEY) ?? '{}');
      this.name.set(typeof me.name === 'string' ? me.name : '');
      this.phoneIn.set(typeof me.phone === 'string' ? me.phone : '');
      this.pickup.set(typeof me.pickup === 'string' ? me.pickup : '');
    } catch {
      /* ignore */
    }
    this.load();
  }

  private url(path = ''): string {
    return `${environment.apiUrl}/api/public/ride/${encodeURIComponent(this.token)}${path}`;
  }

  private load(): void {
    const shared = this.sharedDay ? `&day=${this.sharedDay}&rides=${this.sharedRides}` : '';
    this.http.get<Info>(this.url(`?client=${this.client}${shared}`)).subscribe({
      next: (i) => {
        this.info.set(i);
        const all = [...i.shared, ...i.rides];
        // Drop picks that can't be asked for any more.
        this.picked.update((p) => new Set([...p].filter((k) => all.some((o) => this.key(o) === k && this.pickable(o)))));
        if (!this.prePicked) {
          this.prePicked = true;
          const pre = i.shared.filter((o) => this.pickable(o)).map((o) => this.key(o));
          if (pre.length) this.picked.update((p) => new Set([...p, ...pre]));
        }
      },
      error: (e) => this.broken.set(e?.status === 404 ? errorMessage(e) : 'Could not load. Check your internet and open the link again.'),
    });
  }

  protected key(o: { date: string; slot: TripSlot }): string {
    return `${o.date}|${o.slot}`;
  }

  /** The rider's own request for this ride, if any (waiting or confirmed). */
  private mineFor(o: RideOption): MyRequest | undefined {
    return this.info()?.mine.find((m) => m.date === o.date && m.slot === o.slot && (m.status === 'PENDING' || m.status === 'ACCEPTED'));
  }

  protected pickable(o: RideOption): boolean {
    return o.state === 'OPEN' && !this.mineFor(o);
  }

  protected optionNote(o: RideOption): string {
    const mine = this.mineFor(o);
    if (mine) return mine.status === 'ACCEPTED' ? 'Confirmed ✓' : 'Asked ✓';
    if (o.state === 'CLOSED') return 'Closed';
    if (o.state === 'NOT_PLANNED') return 'Not open';
    if (o.state === 'FULL') return 'Full';
    return o.seatsLeft === 1 ? '1 seat left' : `${o.seatsLeft} seats left`;
  }

  protected toggle(o: RideOption): void {
    if (!this.pickable(o)) return;
    const k = this.key(o);
    this.picked.update((p) => {
      const n = new Set(p);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  }

  protected send(): void {
    this.error.set('');
    const name = this.name().trim().replace(/\s+/g, ' ');
    const phone = normalizePhone(this.phoneIn());
    if (!name) return this.error.set('Enter your name');
    if (phone === null) return this.error.set('Enter your WhatsApp number');
    if (phone === undefined || phone.replace(/\D/g, '').length < 10) return this.error.set("That number doesn't look right");
    const rides = [...this.picked()].map((k) => {
      const [date, slot] = k.split('|');
      return { date, slot };
    });
    const pickup = this.pickup().trim();
    localStorage.setItem(ME_KEY, JSON.stringify({ name, phone: this.phoneIn().trim(), pickup }));
    this.busy.set(true);
    this.http
      .post<Result[]>(this.url('/requests'), { name, phone, pickup: pickup || null, clientId: this.client, rides, website: this.website })
      .subscribe({
        next: (r) => {
          this.busy.set(false);
          this.results.set(r);
          this.picked.set(new Set());
          this.load();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
        error: (e) => {
          this.busy.set(false);
          this.error.set(e?.status === 0 ? 'No internet. Please try again.' : errorMessage(e));
          if (e?.status === 404) this.broken.set(errorMessage(e));
        },
      });
  }

  protected cancel(m: MyRequest): void {
    if (this.cancelAsk() !== m.id) {
      this.cancelAsk.set(m.id);
      return;
    }
    this.cancelAsk.set(null);
    this.busy.set(true);
    this.http.delete(this.url(`/requests/${m.id}?client=${this.client}`)).subscribe({
      next: () => {
        this.busy.set(false);
        this.results.set([]);
        this.load();
      },
      error: (e) => {
        this.busy.set(false);
        this.error.set(errorMessage(e));
        this.load();
      },
    });
  }

  protected day(iso: string): string {
    return dayLabel(iso);
  }
  protected slotIcon(s: TripSlot): string {
    return SLOT[s].icon;
  }
  protected slotLabel(s: TripSlot): string {
    return SLOT[s].label;
  }
  protected statusLabel(s: MyRequest['status']): string {
    return STATUS[s];
  }
  protected outcome(o: Result['outcome']): string {
    return OUTCOME[o];
  }
  protected phone(p: string): string {
    return formatPhone(p);
  }
  protected waNumber(p: string): string {
    return whatsappNumber(p);
  }
}
