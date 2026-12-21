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
        <a routerLink="/history" routerLinkActive="active"><i>🕘</i>History</a>
      </nav>
    }
  `,
  styles: `
    /* iPhone-style tab bar, fixed at the bottom of the screen. */
    .nav-tabs {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 30;
      display: flex;
      justify-content: center;
      padding: 6px 4px calc(6px + env(safe-area-inset-bottom));
      background: rgb(255 255 255 / 96%);
      border-top: 1px solid var(--border);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
    }
    a {
      flex: 1;
      max-width: 160px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 1px;
      padding: 4px 2px;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--muted);
      text-decoration: none;
      white-space: nowrap;
    }
    i {
      font-style: normal;
      font-size: 22px;
      line-height: 1.15;
      filter: grayscale(0.6);
      opacity: 0.75;
    }
    a.active {
      color: var(--brand);
      font-weight: 800;
    }
    a.active i {
      filter: none;
      opacity: 1;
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
