import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, from, map, of, switchMap, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { FriendlyError } from './trip.service';

/** Longest side of the saved picture: plenty for a phone to scan, small enough to send quickly. */
const MAX_SIDE = 1200;
const MAX_BYTES = 1_400_000;

/**
 * Your UPI QR picture ("My UPI QR" in the account menu), kept on your account on the server.
 * Loaded once per login and shared by every page that sends it.
 */
@Injectable({ providedIn: 'root' })
export class QrService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiUrl}/api/account/qr`;

  /** The picture, or null when none is saved. undefined until loaded. */
  readonly blob = signal<Blob | null | undefined>(undefined);
  /** An address for showing the picture in an <img>. */
  readonly src = signal<string | null>(null);
  private owner = '';

  /** Fetches the picture (once per user unless forced). */
  load(force = false): Observable<Blob | null> {
    const who = this.auth.username();
    if (!force && this.owner === who && this.blob() !== undefined) return of(this.blob() ?? null);
    return this.http.get(this.url, { responseType: 'blob' }).pipe(
      catchError((err: HttpErrorResponse) => (err.status === 404 ? of(null) : throwError(() => err))),
      tap((b) => this.keep(who, b)),
    );
  }

  /** Shrinks the chosen picture if it's big, then saves it. */
  upload(file: File): Observable<void> {
    const who = this.auth.username();
    return from(shrink(file)).pipe(
      switchMap((b) => this.http.put<void>(this.url, b, { headers: { 'Content-Type': b.type } }).pipe(map(() => b))),
      tap((b) => this.keep(who, b)),
      map(() => undefined),
    );
  }

  remove(): Observable<void> {
    const who = this.auth.username();
    return this.http.delete<void>(this.url).pipe(tap(() => this.keep(who, null)));
  }

  private keep(who: string, b: Blob | null): void {
    this.owner = who;
    const old = this.src();
    if (old) URL.revokeObjectURL(old);
    this.blob.set(b);
    this.src.set(b ? URL.createObjectURL(b) : null);
  }
}

/** Redraws the picture at most MAX_SIDE pixels on its longest side, as PNG (or JPEG if that's still too big). */
async function shrink(file: File): Promise<Blob> {
  let img: HTMLImageElement;
  const url = URL.createObjectURL(file);
  try {
    img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new FriendlyError("That file isn't a picture we can read. Choose a screenshot of your QR."));
      i.src = url;
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const encode = (type: string, quality?: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  let out = await encode('image/png');
  if (!out || out.size > MAX_BYTES) out = await encode('image/jpeg', 0.92);
  if (!out || out.size > MAX_BYTES) throw new FriendlyError('That picture is too big. Try a screenshot of the QR.');
  return out;
}
