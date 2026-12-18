import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { FullCalendarComponent, FullCalendarModule } from '@fullcalendar/angular';
import {
  CalendarOptions,
  DatesSetArg,
  EventClickArg,
  EventContentArg,
  EventInput,
} from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin, { DateClickArg } from '@fullcalendar/interaction';
import timeGridPlugin from '@fullcalendar/timegrid';
import { environment } from '../../environments/environment';
import { AuthService } from '../core/auth.service';
import { addDays, toIsoDate } from '../core/dates';
import { Trip, TripSlot, tripCount, tripPeople } from '../core/models';
import { PAY_LABEL, payState } from '../core/payment';
import { formatPhone } from '../core/phone';
import { TripService, errorMessage } from '../core/trip.service';
import { TripDialog, TripDialogData } from '../trip-dialog/trip-dialog';
import { NavTabs } from '../core/nav-tabs';

/** Where each trip is drawn in the week/day views. */
const SLOT_TIMES: Record<TripSlot, { start: string; end: string; icon: string; label: string }> = {
  MORNING: { start: '08:00', end: '10:00', icon: '🌅', label: 'Morning' },
  EVENING: { start: '17:00', end: '19:00', icon: '🌙', label: 'Evening' },
};

@Component({
  selector: 'app-dashboard',
  imports: [FullCalendarModule, TripDialog, NavTabs],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class DashboardPage {
  private readonly trips = inject(TripService);
  protected readonly auth = inject(AuthService);
  /** On claude.ai, Claude handles sign-in, so there is no Log out button. */
  protected readonly showLogout = environment.mode !== 'claude';
  private readonly calendar = viewChild(FullCalendarComponent);

  private range: { from: string; to: string } | null = null;
  protected readonly loaded = signal<Trip[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly dialog = signal<TripDialogData | null>(null);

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
    eventContent: (arg) => this.renderEvent(arg),
    eventClick: (arg) => this.onEventClick(arg),
    dateClick: (arg) => this.onDateClick(arg),
    datesSet: (arg) => this.onDatesSet(arg),
  }));

  protected addTrip(): void {
    const api = this.calendar()?.getApi();
    // Default to today, or the day being looked at in Day view.
    let date = new Date();
    if (api?.view.type === 'timeGridDay') date = api.getDate();
    const slot: TripSlot = date.getHours() >= 13 ? 'EVENING' : 'MORNING';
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
    // Each WhatsApp rider coloured by payment: red not paid, green paid, yellow upcoming. Quick Ride grey.
    const pills = trip.riders
      .map((r) => `<span class="nm pay-${payState(trip, r, now)}">${escapeHtml(r.name)}</span>`)
      .concat(qr ? [`<span class="nm pay-qr">${qr === 1 ? 'QR' : `QR×${qr}`}</span>`] : [])
      .join('');
    // Day view has room for phone numbers and a status label.
    const rows = trip.riders
      .map((r) => {
        const state = payState(trip, r, now);
        const phone = r.phone ? ` <span class="ev-phone">${escapeHtml(formatPhone(r.phone))}</span>` : '';
        return `<div class="ev-row pay-${state}"><span class="ev-row-name">${escapeHtml(r.name)}${phone}</span><span class="ev-tag">${PAY_LABEL[state]}</span></div>`;
      })
      .concat(qr ? [`<div class="ev-row pay-qr"><span class="ev-row-name">🚗 ${qrLabel}</span><span class="ev-tag">In app</span></div>`] : [])
      .join('');
    const viewType = arg.view.type;
    const html =
      viewType === 'dayGridMonth'
        ? `<div class="ev"><span class="ev-icon">${s.icon}</span><span class="ev-names">${pills}</span></div>`
        : `<div class="ev ev-block"><div class="ev-title">${s.icon} <span class="ev-label">${s.label} · </span>${tripCount(trip)}</div><div class="ev-names">${viewType === 'timeGridDay' ? rows : pills}</div></div>`;
    return { html };
  }

  private onEventClick(arg: EventClickArg): void {
    const trip = arg.event.extendedProps['trip'] as Trip;
    this.dialog.set({ date: trip.date, slot: trip.slot, trip });
  }

  private onDateClick(arg: DateClickArg): void {
    const api = arg.view.calendar;
    if (arg.view.type === 'dayGridMonth') {
      api.changeView('timeGridDay', arg.date);
      return;
    }
    const slot: TripSlot = arg.date.getHours() >= 13 ? 'EVENING' : 'MORNING';
    const date = toIsoDate(arg.date);
    const existing = this.loaded().find((t) => t.date === date && t.slot === slot);
    this.dialog.set({ date, slot, trip: existing });
  }

  private onDatesSet(arg: DatesSetArg): void {
    // FullCalendar's end date is exclusive.
    this.range = { from: toIsoDate(arg.start), to: toIsoDate(addDays(arg.end, -1)) };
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
      error: (err) => {
        this.loading.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
