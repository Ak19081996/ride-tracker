import { forkJoin } from 'rxjs';
import { TopBar } from '../core/top-bar';
import { Component, DestroyRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FullCalendarComponent, FullCalendarModule } from '@fullcalendar/angular';
import {
  CalendarOptions,
  DatesSetArg,
  EventClickArg,
  EventContentArg,
  EventDropArg,
  EventInput,
} from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin, { DateClickArg } from '@fullcalendar/interaction';
import timeGridPlugin from '@fullcalendar/timegrid';
import { environment } from '../../environments/environment';
import { AuthService } from '../core/auth.service';
import { addDays, prettyDate, toIsoDate } from '../core/dates';
import { Trip, TripSlot, tripCount, tripPeople } from '../core/models';
import { PAY_LABEL, PayState, payState, rideTaken } from '../core/payment';
import { formatPhone } from '../core/phone';
import { TripService, errorMessage } from '../core/trip.service';
import { TripDialog, TripDialogData } from '../trip-dialog/trip-dialog';
import { MarkPaidDialog, PayRide } from '../core/mark-paid-dialog';
import { NavTabs } from '../core/nav-tabs';
import { ShareSeatsDialog } from './share-seats';
import { MessageRidersDialog } from './message-riders';
import { RiderRef } from '../core/models';
import { ACT_AS } from '../core/act-as';
import { closedLabel, closedMessage, slotOpen } from '../core/slots';
import { DueGroup, MoneyDetailsDialog, PaidGroup } from './money-details';
import { SeatRequestsDialog } from '../requests/seat-requests-dialog';
import { SeatRequestsService, waiting } from '../requests/seat-requests.service';
import { RiderLetter, SLOT_TIMES, escapeHtml, monthEventHtml, riderLetters } from '../core/month-event';


