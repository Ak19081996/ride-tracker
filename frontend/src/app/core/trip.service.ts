import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Rider, Trip, TripRequest } from './models';

/**
 * Where trips are saved. Two implementations:
 * - HttpTripService: the Java (Spring Boot) API — the normal build.
 * - ClaudeDbTripService: Claude artifact storage — the `claude` build hosted on claude.ai.
 */
export abstract class TripService {
  abstract list(from: string, to: string): Observable<Trip[]>;
  abstract create(req: TripRequest): Observable<Trip>;
  abstract update(id: Trip['id'], req: TripRequest): Observable<Trip>;
  abstract delete(id: Trip['id']): Observable<void>;
  /** Moves a trip to another day, keeping its riders, Morning/Evening and payments. */
  abstract move(id: Trip['id'], date: string): Observable<Trip>;
  /** Marks a named (WhatsApp) rider on a trip as paid or not paid. */
  abstract setPaid(id: Trip['id'], name: string, paid: boolean): Observable<Trip>;
  /** Saved people (the People list), A to Z. */
  abstract riders(): Observable<Rider[]>;
  abstract addPerson(name: string, phone: string | null): Observable<Rider>;
  abstract updatePerson(id: Rider['id'], name: string, phone: string | null): Observable<Rider>;
  /** Removes someone from the People list; past trips keep their name. */
  abstract deletePerson(id: Rider['id']): Observable<void>;
}

/** An error whose message is already fit to show the user. */
export class FriendlyError extends Error {}

/** Pulls a readable message out of an error from either backend. */
export function errorMessage(err: unknown): string {
  if (err instanceof FriendlyError) return err.message;
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'Cannot reach the server. Check your internet connection.';
    return err.error?.detail || err.error?.message || `Something went wrong (${err.status})`;
  }
  const code = (err as { code?: string } | null)?.code;
  if (code === 'quota_exceeded') return 'Storage is full. Delete some old trips and try again.';
  if (code) return "Couldn't save to storage right now. Please try again.";
  return 'Something went wrong';
}
