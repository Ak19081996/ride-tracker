export type TripSlot = 'MORNING' | 'EVENING';

/** A person on a trip. Phone is optional. */
export interface RiderRef {
  name: string;
  phone?: string | null;
}

export interface Trip {
  id: number | string;
  date: string; // yyyy-MM-dd
  slot: TripSlot;
  riders: RiderRef[];
}

export interface TripRequest {
  date: string;
  slot: TripSlot;
  riders: RiderRef[];
}

export interface Rider {
  id: number | string;
  name: string;
  phone?: string | null;
}
