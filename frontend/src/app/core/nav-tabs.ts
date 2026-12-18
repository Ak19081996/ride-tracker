import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

/** Switches between the Calendar, Payments and People pages. */
@Component({
  selector: 'app-nav-tabs',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav class="nav-tabs" aria-label="Pages">
      <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }">📅 Calendar</a>
      <a routerLink="/payments" routerLinkActive="active">💰 Payments</a>
      <a routerLink="/people" routerLinkActive="active">👥 People</a>
    </nav>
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
      padding: 9px 2px;
      border-radius: 9px;
      text-align: center;
      font-weight: 600;
      font-size: 14px;
      white-space: nowrap;
      color: var(--muted);
      text-decoration: none;
    }
    a.active {
      background: var(--surface);
      color: var(--text);
      box-shadow: 0 1px 3px rgb(15 23 42 / 12%);
    }
  `,
})
export class NavTabs {}
