import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { PaidItem, PaymentEntry, Rider, Trip, TripRequest, UnrecordedPayment } from './models';
import { TripService } from './trip.service';

/** Saves trips through the Java backend's REST API. */
@Injectable()
export class HttpTripService extends TripService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/api`;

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

  payments(from: string, to: string): Observable<PaymentEntry[]> {
    return this.http.get<PaymentEntry[]>(`${this.base}/payments`, { params: { from, to } });
  }

  ridePayments(from: string, to: string): Observable<PaymentEntry[]> {
    return this.http.get<PaymentEntry[]>(`${this.base}/payments/rides`, { params: { from, to } });
  }

  unrecorded(): Observable<UnrecordedPayment[]> {
    return this.http.get<UnrecordedPayment[]>(`${this.base}/payments/unrecorded`);
  }

  riders(): Observable<Rider[]> {
    return this.http.get<Rider[]>(`${this.base}/riders`);
  }

  addPerson(name: string, phone: string | null): Observable<Rider> {
    return this.http.post<Rider>(`${this.base}/riders`, { name, phone });
  }

  updatePerson(id: Rider['id'], name: string, phone: string | null): Observable<Rider> {
    return this.http.put<Rider>(`${this.base}/riders/${id}`, { name, phone });
  }

  deletePerson(id: Rider['id']): Observable<void> {
    return this.http.delete<void>(`${this.base}/riders/${id}`);
  }
}
