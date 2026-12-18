import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, map, of, tap } from 'rxjs';
import { environment } from '../../environments/environment';

export type Role = 'ADMIN' | 'USER';

interface LoginResponse {
  token: string;
  username: string;
  expiresAt: string;
  /** Missing in sessions saved before roles existed; filled in by refreshRole(). */
  role?: Role;
  /** The logged-in user's own mobile, from /api/auth/me. */
  mobile?: string | null;
}

const STORAGE_KEY = 'ride-tracker.session';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = signal<LoginResponse | null>(this.restore());

  readonly username = computed(() => this.session()?.username ?? '');
  readonly isAdmin = computed(() => this.session()?.role === 'ADMIN');
  readonly mobile = computed(() => this.session()?.mobile ?? null);
  private roleChecked = false;
  readonly isLoggedIn = computed(() => {
    const s = this.session();
    return !!s && new Date(s.expiresAt).getTime() > Date.now();
  });

  token(): string | null {
    return this.isLoggedIn() ? this.session()!.token : null;
  }

  login(username: string, password: string): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${environment.apiUrl}/api/auth/login`, { username, password })
      .pipe(
        tap((res) => this.start(res)),
      );
  }

  private start(res: LoginResponse): void {
    if (res.role) this.roleChecked = true;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(res));
    this.session.set(res);
  }

  register(form: { mobile: string; username: string; password: string; confirmPassword: string }): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${environment.apiUrl}/api/auth/register`, form)
      .pipe(tap((res) => this.start(res)));
  }

  /**
   * Asks the server who is logged in and with which role (an admin may have changed it).
   * Returns whether this account is an admin. Checked once per page load unless forced.
   */
  refreshRole(force = false): Observable<boolean> {
    const s = this.session();
    if (!s || !this.isLoggedIn()) return of(false);
    if (this.roleChecked && !force) return of(this.isAdmin());
    return this.http.get<{ username: string; mobile: string | null; role: Role }>(`${environment.apiUrl}/api/auth/me`).pipe(
      tap((me) => {
        this.roleChecked = true;
        const current = this.session();
        if (current) this.start({ ...current, username: me.username, role: me.role, mobile: me.mobile });
      }),
      map((me) => me.role === 'ADMIN'),
      catchError(() => of(false)),
    );
  }

  logout(): void {
    this.roleChecked = false;
    localStorage.removeItem(STORAGE_KEY);
    this.session.set(null);
    this.router.navigateByUrl('/login');
  }

  private restore(): LoginResponse | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as LoginResponse) : null;
    } catch {
      return null;
    }
  }
}
