import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { ACT_AS, ActAsTripService } from '../../core/act-as';
import { Role } from '../../core/auth.service';
import { NavTabs } from '../../core/nav-tabs';
import { formatPhone } from '../../core/phone';
import { TopBar } from '../../core/top-bar';
import { TripService, errorMessage } from '../../core/trip.service';
import { DashboardPage } from '../../dashboard/dashboard';
import { RideHistory } from '../../history/ride-history';

interface AdminUser {
  id: number;
  username: string;
  mobile: string | null;
  role: Role;
}

/**
 * Admins only: pick a user, then use the same calendar as that user, without its time limits:
 * add, edit, move and delete any ride (past ones too), take off riders who have paid,
 * and mark people paid or back to not paid.
 */
@Component({
  selector: 'app-act-as',
  imports: [TopBar, NavTabs, DashboardPage, RideHistory],
  templateUrl: './act-as.html',
  styleUrls: ['../../dashboard/dashboard.css', './act-as.css'],
  providers: [
    { provide: ACT_AS, useFactory: () => ({ userId: signal<number | null>(null) }) },
    { provide: TripService, useClass: ActAsTripService },
  ],
})
export class ActAsPage implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly actAs = inject(ACT_AS);
  private readonly base = `${environment.apiUrl}/api/admin/users`;
  protected readonly formatPhone = formatPhone;

  protected readonly users = signal<AdminUser[]>([]);
  protected readonly userId = this.actAs.userId;
  protected readonly user = computed(() => this.users().find((u) => u.id === this.userId()) ?? null);
  /** The calendar is rebuilt for each user chosen. */
  protected readonly chosen = computed(() => (this.user() ? [this.user()!.id] : []));
  protected readonly error = signal('');
  /** Calendar or Ride history for the chosen user (kept in the address as ?view=history). */
  protected readonly view = signal<'CAL' | 'HIST'>('CAL');

  protected setView(v: 'CAL' | 'HIST'): void {
    this.view.set(v);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { view: v === 'HIST' ? 'history' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  ngOnInit(): void {
    this.http.get<AdminUser[]>(this.base).subscribe({
      next: (list) => {
        // Normal users first (A to Z), admins last.
        const sorted = [...list].sort(
          (a, b) => (a.role === 'ADMIN' ? 1 : 0) - (b.role === 'ADMIN' ? 1 : 0) || a.username.localeCompare(b.username),
        );
        this.users.set(sorted);
        // Keep the chosen user after a refresh: it's in the address (?user=12).
        const id = Number(this.route.snapshot.queryParamMap.get('user'));
        if (id && sorted.some((u) => u.id === id)) this.userId.set(id);
        if (this.route.snapshot.queryParamMap.get('view') === 'history') this.view.set('HIST');
      },
      error: (err) => this.error.set(errorMessage(err)),
    });
  }

  protected pick(value: string): void {
    this.userId.set(value ? Number(value) : null);
    this.router.navigate([], { queryParams: { user: value || null }, queryParamsHandling: 'merge', replaceUrl: true });
  }
}