@Component({
  selector: 'app-dashboard',
  imports: [TopBar, FullCalendarModule, TripDialog, NavTabs, ShareSeatsDialog, MarkPaidDialog, MessageRidersDialog, SeatRequestsDialog, MoneyDetailsDialog],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class DashboardPage {
  private readonly trips = inject(TripService);
  protected readonly auth = inject(AuthService);
  /** Set when an admin is acting as a user: every ride can be changed, past or not. */
  private readonly actAs = inject(ACT_AS, { optional: true });
  protected readonly admin = !!this.actAs;
  /** On claude.ai, Claude handles sign-in, so there is no Log out button; the admin page has its own bar. */
  protected readonly showLogout = environment.mode !== 'claude' && !this.admin;
  /** "Tap again" confirm for setting a paid rider back to not paid (admin only): "tripId:name". */
  protected readonly unpayAsk = signal<string | null>(null);
  private readonly calendar = viewChild(FullCalendarComponent);

  private range: { from: string; to: string } | null = null;
  protected readonly loaded = signal<Trip[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly dialog = signal<TripDialogData | null>(null);
  /** The day shown under the calendar: Morning and Evening for one date (today to start with). */
  protected readonly dayOpen = signal<string | null>(toIsoDate(new Date()));
  /** Money at a glance: received this month (from the Tracker) and rides still to collect. */
  protected readonly money = signal<{
    received: number;
    dueRides: number;
    dueNames: string[];
    anyRides?: boolean;
    paidRides: number;
    paid: PaidGroup[];
    due: DueGroup[];
  } | null>(null);
  /** Tap a money card: who paid, or who still needs to pay, for the month on screen. */
  protected readonly moneyOpen = signal<'received' | 'due' | null>(null);
  /** The "Share seats" popup for one day. */
  protected readonly share = signal<{ date: string; slot: TripSlot; taken: Record<TripSlot, RiderLetter[]> } | null>(
    null,
  );
  protected readonly toast = signal<{ text: string; undo?: () => void } | null>(null);
  private toastTimer?: ReturnType<typeof setTimeout>;
  protected readonly formatPhone = formatPhone;
  protected readonly payLabel = PAY_LABEL;
  /** Tap "Not paid ›" in the day popup: ask for the amount and the date received. */
  protected readonly markPaid = signal<{ name: string; rides: PayRide[] } | null>(null);
  protected readonly slots: TripSlot[] = ['MORNING', 'EVENING'];

  /** Seat requests from riders (your own account only, not in Act as user or on claude.ai). */
  private readonly seatRequests = inject(SeatRequestsService);
  protected readonly requestsOpen = signal(false);
  protected readonly waitingRequests = computed(() => (this.showLogout ? waiting(this.seatRequests.list()) : []));
  protected requestsFor(date: string, slot: TripSlot): number {
    return this.waitingRequests().filter((r) => r.date === date && r.slot === slot).length;
  }
  private loadRequests(): void {
    if (!this.showLogout) return;
    this.seatRequests.load().subscribe({ error: () => {} });
  }
  protected closeRequests(): void {
    this.requestsOpen.set(false);
    this.loadRequests();
  }

  /** Seats can be shared for today and later days only. */
  /** The "Message riders" popup for one ride. */
  protected readonly message = signal<{ date: string; slot: TripSlot; riders: RiderRef[]; quickRide: number } | null>(null);

  /** Message riders turns off once the ride has happened (10 AM / 7 PM, as for "Not paid"). */
  protected rideOver(trip: Trip): boolean {
    return rideTaken(trip, new Date());
  }
  protected readonly msgUntil: Record<TripSlot, string> = { MORNING: '10 AM', EVENING: '7 PM' };

  protected isPast(date: string): boolean {
    return date < toIsoDate(new Date());
  }
  protected readonly slotInfo = SLOT_TIMES;

  protected readonly day = computed(() => {
    const date = this.dayOpen();
    if (!date) return null;
    const find = (slot: TripSlot) => this.loaded().find((t) => t.date === date && t.slot === slot) ?? null;
    return { date, label: prettyDate(date), MORNING: find('MORNING'), EVENING: find('EVENING') };
  });

  constructor() {
    // Seat requests: now, every minute while the app is open, and when you come back to it.
    if (this.showLogout) {
      this.loadRequests();
      const timer = setInterval(() => {
        if (document.visibilityState === 'visible' && !this.requestsOpen()) this.loadRequests();
      }, 60_000);
      const onShow = () => document.visibilityState === 'visible' && !this.requestsOpen() && this.loadRequests();
      document.addEventListener('visibilitychange', onShow);
      inject(DestroyRef).onDestroy(() => {
        clearInterval(timer);
        document.removeEventListener('visibilitychange', onShow);
      });
    }
    // Ring the chosen day in the calendar (the calendar redraws its cells, so re-apply after every load).
    effect(() => {
      const date = this.dayOpen();
      this.loaded();
      setTimeout(() => {
        document.querySelectorAll('.fc .is-sel').forEach((el) => el.classList.remove('is-sel'));
        if (date) document.querySelectorAll(`.fc [data-date="${date}"]`).forEach((el) => el.classList.add('is-sel'));
      });
    });
  }

  /** Can this slot still be added or changed? Users: until 1 PM / 8 PM on the day. Admins: always. */
  protected open(date: string, slot: TripSlot): boolean {
    return this.admin || slotOpen(date, slot);
  }

  protected lockLabel(date: string): string {
    return closedLabel(date);
  }

  /** Admin: set a paid rider back to not paid, after a second tap. */
  protected unpay(trip: Trip, name: string): void {
    const key = `${trip.id}:${name}`;
    if (this.unpayAsk() !== key) {
      this.unpayAsk.set(key);
      return;
    }
    this.unpayAsk.set(null);
    this.trips.setPaid(trip.id, name, false).subscribe({
      next: (saved) => this.loaded.update((list) => list.map((t) => (t.id === saved.id ? saved : t))),
      error: (err) => this.showToast(errorMessage(err)),
    });
  }

  protected rupees(n: number): string {
    return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }

  /** The month the calendar shows (its first day), for the money cards. */
  protected readonly viewMonth = signal(toIsoDate(new Date()).slice(0, 8) + '01');
  protected readonly monthName = computed(() => {
    const [y, m] = this.viewMonth().split('-').map(Number);
    const sameYear = y === new Date().getFullYear();
    return new Date(y, m - 1, 1).toLocaleDateString('en-IN', sameYear ? { month: 'long' } : { month: 'short', year: 'numeric' });
  });

  /** Money cards for the month on screen: money received for its rides, and its rides still to collect. */
  private loadMoney(): void {
    if (!this.showLogout) return; // the Claude build has no Tracker
    const monthStart = this.viewMonth();
    const [y, m] = monthStart.split('-').map(Number);
    const monthEnd = toIsoDate(new Date(y, m, 0));
    // By the ride's date: a December ride paid on 2 January counts for December.
    forkJoin([this.trips.ridePayments(monthStart, monthEnd), this.trips.list(monthStart, monthEnd)]).subscribe({
      next: ([pays, trips]) => {
        if (this.viewMonth() !== monthStart) return; // the month changed meanwhile
        const now = new Date();
        const names = new Map<string, string>();
        const due = new Map<string, DueGroup>();
        let dueRides = 0;
        const sorted = [...trips].sort((a, b) => a.date.localeCompare(b.date) || (a.slot === 'MORNING' ? -1 : 1));
        for (const trip of sorted)
          for (const r of trip.riders)
            if (payState(trip, r, now) === 'due') {
              dueRides++;
              const key = r.name.trim().toLowerCase();
              names.set(key, r.name.trim());
              const g = due.get(key) ?? { name: r.name.trim(), phone: null, rides: [] };
              g.rides.push({ date: trip.date, slot: trip.slot });
              if (r.phone) g.phone = r.phone;
              due.set(key, g);
            }
        const paid = new Map<string, PaidGroup>();
        for (const p of [...pays].sort((a, b) => a.date.localeCompare(b.date) || (a.slot === 'MORNING' ? -1 : 1))) {
          const key = p.name.trim().toLowerCase();
          const g = paid.get(key) ?? { name: p.name.trim(), total: 0, items: [] };
          g.total += Number(p.amount);
          g.items.push({ date: p.date, slot: p.slot, amount: Number(p.amount), receivedOn: p.receivedOn });
          paid.set(key, g);
        }
        this.money.set({
          received: pays.reduce((sum, p) => sum + Number(p.amount), 0),
          dueRides,
          dueNames: [...names.values()],
          anyRides: trips.some((t) => t.riders.length > 0),
          paidRides: pays.length,
          paid: [...paid.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
          due: [...due.values()].sort((a, b) => b.rides.length - a.rides.length || a.name.localeCompare(b.name)),
        });
      },
      error: () => {},
    });
  }

  protected readonly summary = computed(() => {
    const list = this.loaded();
    const people = new Set(list.flatMap((t) => t.riders.map((r) => r.name.toLowerCase())));
    const quickRide = list.reduce((sum, t) => sum + (t.quickRide ?? 0), 0);
    return { trips: list.length, people: people.size, quickRide };
  });

  private readonly events = computed<EventInput[]>(() =>
    this.loaded().map((t) => {
      const s = SLOT_TIMES[t.slot];
      return {
        id: String(t.id),
        title: tripPeople(t).join(', '),
        start: `${t.date}T${s.start}`,
        end: `${t.date}T${s.end}`,
        classNames: [t.slot === 'MORNING' ? 'trip-morning' : 'trip-evening'],
        // Always drawn at its slot's time, so in Week view it can only move to another day.
        durationEditable: false,
        // Users can only drag rides that are still open.
        startEditable: this.admin || slotOpen(t.date, t.slot),
        extendedProps: { trip: t },
      };
    }),
  );

  protected readonly options = computed<CalendarOptions>(() => ({
    plugins: [dayGridPlugin, timeGridPlugin, interactionPlugin],
    initialView: 'dayGridMonth',
    headerToolbar: {
      left: 'prev,next today',
      center: 'title',
      right: 'dayGridMonth,timeGridWeek,timeGridDay',
    },
    buttonText: { today: 'Today', month: 'Month', week: 'Week', day: 'Day' },
    firstDay: 1,
    height: 'auto',
    allDaySlot: false,
    slotMinTime: '06:00:00',
    slotMaxTime: '21:00:00',
    nowIndicator: true,
    dayMaxEvents: false,
    displayEventTime: false,
    eventOrder: 'start',
    events: this.events(),
    // Press and hold a ride, then drag it to another day (Month and Week views).
    editable: true,
    eventDurationEditable: false,
    eventLongPressDelay: 400,
    dragScroll: true,
    views: { timeGridDay: { editable: false } },
    eventDrop: (arg) => this.onEventDrop(arg),
    eventContent: (arg) => this.renderEvent(arg),
    eventClick: (arg) => this.onEventClick(arg),
    dateClick: (arg) => this.onDateClick(arg),
    datesSet: (arg) => this.onDatesSet(arg),
  }));

  protected addTrip(): void {
    const api = this.calendar()?.getApi();
    // Default to the next slot that's still open: today morning, today evening, then tomorrow morning.
    // In Day view, the day being looked at.
    let date = new Date();
    let slot: TripSlot = 'MORNING';
    if (api?.view.type === 'timeGridDay') date = api.getDate();
    const iso = toIsoDate(date);
    if (!this.open(iso, 'MORNING') || date.getHours() >= 13) slot = 'EVENING';
    if (!this.open(iso, slot)) {
      date = addDays(new Date(), 1);
      slot = 'MORNING';
    }
    this.dialog.set({ date: toIsoDate(date), slot });
  }

  protected onSaved(): void {
    this.dialog.set(null);
    this.reload();
  }

  private renderEvent(arg: EventContentArg) {
    const trip = arg.event.extendedProps['trip'] as Trip;
    const s = SLOT_TIMES[trip.slot];
    const now = new Date();
    const qr = trip.quickRide > 0 ? trip.quickRide : 0;
    const qrLabel = qr === 1 ? 'Quick Ride' : `Quick Ride ×${qr}`;
    const states: PayState[] = trip.riders.map((r) => payState(trip, r, now));
    // One payment dot per rider: red not paid, green paid, yellow upcoming, grey Quick Ride.
    const dots =
      states.map((st) => `<i class="pd pay-${st}"></i>`).join('') + '<i class="pd pay-qr"></i>'.repeat(qr);
    const viewType = arg.view.type;
    if (viewType === 'dayGridMonth') {
      return { html: monthEventHtml(trip, now) };
    }
    if (viewType === 'timeGridWeek') {
      const names = trip.riders
        .map((r, i) => `<span class="wk-nm"><i class="pd pay-${states[i]}"></i>${escapeHtml(r.name)}</span>`)
        .concat(qr ? [`<span class="wk-nm"><i class="pd pay-qr"></i>QR×${qr}</span>`] : [])
        .join('');
      return { html: `<div class="ev ev-block"><div class="ev-title">${s.icon}</div>${names}</div>` };
    }
    // Day view has room for phone numbers and a status label.
    const rows = trip.riders
      .map((r, i) => {
        const phone = r.phone ? ` <span class="ev-phone">${escapeHtml(formatPhone(r.phone))}</span>` : '';
        return `<div class="ev-row pay-${states[i]}"><span class="ev-row-name">${escapeHtml(r.name)}${phone}</span><span class="ev-tag">${PAY_LABEL[states[i]]}</span></div>`;
      })
      .concat(qr ? [`<div class="ev-row pay-qr"><span class="ev-row-name">🚗 ${qrLabel}</span><span class="ev-tag">In app</span></div>`] : [])
      .join('');
    return {
      html: `<div class="ev ev-block"><div class="ev-title">${s.icon} ${s.label} · ${tripCount(trip)}</div><div class="ev-names">${rows}</div></div>`,
    };
  }

  /** Tap a day or a ride: the day popup with Morning and Evening. */
  protected readonly tripCount = tripCount;

  protected state(trip: Trip, r: Trip['riders'][number]): PayState {
    return payState(trip, r);
  }

  protected payRider(trip: Trip, r: Trip['riders'][number]): void {
    if (r.paid) return;
    this.markPaid.set({ name: r.name, rides: [{ tripId: trip.id, date: trip.date, slot: trip.slot }] });
  }

  protected onPaid(saved: Trip[]): void {
    const byId = new Map(saved.map((t) => [t.id, t]));
    this.loaded.update((list) => list.map((t) => byId.get(t.id) ?? t));
    this.markPaid.set(null);
    this.loadMoney();
  }

  protected openDay(date: string): void {
    this.dayOpen.set(date);
    // Bring the day's rides into view below the calendar.
    setTimeout(() => document.getElementById('day-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
  }

  protected openShare(date: string, slot: TripSlot): void {
    if (this.isPast(date)) return;
    const now = new Date();
    const riders = (s: TripSlot) => {
      const t = this.loaded().find((x) => x.date === date && x.slot === s);
      return t ? riderLetters(t, now) : [];
    };
    this.share.set({ date, slot, taken: { MORNING: riders('MORNING'), EVENING: riders('EVENING') } });
  }

  protected editSlot(date: string, slot: TripSlot, trip: Trip | null): void {
    this.dialog.set({ date, slot, trip: trip ?? undefined });
  }

  private onEventDrop(arg: EventDropArg): void {
    const trip = arg.event.extendedProps['trip'] as Trip;
    const to = toIsoDate(arg.event.start!);
    if (to === trip.date) {
      arg.revert(); // moved within the same day (Week view): snap back to its time
      return;
    }
    if (!this.open(to, trip.slot)) {
      arg.revert();
      this.showToast(closedMessage(to, trip.slot));
      return;
    }
    const slotName = trip.slot === 'MORNING' ? 'morning' : 'evening';
    if (this.loaded().some((t) => t.id !== trip.id && t.date === to && t.slot === trip.slot)) {
      arg.revert();
      this.showToast(`${shortDate(to)} already has ${trip.slot === 'MORNING' ? 'a' : 'an'} ${slotName} ride`);
      return;
    }
    this.moveTrip(trip, to, arg.revert);
  }

  private moveTrip(trip: Trip, to: string, revert?: () => void, isUndo = false): void {
    const from = trip.date;
    this.trips.move(trip.id, to).subscribe({
      next: (moved) => {
        this.loaded.update((list) => list.filter((t) => t.id !== trip.id).concat(moved));
        const icon = SLOT_TIMES[trip.slot].icon;
        const label = SLOT_TIMES[trip.slot].label;
        this.showToast(
          isUndo ? `${icon} ${label} ride is back on ${shortDate(to)}` : `Moved ${icon} ${label} ride to ${shortDate(to)}`,
          isUndo ? undefined : () => this.moveTrip(moved, from, undefined, true),
        );
        this.reload();
      },
      error: (err) => {
        revert?.();
        this.showToast(errorMessage(err));
      },
    });
  }

  private showToast(text: string, undo?: () => void): void {
    clearTimeout(this.toastTimer);
    this.toast.set({ text, undo });
    this.toastTimer = setTimeout(() => this.toast.set(null), 6000);
  }

  protected undo(): void {
    const t = this.toast();
    this.toast.set(null);
    t?.undo?.();
  }

  private onEventClick(arg: EventClickArg): void {
    const trip = arg.event.extendedProps['trip'] as Trip;
    this.openDay(trip.date);
  }

  /** Tapping a day never switches view: Week and Day open only from their buttons. */
  private onDateClick(arg: DateClickArg): void {
    this.openDay(toIsoDate(arg.date));
  }

  private onDatesSet(arg: DatesSetArg): void {
    // FullCalendar's end date is exclusive.
    this.range = { from: toIsoDate(arg.start), to: toIsoDate(addDays(arg.end, -1)) };
    const month = toIsoDate(arg.view.currentStart).slice(0, 8) + '01';
    if (month !== this.viewMonth()) {
      this.viewMonth.set(month);
      this.money.set(null);
    }
    const open = this.dayOpen();
    if (open && (open < this.range.from || open > this.range.to)) {
      const today = toIsoDate(new Date());
      this.dayOpen.set(today >= this.range.from && today <= this.range.to ? today : null);
    }
    this.reload();
  }

  protected reload(): void {
    if (!this.range) return;
    this.loading.set(true);
    this.error.set('');
    this.trips.list(this.range.from, this.range.to).subscribe({
      next: (list) => {
        this.loaded.set(list);
        this.loading.set(false);
      },
      complete: () => this.loadMoney(),
      error: (err) => {
        this.loading.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }
}

/** "Thu 17 Dec" */
function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
}

