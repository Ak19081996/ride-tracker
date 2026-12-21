import { toIsoDate } from './dates';
import { TripSlot } from './models';

/** Hour (24h, phone's time) after which a slot of today can no longer be added or changed by a user. */
export const SLOT_CLOSES: Record<TripSlot, number> = { MORNING: 13, EVENING: 20 };

/**
 * Normal users can add or change a ride until 1 PM (morning) or 8 PM (evening) on its day,
 * never on a past day. The server checks the same in India time. Admins aren't limited.
 */
export function slotOpen(date: string, slot: TripSlot, now = new Date()): boolean {
  const today = toIsoDate(now);
  if (date > today) return true;
  if (date < today) return false;
  return now.getHours() < SLOT_CLOSES[slot];
}

/** Short label for a closed slot: a past day, or today after its time. */
export function closedLabel(date: string, now = new Date()): string {
  return date < toIsoDate(now) ? 'Past' : 'Time passed';
}

export function closedMessage(date: string, slot: TripSlot, now = new Date()): string {
  if (date < toIsoDate(now)) return "Past rides can't be added or changed. Ask an admin if something needs fixing.";
  return slot === 'MORNING'
    ? 'Morning rides can only be added or changed until 1 PM on the day.'
    : 'Evening rides can only be added or changed until 8 PM on the day.';
}
