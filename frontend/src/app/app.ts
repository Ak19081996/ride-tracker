import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { environment } from '../environments/environment';
import { DashboardPage } from './dashboard/dashboard';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, DashboardPage],
  template: `
    @if (onClaude) {
      <app-dashboard />
    } @else {
      <router-outlet />
    }
  `,
})
export class App {
  protected readonly onClaude = environment.mode === 'claude';
}
