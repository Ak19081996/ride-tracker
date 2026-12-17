import { Component, ElementRef, OnInit, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { prettyDate } from '../core/dates';
import { Rider, RiderRef, Trip, TripSlot } from '../core/models';
import { formatPhone, normalizePhone } from '../core/phone';
import { TripService, errorMessage } from '../core/trip.service';

export interface TripDialogData {
  date: string;
  slot: TripSlot;
  /** Set when editing an existing trip. */
  trip?: Trip;
}

@Component({
  selector: 'app-trip-dialog',
  templateUrl: './trip-dialog.html',
  styleUrl: './trip-dialog.css',
  host: { '(document:keydown.escape)': 'close()' },
})
export class TripDialog implements OnInit {
  private readonly api = inject(TripService);

  readonly data = input.required<TripDialogData>();
  readonly closed = output<void>();
  readonly saved = output<void>();

  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');
  protected readonly formatPhone = formatPhone;

  protected readonly date = signal('');
  protected readonly slot = signal<TripSlot>('MORNING');
  /** People on this trip, each with an optional phone. */
  protected readonly riders = signal<RiderRef[]>([]);
  protected readonly typed = signal('');
  protected readonly typedPhone = signal('');
  /** The trip being edited (null = new trip). */
  protected readonly editing = signal<Trip | null>(null);
  /** Another trip already on the chosen date + slot (only when editing would clash). */
  protected readonly clash = signal<Trip | null>(null);
  protected readonly notice = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly confirmDelete = signal(false);
  private readonly knownRiders = signal<Rider[]>([]);

  protected readonly prettyDate = computed(() => (this.date() ? prettyDate(this.date()) : ''));

  protected readonly suggestions = computed(() => {
    const q = this.typed().trim().toLowerCase();
    const chosen = new Set(this.riders().map((r) => r.name.toLowerCase()));
    return this.knownRiders()
      .filter((r) => !chosen.has(r.name.toLowerCase()))
      .filter((r) => !q || r.name.toLowerCase().includes(q))
      .slice(0, q ? 6 : 8);
  });

  /** The saved phone of the person whose name is being typed, shown as a hint. */
  protected readonly savedPhoneHint = computed(() => {
    const known = this.findKnown(this.typed());
    return known?.phone ? formatPhone(known.phone) : '';
  });

  ngOnInit(): void {
    const d = this.data();
    this.date.set(d.date);
    this.slot.set(d.slot);
    if (d.trip) {
      this.editing.set(d.trip);
      this.riders.set(d.trip.riders.map((r) => ({ ...r })));
    } else {
      this.checkExisting();
    }
    this.api.riders().subscribe({
      next: (list) => this.knownRiders.set(list),
      error: () => {},
    });
  }

  protected setDate(value: string): void {
    if (!value) return;
    this.date.set(value);
    this.checkExisting();
  }

  protected setSlot(slot: TripSlot): void {
    this.slot.set(slot);
    this.checkExisting();
  }

  /** Adds the typed name (and phone, if any) as a chip. Returns false if the phone is invalid. */
  protected addTyped(): boolean {
    const parts = this.typed().split(',').map((p) => p.trim()).filter(Boolean);
    if (!parts.length) return true;
    const phone = normalizePhone(this.typedPhone());
    if (phone === undefined) {
      this.error.set(`The phone number for ${parts[parts.length - 1]} doesn't look right.`);
      return false;
    }
    // A phone typed alongside several comma-separated names goes with the last one.
    parts.forEach((p, i) => this.addRider(p, i === parts.length - 1 ? phone : null));
    this.typed.set('');
    this.typedPhone.set('');
    return true;
  }

  private addRider(raw: string, phone: string | null): void {
    const name = raw.trim().replace(/\s+/g, ' ');
    if (!name) return;
    const known = this.findKnown(name);
    const existing = this.riders().find((r) => r.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      if (phone) this.riders.update((list) => list.map((r) => (r === existing ? { ...r, phone } : r)));
      return;
    }
    // Use the saved spelling and phone if this person has ridden before.
    this.riders.update((list) => [...list, { name: known?.name ?? name, phone: phone ?? known?.phone ?? null }]);
    this.error.set('');
  }

  protected pick(rider: Rider): void {
    this.addRider(rider.name, null);
    this.typed.set('');
    this.nameInput()?.nativeElement.focus();
  }

  protected removeRider(rider: RiderRef): void {
    this.riders.update((list) => list.filter((r) => r !== rider));
  }

  /** Tapping a chip puts it back in the inputs to change the name or phone. */
  protected editRider(rider: RiderRef): void {
    if (this.typed().trim() && !this.addTyped()) return;
    this.removeRider(rider);
    this.typed.set(rider.name);
    this.typedPhone.set(rider.phone ? formatPhone(rider.phone) : '');
    this.nameInput()?.nativeElement.focus();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.addTyped();
    } else if (event.key === 'Backspace' && !this.typed() && this.riders().length) {
      this.riders.update((list) => list.slice(0, -1));
    }
  }

  protected onPhoneKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (this.addTyped()) this.nameInput()?.nativeElement.focus();
    }
  }

  private findKnown(name: string): Rider | undefined {
    const key = name.trim().replace(/\s+/g, ' ').toLowerCase();
    return key ? this.knownRiders().find((r) => r.name.toLowerCase() === key) : undefined;
  }

  protected save(): void {
    if (this.typed().trim() && !this.addTyped()) return; // name typed but not yet added
    if (!this.riders().length) {
      this.error.set('Add at least one person who joined.');
      return;
    }
    if (this.clash()) return;
    const req = { date: this.date(), slot: this.slot(), riders: this.riders() };
    const editing = this.editing();
    const call = editing ? this.api.update(editing.id, req) : this.api.create(req);
    this.busy.set(true);
    this.error.set('');
    call.subscribe({
      next: () => this.saved.emit(),
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  protected remove(): void {
    const trip = this.editing();
    if (!trip) return;
    if (!this.confirmDelete()) {
      this.confirmDelete.set(true);
      return;
    }
    this.busy.set(true);
    this.api.delete(trip.id).subscribe({
      next: () => this.saved.emit(),
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  close(): void {
    this.closed.emit();
  }

  /**
   * If a trip already exists for the chosen date + slot:
   * - while adding, switch to editing that trip (so you never get two Morning trips on one day);
   * - while editing a different trip, warn instead of saving.
   */
  private checkExisting(): void {
    const date = this.date();
    const slot = this.slot();
    this.clash.set(null);
    this.notice.set('');
    this.api.list(date, date).subscribe({
      next: (list) => {
        if (date !== this.date() || slot !== this.slot()) return; // user changed it meanwhile
        const match = list.find((t) => t.slot === slot);
        const editing = this.editing();
        if (!match || match.id === editing?.id) return;
        if (editing && editing.id !== this.data().trip?.id) {
          // we had auto-switched to another trip earlier; switch again
          this.loadExisting(match);
        } else if (editing) {
          this.clash.set(match);
        } else {
          this.loadExisting(match);
        }
      },
      error: () => {},
    });
  }

  private loadExisting(trip: Trip): void {
    const typedRiders = this.riders();
    this.editing.set(trip);
    this.riders.set(trip.riders.map((r) => ({ ...r })));
    typedRiders.forEach((r) => this.addRider(r.name, r.phone ?? null));
    const label = trip.slot === 'MORNING' ? 'morning' : 'evening';
    this.notice.set(`A ${label} trip is already saved for this day. You're editing it.`);
  }
}
