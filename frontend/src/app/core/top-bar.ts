import { Component, inject, input, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { QrDialog } from './qr-dialog';
import { SeatLinkDialog } from '../requests/seat-link-dialog';

/** White bar at the top of every page: app icon, page name, and the account circle (tap it for Log out). */
@Component({
  selector: 'app-top-bar',
  imports: [QrDialog, SeatLinkDialog],
  template: `
    <header class="bar">
      <img class="app-icon" src="icon.svg" alt="" width="34" height="34" />
      <h1>{{ title() }}</h1>
      @if (account()) {
        <button type="button" class="me" [attr.aria-expanded]="open()" aria-label="Account" (click)="open.set(!open())">
          {{ initials() }}
        </button>
      }
    </header>
    @if (open()) {
      <div class="shade" (click)="open.set(false)"></div>
      <div class="menu" role="menu">
        <div class="name">Logged in as <b>{{ auth.username() }}</b></div>
        <button type="button" role="menuitem" class="qr" (click)="open.set(false); qrOpen.set(true)">▦ My UPI QR</button>
        <button type="button" role="menuitem" class="qr" (click)="open.set(false); linkOpen.set(true)">🙋 Seat request link</button>
        <button type="button" role="menuitem" class="out" (click)="auth.logout()">Log out</button>
      </div>
    }
    @if (qrOpen()) {
      <app-qr-dialog (closed)="qrOpen.set(false)" />
    }
    @if (linkOpen()) {
      <app-seat-link (closed)="linkOpen.set(false)" />
    }
  `,
  styles: `
    .bar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: calc(env(safe-area-inset-top) + 10px) 16px 10px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
    }
    .app-icon {
      flex: none;
      border-radius: 22.5%;
    }
    h1 {
      flex: 1;
      min-width: 0;
      margin: 0;
      font-size: 20px;
      letter-spacing: -0.3px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .me {
      flex: none;
      width: 38px;
      height: 38px;
      border: 0;
      border-radius: 50%;
      background: var(--brand-soft);
      color: var(--brand-strong);
      font: inherit;
      font-size: 14px;
      font-weight: 800;
      cursor: pointer;
    }
    .shade {
      position: fixed;
      inset: 0;
      z-index: 45;
    }
    .menu {
      position: fixed;
      top: calc(env(safe-area-inset-top) + 58px);
      right: 12px;
      z-index: 46;
      min-width: 200px;
      padding: 12px;
      background: var(--surface);
      border-radius: 16px;
      box-shadow: 0 12px 32px rgb(15 23 42 / 20%);
    }
    .name {
      font-size: 14px;
      color: var(--muted);
      margin-bottom: 10px;
    }
    .name b {
      color: var(--text);
    }
    .qr {
      width: 100%;
      margin-bottom: 8px;
      padding: 10px;
      border: 1px solid var(--border);
      border-radius: 12px;
      background: #f5f7ff;
      color: var(--brand-strong);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }
    .out {
      width: 100%;
      padding: 10px;
      border: 1px solid #fecaca;
      border-radius: 12px;
      background: #fef2f2;
      color: var(--danger);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }
  `,
})
export class TopBar {
  protected readonly auth = inject(AuthService);
  readonly title = input.required<string>();
  /** Show the account circle (hidden in the single-user Claude build). */
  readonly account = input(true);
  protected readonly open = signal(false);
  protected readonly qrOpen = signal(false);
  protected readonly linkOpen = signal(false);

  protected initials(): string {
    const parts = (this.auth.username() ?? '').trim().split(/\s+/).filter(Boolean);
    const s = parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] ?? '?').slice(0, 2);
    return s.toUpperCase();
  }
}
