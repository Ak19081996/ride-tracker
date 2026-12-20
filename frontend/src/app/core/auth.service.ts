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
const LAST_ACTIVE_KEY = 'ride-tracker.last-active';
/** Log out after this long with no taps, typing or scrolling (also while the app is closed). */
export const IDLE_LIMIT_MS = 30 * 60 * 1000;
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll'] as const;

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = signal<LoginResponse | null>(this.restore());
  /** Set when the app logged you out for being idle, so the login page can say why. */
  readonly loggedOutIdle = signal(false);
  private lastSaved = 0;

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

  constructor() {
    if (typeof window === 'undefined') return;
    if (this.session() && this.idleTooLong()) {
      this.clear();
      this.loggedOutIdle.set(true);
    }
    const onActivity = () => this.markActive();
    for (const e of ACTIVITY_EVENTS) window.addEventListener(e, onActivity, { passive: true, capture: true });
    // Coming back to the app (iPhone home screen, another tab): check before anything else.
    const onReturn = () => {
      if (document.visibilityState === 'visible') this.checkIdle();
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('pageshow', onReturn);
    window.addEventListener('focus', onReturn);
    setInterval(() => this.checkIdle(), 30 * 1000);
  }

  /** Logs out and shows the login page once there has been no activity for 30 minutes. */
  checkIdle(): void {
    if (this.session() && this.idleTooLong()) {
      this.loggedOutIdle.set(true);
      this.logout();
    }
  }

  private idleTooLong(): boolean {
    const last = Number(localStorage.getItem(LAST_ACTIVE_KEY));
    // Sessions saved before this check existed have no time: count them as active now.
    if (!last) {
      this.markActive(true);
      return false;
    }
    return Date.now() - last > IDLE_LIMIT_MS;
  }

  /** Remembers the last activity (written at most every 15 s; other tabs share it). */
  private markActive(force = false): void {
    if (!this.session()) return;
    const now = Date.now();
    if (!force && now - this.lastSaved < 15_000) return;
    // A tap after a long sleep must not count: check first.
    if (!force && this.idleTooLong()) {
      this.checkIdle();
      return;
    }
    this.lastSaved = now;
    localStorage.setItem(LAST_ACTIVE_KEY, String(now));
  }

  private start(res: LoginResponse): void {
    if (res.role) this.roleChecked = true;
    this.loggedOutIdle.set(false);
    this.lastSaved = Date.now();
    localStorage.setItem(LAST_ACTIVE_KEY, String(this.lastSaved));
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
    this.clear();
    this.router.navigateByUrl('/login');
  }

  private clear(): void {
    this.roleChecked = false;
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(LAST_ACTIVE_KEY);
    this.session.set(null);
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
