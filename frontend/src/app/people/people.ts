import { TopBar } from '../core/top-bar';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { Rider, Trip } from '../core/models';
import { NavTabs } from '../core/nav-tabs';
import { payState } from '../core/payment';
import { formatPhone, normalizePhone } from '../core/phone';
import { TripService, errorMessage } from '../core/trip.service';
import { UnpaidRide, unpaidRides, whatsappNumber } from '../core/remind';
import { RemindDialog } from '../core/remind-dialog';
import { SendQrDialog } from '../core/send-qr-dialog';
import { environment } from '../../environments/environment';
import { MarkPaidDialog, PayRide, ridesToPay } from '../core/mark-paid-dialog';

interface PersonStats {
  rides: number;
  due: number;
  upcoming: number;
}

/** The People list: save names and phone numbers, edit or remove them. */
@Component({
  selector: 'app-people',
  imports: [TopBar, NavTabs, RemindDialog, MarkPaidDialog, SendQrDialog],
  templateUrl: './people.html',
  styleUrls: ['../dashboard/dashboard.css', './people.css'],
})
export class PeoplePage implements OnInit {
  private readonly api = inject(TripService);
  protected readonly auth = inject(AuthService);
  protected readonly formatPhone = formatPhone;

  protected readonly people = signal<Rider[]>([]);
  private readonly trips = signal<Trip[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  // Add form
  protected readonly newName = signal('');
  protected readonly newPhone = signal('');
  protected readonly addError = signal('');
  protected readonly added = signal('');
  protected readonly adding = signal(false);

  protected readonly search = signal('');
  /** The "Add person" form opens from the yellow button. */
  protected readonly showAdd = signal(false);

  // Inline edit
  protected readonly editingId = signal<Rider['id'] | null>(null);
  protected readonly editName = signal('');
  protected readonly editPhone = signal('');
  protected readonly editError = signal('');
  protected readonly confirmDelete = signal(false);
  protected readonly busy = signal(false);

  /** The "Remind to pay" popup. */
  protected readonly remind = signal<{ name: string; phone: string; rides: UnpaidRide[] } | null>(null);
  /** The "Send QR" popup. */
  protected readonly sendQr = signal<{ name: string; phone?: string | null; rides: UnpaidRide[] } | null>(null);
  protected readonly qrEnabled = environment.mode !== 'claude';

  protected openSendQr(p: Rider): void {
    this.error.set('');
    this.sendQr.set({ name: p.name, phone: p.phone, rides: unpaidRides(this.trips(), p.name) });
  }

  protected readonly shown = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.people().filter(
      (p) => !q || p.name.toLowerCase().includes(q) || (p.phone ?? '').replace(/\D/g, '').includes(q.replace(/\D/g, '') || '\u0000'),
    );
  });

  /** Rides and unpaid rides per person, by lower-cased name. */
  private readonly stats = computed(() => {
    const now = new Date();
    const map = new Map<string, PersonStats>();
    for (const t of this.trips()) {
      for (const r of t.riders) {
        const key = r.name.toLowerCase();
        const s = map.get(key) ?? { rides: 0, due: 0, upcoming: 0 };
        s.rides++;
        const state = payState(t, r, now);
        if (state === 'due') s.due++;
        if (state === 'upcoming') s.upcoming++;
        map.set(key, s);
      }
    }
    return map;
  });

  ngOnInit(): void {
    forkJoin([this.api.riders(), this.api.list('2000-01-01', '2100-12-31')]).subscribe({
      next: ([people, trips]) => {
        this.people.set(people);
        this.trips.set(trips);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(errorMessage(err));
        this.loading.set(false);
      },
    });
  }

  /** The "N to pay" popup: mark all, or chosen, rides as paid. */
  protected readonly markPaid = signal<{ name: string; rides: PayRide[] } | null>(null);

  protected openMarkPaid(p: Rider): void {
    const rides = ridesToPay(this.trips(), p.name);
    if (!rides.length) return;
    this.error.set('');
    this.markPaid.set({ name: p.name, rides });
  }

  protected onPaid(saved: Trip[]): void {
    const byId = new Map(saved.map((t) => [t.id, t]));
    this.trips.update((list) => list.map((t) => byId.get(t.id) ?? t));
    this.markPaid.set(null);
  }

  protected statsFor(p: Rider): PersonStats {
    return this.stats().get(p.name.toLowerCase()) ?? { rides: 0, due: 0, upcoming: 0 };
  }

  /** Opens the popup that asks for the amount, then sends you to WhatsApp. */
  protected openRemind(p: Rider): void {
    if (!p.phone) {
      this.error.set(`Add ${p.name}'s number (tap ✎) to send a reminder.`);
      return;
    }
    this.error.set('');
    this.remind.set({ name: p.name, phone: p.phone, rides: unpaidRides(this.trips(), p.name) });
  }

  /** Opens your WhatsApp chat with this person (nothing typed). */
  protected chatLink(phone: string): string {
    return `https://wa.me/${whatsappNumber(phone)}`;
  }

  protected noNumber(p: Rider): void {
    this.error.set(`Add ${p.name}'s number (tap ✎ Edit) to chat on WhatsApp.`);
  }

  protected initial(p: Rider): string {
    return p.name.trim().charAt(0).toUpperCase();
  }

  protected add(): void {
    const name = this.newName().trim().replace(/\s+/g, ' ');
    if (!name) {
      this.addError.set('Enter a name.');
      return;
    }
    const phone = normalizePhone(this.newPhone());
    if (phone === undefined) {
      this.addError.set("That phone number doesn't look right.");
      return;
    }
    this.adding.set(true);
    this.addError.set('');
    this.api.addPerson(name, phone).subscribe({
      next: (person) => {
        this.people.update((list) => sortByName([...list.filter((p) => p.id !== person.id), person]));
        this.newName.set('');
        this.newPhone.set('');
        this.added.set(`Saved ${person.name}.`);
        this.adding.set(false);
      },
      error: (err) => {
        this.addError.set(errorMessage(err));
        this.adding.set(false);
      },
    });
  }

  protected startEdit(p: Rider): void {
    this.editingId.set(p.id);
    this.editName.set(p.name);
    this.editPhone.set(p.phone ? formatPhone(p.phone) : '');
    this.editError.set('');
    this.confirmDelete.set(false);
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
  }

  protected saveEdit(p: Rider): void {
    const name = this.editName().trim().replace(/\s+/g, ' ');
    if (!name) {
      this.editError.set('Enter a name.');
      return;
    }
    const phone = normalizePhone(this.editPhone());
    if (phone === undefined) {
      this.editError.set("That phone number doesn't look right.");
      return;
    }
    this.busy.set(true);
    this.api.updatePerson(p.id, name, phone).subscribe({
      next: (saved) => {
        this.people.update((list) => sortByName(list.map((x) => (x.id === saved.id ? saved : x))));
        // Past trips now show the new name too.
        if (saved.name !== p.name) {
          const old = p.name.toLowerCase();
          this.trips.update((list) =>
            list.map((t) => ({ ...t, riders: t.riders.map((r) => (r.name.toLowerCase() === old ? { ...r, name: saved.name } : r)) })),
          );
        }
        this.editingId.set(null);
        this.busy.set(false);
      },
      error: (err) => {
        this.editError.set(errorMessage(err));
        this.busy.set(false);
      },
    });
  }

  protected remove(p: Rider): void {
    if (!this.confirmDelete()) {
      this.confirmDelete.set(true);
      return;
    }
    this.busy.set(true);
    this.api.deletePerson(p.id).subscribe({
      next: () => {
        this.people.update((list) => list.filter((x) => x.id !== p.id));
        this.editingId.set(null);
        this.busy.set(false);
      },
      error: (err) => {
        this.editError.set(errorMessage(err));
        this.busy.set(false);
      },
    });
  }

  protected onAddKey(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.add();
    }
  }
}

function sortByName(list: Rider[]): Rider[] {
  return [...list].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}
