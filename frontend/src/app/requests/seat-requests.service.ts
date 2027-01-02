import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { TripSlot } from '../core/models';
import { AuthService } from '../core/auth.service';

export type RequestStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED';

export interface SeatRequest {
  id: number;
  name: string;
  phone: string;
  date: string;
  slot: TripSlot;
  pickup: string | null;
  status: RequestStatus;
  createdAt: string;
  seatsLeft: number;
  seats: number;
  /** Saved person this request matches, or null for someone new. */
  person: string | null;
  /** A saved person has the same name but a different number. */
  sameNameOtherNumber: boolean;
}

export interface AcceptResult {
  request: SeatRequest;
  driverMobile: string | null;
  driverName: string;
}

export interface RequestLink {
  token: string;
  enabled: boolean;
  daysAhead: number;
  seats: number;
}

/** The driver's side of seat requests. */
@Injectable({ providedIn: 'root' })
export class SeatRequestsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/api/seat-requests`;
  private readonly auth = inject(AuthService);

  /** Last loaded list, shared by the Calendar banner and the requests sheet. */
  readonly list = signal<SeatRequest[]>([]);
  readonly link = signal<RequestLink | null>(null);

  load(): Observable<SeatRequest[]> {
    return this.http.get<SeatRequest[]>(this.base).pipe(tap((l) => this.list.set(l)));
  }

  accept(id: number, force: boolean, same: boolean): Observable<AcceptResult> {
    const q = new URLSearchParams();
    if (force) q.set('force', 'true');
    if (same) q.set('same', 'true');
    const qs = q.toString();
    return this.http.post<AcceptResult>(`${this.base}/${id}/accept${qs ? '?' + qs : ''}`, null).pipe(
      tap((r) => this.replace(r.request)),
    );
  }

  decline(id: number): Observable<SeatRequest> {
    return this.http.post<SeatRequest>(`${this.base}/${id}/decline`, null).pipe(tap((r) => this.replace(r)));
  }

  loadLink(): Observable<RequestLink> {
    return this.http.get<RequestLink>(`${this.base}/link`).pipe(tap((l) => this.link.set(l)));
  }

  updateLink(change: Partial<Omit<RequestLink, 'token'>>): Observable<RequestLink> {
    return this.http.put<RequestLink>(`${this.base}/link`, change).pipe(tap((l) => this.link.set(l)));
  }

  newLink(): Observable<RequestLink> {
    return this.http.post<RequestLink>(`${this.base}/link/new`, null).pipe(tap((l) => this.link.set(l)));
  }

  /**
   * Share seats sent the request link for these rides, so riders can ask for them.
   * keepalive: the request still goes through when WhatsApp opens and this page goes to the background.
   */
  shareRides(date: string, slots: TripSlot[]): Promise<boolean> {
    const token = this.auth.token();
    if (!token) return Promise.resolve(false);
    return fetch(`${this.base}/shared`, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ date, slots }),
    })
      .then((r) => r.ok)
      .catch(() => false);
  }

  private replace(r: SeatRequest): void {
    this.list.update((all) => all.map((x) => (x.id === r.id ? r : x)));
  }
}

/** The address riders open: https://…/ride/<code>, or for one shared ride …?day=2027-01-03&rides=m (m, e or b). */
export function requestUrl(token: string, day?: string, rides?: TripSlot | 'BOTH'): string {
  const url = `${location.origin}/ride/${token}`;
  if (!day) return url;
  const r = rides === 'MORNING' ? 'm' : rides === 'EVENING' ? 'e' : 'b';
  return `${url}?day=${day}&rides=${r}`;
}

/** Requests the driver still has to answer. */
export function waiting(list: SeatRequest[]): SeatRequest[] {
  return list.filter((r) => r.status === 'PENDING');
}

/** Ask for a WhatsApp confirmation when adding someone: on unless turned off. Remembered on this phone. */
export const CONFIRM_KEY = 'ride-tracker.requests.confirm-wa';
/** Add the request link to Share seats messages: off unless turned on. */
export const SHARE_LINK_KEY = 'ride-tracker.requests.in-share';
