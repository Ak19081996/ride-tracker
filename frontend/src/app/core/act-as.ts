import { HttpClient } from '@angular/common/http';
import { Injectable, InjectionToken, WritableSignal, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { environment } from '../../environments/environment';
import { PaidItem, PaymentEntry, Rider, Trip, TripRequest, UnrecordedPayment } from './models';
import { TripService } from './trip.service';

/** Set by the admin's "Act as user" page: whose rides the calendar shows and changes. */
export interface ActAs {
  userId: WritableSignal<number | null>;
}
export const ACT_AS = new InjectionToken<ActAs>('ACT_AS');

/** The calendar's TripService while an admin acts as a user: the same calls, on that user's rides. */
@Injectable()
export class ActAsTripService extends TripService {
  private readonly http = inject(HttpClient);
  private readonly actAs = inject(ACT_AS);

  private get base(): string {
    return `${environment.apiUrl}/api/admin/users/${this.actAs.userId()}`;
  }

  list(from: string, to: string): Observable<Trip[]> {
    return this.http.get<Trip[]>(`${this.base}/trips`, { params: { from, to } });
  }
  create(req: TripRequest): Observable<Trip> {
    return this.http.post<Trip>(`${this.base}/trips`, req);
  }
  update(id: Trip['id'], req: TripRequest): Observable<Trip> {
    return this.http.put<Trip>(`${this.base}/trips/${id}`, req);
  }
  delete(id: Trip['id']): Observable<void> {
    return this.http.delete<void>(`${this.base}/trips/${id}`);
  }
  move(id: Trip['id'], date: string): Observable<Trip> {
    return this.http.put<Trip>(`${this.base}/trips/${id}/move`, { date });
  }
  setPaid(id: Trip['id'], name: string, paid: boolean): Observable<Trip> {
    return this.http.put<Trip>(`${this.base}/trips/${id}/paid`, { name, paid });
  }
  recordPayment(receivedOn: string, items: PaidItem[]): Observable<Trip[]> {
    return this.http.post<Trip[]>(`${this.base}/payments`, { receivedOn, items });
  }
  payments(): Observable<PaymentEntry[]> {
    return of([]);
  }
  ridePayments(from: string, to: string): Observable<PaymentEntry[]> {
    return this.http.get<PaymentEntry[]>(`${this.base}/payments/rides`, { params: { from, to } });
  }
  unrecorded(): Observable<UnrecordedPayment[]> {
    return of([]);
  }
  riders(): Observable<Rider[]> {
    return this.http.get<Rider[]>(`${this.base}/riders`);
  }
  addPerson(): Observable<Rider> {
    throw new Error('Not available when acting as a user');
  }
  updatePerson(): Observable<Rider> {
    throw new Error('Not available when acting as a user');
  }
  deletePerson(): Observable<void> {
    throw new Error('Not available when acting as a user');
  }
}
