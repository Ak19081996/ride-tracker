import { RiderRef, Trip, TripSlot } from './models';

/** paid = green, due = ride taken but not paid (red), upcoming = ride not taken yet, not paid (yellow). */
export type PayState = 'paid' | 'due' | 'upcoming';

/** When a ride counts as taken: the end of the morning or evening drive. */
const RIDE_DONE_HOUR: Record<TripSlot, number> = { MORNING: 10, EVENING: 19 };

export function rideTaken(trip: Pick<Trip, 'date' | 'slot'>, now: Date = new Date()): boolean {
  const [y, m, d] = trip.date.split('-').map(Number);
  return new Date(y, m - 1, d, RIDE_DONE_HOUR[trip.slot]) <= now;
}

export function payState(trip: Pick<Trip, 'date' | 'slot'>, rider: RiderRef, now: Date = new Date()): PayState {
  if (rider.paid) return 'paid';
  return rideTaken(trip, now) ? 'due' : 'upcoming';
}

export const PAY_LABEL: Record<PayState, string> = {
  paid: '✓ Paid',
  due: 'Not paid',
  upcoming: 'Upcoming',
};
