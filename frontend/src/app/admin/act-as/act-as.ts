import { TopBar } from '../../core/top-bar';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FullCalendarModule } from '@fullcalendar/angular';
import { CalendarOptions, DatesSetArg, EventClickArg, EventInput } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin, { DateClickArg } from '@fullcalendar/interaction';
import { environment } from '../../../environments/environment';
import { AuthService, Role } from '../../core/auth.service';
import { addDays, prettyDate, toIsoDate } from '../../core/dates';
import { RiderRef, Trip, TripSlot, tripCount, tripPeople } from '../../core/models';
import { SLOT_TIMES, monthEventHtml } from '../../core/month-event';
import { NavTabs } from '../../core/nav-tabs';
import { PAY_LABEL, PayState, payState } from '../../core/payment';
import { formatPhone } from '../../core/phone';
import { errorMessage } from '../../core/trip.service';

interface AdminUser {
  id: number;
  username: string;
  mobile: string | null;
  role: Role;
}

/**
 * Admins only: pick a user and see their rides in a Month calendar.
 * The only change allowed is setting a paid rider back to "Need to pay".
 */
@Component({
  selector: 'app-act-as',
  imports: [TopBar, FullCalendarModule, NavTabs],
  templateUrl: './act-as.html',
  styleUrls: ['../../dashboard/dashboard.css', './act-as.css'],
})
export class ActAsPage implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly auth = inject(AuthService);
  private readonly base = `${environment.apiUrl}/api/admin/users`;
  protected readonly formatPhone = formatPhone;
  protected readonly slots: TripSlot[] = ['MORNING', 'EVENING'];
  protected readonly slotInfo = SLOT_TIMES;
  protected readonly payLabel = PAY_LABEL;
  protected readonly tripCount = tripCount;

  protected readonly users = signal<AdminUser[]>([]);
  protected readonly userId = signal<number | null>(null);
  protected readonly user = computed(() => this.users().find((u) => u.id === this.userId()) ?? null);
  protected readonly loaded = signal<Trip[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly dayOpen = signal<string | null>(null);
  /** The "Mark as not paid?" confirm. */
  protected readonly confirm = signal<{ trip: Trip; name: string } | null>(null);
  protected readonly busy = signal(false);
  private range: { from: string; to: string } | null = null;

  protected readonly day = computed(() => {
    const date = this.dayOpen();
    if (!date) return null;
    const find = (slot: TripSlot) => this.loaded().find((t) => t.date === date && t.slot === slot) ?? null;
    return { date, label: prettyDate(date), MORNING: find('MORNING'), EVENING: find('EVENING') };
  });

  private readonly events = computed<EventInput[]>(() =>
    this.loaded().map((t) => ({
      id: String(t.id),
      title: tripPeople(t).join(', '),
      start: `${t.date}T${SLOT_TIMES[t.slot].start}`,
      end: `${t.date}T${SLOT_TIMES[t.slot].end}`,
      classNames: [t.slot === 'MORNING' ? 'trip-morning' : 'trip-evening'],
      extendedProps: { trip: t },
    })),
  );

  /** Month view only: no Week/Day, no dragging, no adding. */
  protected readonly options = computed<CalendarOptions>(() => ({
    plugins: [dayGridPlugin, interactionPlugin],
    initialView: 'dayGridMonth',
    headerToolbar: { left: 'prev,next today', center: 'title', right: '' },
    buttonText: { today: 'Today' },
    firstDay: 1,
    height: 'auto',
    dayMaxEvents: false,
    displayEventTime: false,
    eventOrder: 'start',
    editable: false,
    events: this.events(),
    eventContent: (arg) => ({ html: monthEventHtml(arg.event.extendedProps['trip'] as Trip, new Date()) }),
    eventClick: (arg: EventClickArg) => this.openDay((arg.event.extendedProps['trip'] as Trip).date),
    dateClick: (arg: DateClickArg) => this.openDay(toIsoDate(arg.date)),
    datesSet: (arg: DatesSetArg) => {
      this.range = { from: toIsoDate(arg.start), to: toIsoDate(addDays(arg.end, -1)) };
      this.reload();
    },
  }));

  ngOnInit(): void {
    this.http.get<AdminUser[]>(this.base).subscribe({
      next: (list) => {
        // Normal users first (A to Z), admins last.
        const sorted = [...list].sort(
          (a, b) => (a.role === 'ADMIN' ? 1 : 0) - (b.role === 'ADMIN' ? 1 : 0) || a.username.localeCompare(b.username),
        );
        this.users.set(sorted);
        // Keep the chosen user after a refresh: it's in the address (?user=12).
        const id = Number(this.route.snapshot.queryParamMap.get('user'));
        if (id && sorted.some((u) => u.id === id)) {
          this.userId.set(id);
          this.reload();
        }
      },
      error: (err) => this.error.set(errorMessage(err)),
    });
  }

  protected pick(value: string): void {
    this.userId.set(value ? Number(value) : null);
    this.router.navigate([], { queryParams: { user: value || null }, replaceUrl: true });
    this.dayOpen.set(null);
    this.loaded.set([]);
    this.reload();
  }

  protected state(trip: Trip, r: RiderRef): PayState {
    return payState(trip, r);
  }

  protected openDay(date: string): void {
    if (!this.userId()) return;
    this.confirm.set(null);
    this.dayOpen.set(date);
  }

  protected closeDay(): void {
    if (this.busy()) return;
    this.confirm.set(null);
    this.dayOpen.set(null);
  }

  protected unpay(): void {
    const c = this.confirm();
    const uid = this.userId();
    if (!c || !uid || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.http.put<Trip>(`${this.base}/${uid}/trips/${c.trip.id}/paid`, { name: c.name, paid: false }).subscribe({
      next: (saved) => {
        this.loaded.update((list) => list.map((t) => (t.id === saved.id ? saved : t)));
        this.busy.set(false);
        this.confirm.set(null);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  private reload(): void {
    const uid = this.userId();
    if (!uid || !this.range) return;
    const { from, to } = this.range;
    this.loading.set(true);
    this.error.set('');
    this.http.get<Trip[]>(`${this.base}/${uid}/trips`, { params: { from, to } }).subscribe({
      next: (list) => {
        if (this.userId() === uid) this.loaded.set(list);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }
}
