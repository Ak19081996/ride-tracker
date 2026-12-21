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
  imports: [TopBar, NavTabs, DashboardPage],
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
      },
      error: (err) => this.error.set(errorMessage(err)),
    });
  }

  protected pick(value: string): void {
    this.userId.set(value ? Number(value) : null);
    this.router.navigate([], { queryParams: { user: value || null }, replaceUrl: true });
  }
}
