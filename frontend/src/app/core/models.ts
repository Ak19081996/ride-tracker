export type TripSlot = 'MORNING' | 'EVENING';

/** A person on a trip. Phone is optional. */
export interface RiderRef {
  name: string;
  phone?: string | null;
  /** Whether this rider has paid for this trip (named riders only; Quick Ride pays in the app). */
  paid?: boolean;
  /** When adding to a trip: also keep this person in the People list (default yes). */
  save?: boolean;
}

export interface Trip {
  id: number | string;
  date: string; // yyyy-MM-dd
  slot: TripSlot;
  /** People who joined through WhatsApp (or directly): named, so you can remind them to pay. */
  riders: RiderRef[];
  /** How many joined through the Quick Ride app. They pay in the app, so no names. */
  quickRide: number;
}

export interface TripRequest {
  date: string;
  slot: TripSlot;
  riders: RiderRef[];
  quickRide: number;
}

/** Everyone on a trip, as short labels: named riders, then "Quick Ride" or "Quick Ride ×2". */
export function tripPeople(t: Pick<Trip, 'riders' | 'quickRide'>): string[] {
  const names = t.riders.map((r) => r.name);
  const qr = t.quickRide ?? 0;
  if (qr > 0) names.push(qr === 1 ? 'Quick Ride' : `Quick Ride ×${qr}`);
  return names;
}

export function tripCount(t: Pick<Trip, 'riders' | 'quickRide'>): number {
  return t.riders.length + (t.quickRide ?? 0);
}

export interface Rider {
  id: number | string;
  name: string;
  phone?: string | null;
}

/** One ride being paid for, with the amount received for it. */
export interface PaidItem {
  tripId: Trip['id'];
  name: string;
  amount: number;
}

/** One ride's payment in the Tracker. Entries with the same batch were received together. */
export interface PaymentEntry {
  id: number | string;
  batch: string;
  receivedOn: string;
  amount: number;
  tripId: Trip['id'];
  date: string;
  slot: TripSlot;
  name: string;
}

/** A ride marked paid before amounts were recorded. */
export interface UnrecordedPayment {
  tripId: Trip['id'];
  date: string;
  slot: TripSlot;
  name: string;
}
