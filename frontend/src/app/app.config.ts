import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withDisabledInitialNavigation } from '@angular/router';
import { environment } from '../environments/environment';
import { authInterceptor } from './core/auth.interceptor';
import { ClaudeDbTripService } from './core/claude-db-trip.service';
import { HttpTripService } from './core/http-trip.service';
import { TripService } from './core/trip.service';
import { routes } from './app.routes';

const onClaude = environment.mode === 'claude';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // On claude.ai the page shows the dashboard directly and never navigates.
    onClaude ? provideRouter([], withDisabledInitialNavigation()) : provideRouter(routes),
    provideHttpClient(withInterceptors([authInterceptor])),
    { provide: TripService, useClass: onClaude ? ClaudeDbTripService : HttpTripService },
  ],
};
