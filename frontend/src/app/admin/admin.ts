import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import { AuthService, Role } from '../core/auth.service';
import { NavTabs } from '../core/nav-tabs';
import { formatPhone } from '../core/phone';
import { errorMessage } from '../core/trip.service';

interface AdminUser {
  id: number;
  username: string;
  mobile: string | null;
  role: Role;
  createdAt: string;
  trips: number;
  people: number;
}

/** Admins only: every account, add users, set passwords, change roles, delete accounts. */
@Component({
  selector: 'app-admin',
  imports: [NavTabs],
  templateUrl: './admin.html',
  styleUrls: ['../dashboard/dashboard.css', '../people/people.css', './admin.css'],
})
export class AdminPage implements OnInit {
  private readonly http = inject(HttpClient);
  protected readonly auth = inject(AuthService);
  protected readonly formatPhone = formatPhone;
  private readonly base = `${environment.apiUrl}/api/admin/users`;

  protected readonly users = signal<AdminUser[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly search = signal('');

  // Add user
  protected readonly showAdd = signal(false);
  protected readonly newUsername = signal('');
  protected readonly newMobile = signal('');
  protected readonly newPassword = signal('');
  protected readonly newRole = signal<Role>('USER');
  protected readonly addError = signal('');

  // Set password / delete, one account at a time
  protected readonly pwFor = signal<number | null>(null);
  protected readonly pw = signal('');
  protected readonly pw2 = signal('');
  protected readonly pwError = signal('');
  protected readonly deleteFor = signal<number | null>(null);
  protected readonly busy = signal(false);

  protected readonly shown = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.users().filter(
      (u) => !q || u.username.toLowerCase().includes(q) || (u.mobile ?? '').includes(q.replace(/\D/g, '') || '\u0000'),
    );
  });

  protected readonly counts = computed(() => ({
    total: this.users().length,
    admins: this.users().filter((u) => u.role === 'ADMIN').length,
  }));

  ngOnInit(): void {
    this.http.get<AdminUser[]>(this.base).subscribe({
      next: (list) => {
        this.users.set(list);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(errorMessage(err));
        this.loading.set(false);
      },
    });
  }

  protected isMe(u: AdminUser): boolean {
    return u.username.toLowerCase() === this.auth.username().toLowerCase();
  }

  protected joined(u: AdminUser): string {
    return new Date(u.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  protected addUser(): void {
    const username = this.newUsername().trim();
    if (!username) return this.addError.set('Enter a username.');
    if (!this.newPassword()) return this.addError.set('Enter a password.');
    this.busy.set(true);
    this.addError.set('');
    const body = { username, mobile: this.newMobile().trim() || null, password: this.newPassword(), role: this.newRole() };
    this.http.post<AdminUser>(this.base, body).subscribe({
      next: (u) => {
        this.users.update((list) => sortUsers([...list, u]));
        this.newUsername.set('');
        this.newMobile.set('');
        this.newPassword.set('');
        this.newRole.set('USER');
        this.showAdd.set(false);
        this.notice.set(`Added ${u.username}. Tell them their username and password.`);
        this.busy.set(false);
      },
      error: (err) => {
        this.addError.set(errorMessage(err));
        this.busy.set(false);
      },
    });
  }

  protected openPassword(u: AdminUser): void {
    this.pwFor.set(u.id);
    this.deleteFor.set(null);
    this.pw.set('');
    this.pw2.set('');
    this.pwError.set('');
  }

  protected savePassword(u: AdminUser): void {
    if (!this.pw()) return this.pwError.set('Enter a new password.');
    if (this.pw() !== this.pw2()) return this.pwError.set("Passwords don't match.");
    this.busy.set(true);
    this.http.put<AdminUser>(`${this.base}/${u.id}/password`, { password: this.pw(), confirmPassword: this.pw2() }).subscribe({
      next: () => {
        this.pwFor.set(null);
        this.notice.set(`New password set for ${u.username}.`);
        this.busy.set(false);
      },
      error: (err) => {
        this.pwError.set(errorMessage(err));
        this.busy.set(false);
      },
    });
  }

  protected toggleRole(u: AdminUser): void {
    const role: Role = u.role === 'ADMIN' ? 'USER' : 'ADMIN';
    this.busy.set(true);
    this.error.set('');
    this.http.put<AdminUser>(`${this.base}/${u.id}/role`, { role }).subscribe({
      next: (saved) => {
        this.users.update((list) => sortUsers(list.map((x) => (x.id === saved.id ? saved : x))));
        this.notice.set(`${saved.username} is now ${saved.role === 'ADMIN' ? 'an admin' : 'a normal user'}.`);
        this.busy.set(false);
      },
      error: (err) => {
        this.error.set(errorMessage(err));
        this.busy.set(false);
      },
    });
  }

  protected remove(u: AdminUser): void {
    if (this.deleteFor() !== u.id) {
      this.deleteFor.set(u.id);
      this.pwFor.set(null);
      return;
    }
    this.busy.set(true);
    this.http.delete<void>(`${this.base}/${u.id}`).subscribe({
      next: () => {
        this.users.update((list) => list.filter((x) => x.id !== u.id));
        this.deleteFor.set(null);
        this.notice.set(`Deleted ${u.username}.`);
        this.busy.set(false);
      },
      error: (err) => {
        this.error.set(errorMessage(err));
        this.busy.set(false);
      },
    });
  }
}

function sortUsers(list: AdminUser[]): AdminUser[] {
  return [...list].sort(
    (a, b) => (a.role === 'ADMIN' ? 0 : 1) - (b.role === 'ADMIN' ? 0 : 1) || a.username.toLowerCase().localeCompare(b.username.toLowerCase()),
  );
}
