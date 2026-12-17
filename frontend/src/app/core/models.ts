export type TripSlot = 'MORNING' | 'EVENING';

export interface Trip {
  id: number | string;
  date: string; // yyyy-MM-dd
  slot: TripSlot;
  riders: string[];
}

export interface TripRequest {
  date: string;
  slot: TripSlot;
  riders: string[];
}

export interface Rider {
  id: number | string;
  name: string;
}
