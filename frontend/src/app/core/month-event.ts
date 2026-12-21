import { Trip, TripSlot, tripCount, tripPeople } from './models';
import { PayState, payState } from './payment';

/** Where each trip is drawn in the week/day views, with its icon and label. */
export const SLOT_TIMES: Record<TripSlot, { start: string; end: string; icon: string; label: string }> = {
  MORNING: { start: '08:00', end: '10:00', icon: '🌅', label: 'Morning' },
  EVENING: { start: '17:00', end: '19:00', icon: '🌙', label: 'Evening' },
};

/** One person on a ride: first letter of the name and payment colour (Q = Quick Ride). */
export interface RiderLetter {
  letter: string;
  state: PayState | 'qr';
}

export function riderLetters(trip: Trip, now: Date): RiderLetter[] {
  return trip.riders
    .map((r): RiderLetter => ({ letter: (r.name.trim()[0] ?? '?').toUpperCase(), state: payState(trip, r, now) }))
    .concat(Array.from({ length: Math.max(0, trip.quickRide) }, () => ({ letter: 'Q', state: 'qr' as const })));
}

/** A ride in the Month view: a small sun or moon, then each rider's first letter coloured by payment. */
export function monthEventHtml(trip: Trip, now: Date): string {
  const letters = riderLetters(trip, now)
    .map((l) => `<b class="ml pay-${l.state}">${escapeHtml(l.letter)}</b>`)
    .join('');
  const mark = trip.slot === 'MORNING' ? '<span class="mk am">☀</span>' : '<span class="mk pm">☾</span>';
  return `<div class="ev ev-month ev-compact" title="${escapeHtml(tripPeople(trip).join(', '))} (${tripCount(trip)})">${mark}${letters}</div>`;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
