import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from './auth.service';

/** Switches between the pages. Admins get their own two: Users and Act as user. */
@Component({
  selector: 'app-nav-tabs',
  imports: [RouterLink, RouterLinkActive],
  template: `
    @if (auth.isAdmin()) {
      <nav class="nav-tabs" aria-label="Pages">
        <a routerLink="/admin" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }"><i>🛡️</i>Users</a>
        <a routerLink="/admin/act-as" routerLinkActive="active"><i>👤</i>Act as user</a>
      </nav>
    } @else {
      <nav class="nav-tabs" aria-label="Pages">
        <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }"><i>📅</i>Calendar</a>
        <a routerLink="/payments" routerLinkActive="active"><i>💰</i>Payments</a>
        <a routerLink="/people" routerLinkActive="active"><i>👥</i>People</a>
        <a routerLink="/tracker" routerLinkActive="active"><i>💵</i>Tracker</a>
      </nav>
    }
  `,
  styles: `
    .nav-tabs {
      display: flex;
      gap: 4px;
      max-width: 1000px;
      margin: 12px auto 0;
      padding: 4px;
      background: var(--border);
      border-radius: 12px;
      width: calc(100% - 24px);
    }
    a {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      padding: 9px 2px;
      border-radius: 9px;
      font-weight: 600;
      font-size: 14px;
      color: var(--muted);
      text-decoration: none;
      white-space: nowrap;
    }
    i {
      font-style: normal;
    }
    a.active {
      background: var(--surface);
      color: var(--text);
      box-shadow: 0 1px 3px rgb(15 23 42 / 12%);
    }
    /* On a phone: icon above the label */
    @media (max-width: 480px) {
      a {
        flex-direction: column;
        gap: 1px;
        padding: 6px 2px;
        font-size: 12px;
      }
      i {
        font-size: 17px;
      }
    }
  `,
})
export class NavTabs {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  constructor() {
    // Picks up a role change (or a session saved before roles existed): admins belong on their own pages.
    this.auth.refreshRole().subscribe((admin) => {
      if (admin && !this.router.url.startsWith('/admin')) this.router.navigateByUrl('/admin');
    });
  }
}
