import { Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard } from './core/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./login/login').then((m) => m.LoginPage),
  },
  {
    path: 'register',
    canActivate: [guestGuard],
    loadComponent: () => import('./register/register').then((m) => m.RegisterPage),
  },
  {
    // A rider asking for a seat: no account, open to anyone with the link.
    path: 'ride/:token',
    loadComponent: () => import('./requests/ride-request-page').then((m) => m.RideRequestPage),
  },
  {
    path: 'admin',
    canActivate: [adminGuard],
    loadComponent: () => import('./admin/admin').then((m) => m.AdminPage),
  },
  {
    path: 'admin/act-as',
    canActivate: [adminGuard],
    loadComponent: () => import('./admin/act-as/act-as').then((m) => m.ActAsPage),
  },
  {
    path: 'people',
    canActivate: [authGuard],
    loadComponent: () => import('./people/people').then((m) => m.PeoplePage),
  },
  {
    path: 'tracker',
    canActivate: [authGuard],
    loadComponent: () => import('./tracker/tracker').then((m) => m.TrackerPage),
  },
  {
    path: 'history',
    canActivate: [authGuard],
    loadComponent: () => import('./history/history-page').then((m) => m.HistoryPage),
  },
  {
    path: 'payments',
    canActivate: [authGuard],
    loadComponent: () => import('./payments/payments').then((m) => m.PaymentsPage),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./dashboard/dashboard').then((m) => m.DashboardPage),
  },
  { path: '**', redirectTo: '' },
];
