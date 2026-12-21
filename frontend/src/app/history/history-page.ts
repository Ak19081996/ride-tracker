import { Component } from '@angular/core';
import { NavTabs } from '../core/nav-tabs';
import { TopBar } from '../core/top-bar';
import { RideHistory } from './ride-history';

/** The History tab: your own rides between two dates. */
@Component({
  selector: 'app-history-page',
  imports: [TopBar, NavTabs, RideHistory],
  template: `
    <app-top-bar title="Ride history" />
    <app-nav-tabs />
    <main class="page"><app-ride-history /></main>
  `,
  styles: `
    .page {
      max-width: 720px;
      margin: 0 auto;
      padding: 14px 14px 24px;
    }
  `,
})
export class HistoryPage {}
