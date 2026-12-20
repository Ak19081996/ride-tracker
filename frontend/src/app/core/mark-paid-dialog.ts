import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { concatMap, from, toArray } from 'rxjs';
import { Trip } from './models';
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

/**
 * "Mark as paid" popup. With one ride it just asks to confirm; with several,
 * "Mark all" is ticked by default and unticking it lets you pick the rides.
 * Paid is final: only an admin can set it back.
 */
@Component({
  selector: 'app-mark-paid-dialog',
  template: `
    <div class="backdrop" (click)="close()"></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="paid-title">
      <div class="sheet-head">
        <h2 id="paid-title">{{ single() ? 'Mark ' + name() + ' as paid?' : '💰 ' + name() + ' paid' }}</h2>
        <button type="button" class="icon-btn" aria-label="Close" (click)="close()">✕</button>
      </div>
      <div class="sheet-body">
        @if (single()) {
          <p class="muted-line">{{ label(rides()[0]) }}</p>
          <p class="final">Once marked as paid it <b>can't be changed back</b> to Need to pay.</p>
        } @else {
          <p class="muted-line">{{ rides().length }} rides to pay · {{ range() }}</p>
          <label class="all">
            <input type="checkbox" [checked]="all()" (change)="setAll($any($event.target).checked)" />
            Mark all {{ rides().length }} rides as paid
          </label>
          @if (all()) {
            <p class="sum-line"><span>{{ range() }}</span><span>Untick to pick dates</span></p>
          } @else {
            <p class="sum-line">
              <span>Pick the rides that are paid</span>
              <button type="button" class="link" (click)="selectAll()">Select all</button>
            </p>
            <div class="list">
              @for (r of rides(); track r.tripId) {
                <label class="row" [class.sel]="picked().has(r.tripId)">
                  <input type="checkbox" [checked]="picked().has(r.tripId)" (change)="toggle(r.tripId)" />
                  <span class="d">{{ day(r.date) }}</span>
                  <span class="s" [class.evening]="r.slot === 'EVENING'">{{ r.slot === 'MORNING' ? '🌅 Morning' : '🌙 Evening' }}</span>
                </label>
              }
            </div>
          }
        }

        @if (error()) {
          <p class="err" role="alert">{{ error() }}</p>
        }

        <div class="btns">
          @if (single()) {
            <button type="button" class="btn ghost" (click)="close()">Cancel</button>
          }
          <button type="button" class="btn green" [disabled]="busy() || !count()" (click)="save()">
            {{ busy() ? 'Saving…' : buttonText() }}
          </button>
        </div>
        <p class="small-hint">
          🔒 Paid can't be changed back.
          @if (!single() && !all() && count() && left()) {
            {{ left() }} {{ left() === 1 ? 'ride' : 'rides' }} will still be to pay.
          } @else {
            Ask an admin if it's a mistake.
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
  /** The saved trips, after marking. */
  readonly done = output<Trip[]>();
  readonly closed = output<void>();

  protected readonly all = signal(true);
  protected readonly picked = signal<Set<Trip['id']>>(new Set());
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected readonly single = computed(() => this.rides().length === 1);
  protected readonly chosen = computed(() =>
    this.single() || this.all() ? this.rides() : this.rides().filter((r) => this.picked().has(r.tripId)),
  );
  protected readonly count = computed(() => this.chosen().length);
  protected readonly left = computed(() => this.rides().length - this.count());
  protected readonly buttonText = computed(() =>
    this.single() ? '✓ Mark as paid' : `✓ Mark ${this.count()} ${this.count() === 1 ? 'ride' : 'rides'} as paid`,
  );
  protected readonly range = computed(() => {
    const r = this.rides();
    return r.length ? `${this.day(r[0].date)} – ${this.day(r[r.length - 1].date)}` : '';
  });

  ngOnInit(): void {
    this.picked.set(new Set());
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
    this.picked.set(new Set(this.rides().map((r) => r.tripId)));
  }

  protected toggle(id: Trip['id']): void {
    this.picked.update((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected save(): void {
    const rides = this.chosen();
    if (!rides.length || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    // One at a time, so a failure part-way leaves a clear state.
    const saved: Trip[] = [];
    from(rides)
      .pipe(
        concatMap((r) => this.api.setPaid(r.tripId, this.name(), true)),
        toArray(),
      )
      .subscribe({
        next: (trips) => {
          saved.push(...trips);
          this.done.emit(saved);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(`Couldn't mark every ride as paid: ${errorMessage(err)}`);
        },
      });
  }

  protected close(): void {
    if (!this.busy()) this.closed.emit();
  }
}
