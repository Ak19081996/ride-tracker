import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Rider, Trip, TripRequest } from './models';

@Injectable({ providedIn: 'root' })
export class TripService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/api`;

  list(from: string, to: string): Observable<Trip[]> {
    return this.http.get<Trip[]>(`${this.base}/trips`, { params: { from, to } });
  }

  create(req: TripRequest): Observable<Trip> {
    return this.http.post<Trip>(`${this.base}/trips`, req);
  }

  update(id: number, req: TripRequest): Observable<Trip> {
    return this.http.put<Trip>(`${this.base}/trips/${id}`, req);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/trips/${id}`);
  }

  riders(): Observable<Rider[]> {
    return this.http.get<Rider[]>(`${this.base}/riders`);
  }
}

/** Pulls a readable message out of an API error. */
export function errorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'Cannot reach the server. Check your internet connection.';
    return err.error?.detail || err.error?.message || `Something went wrong (${err.status})`;
  }
  return 'Something went wrong';
}
