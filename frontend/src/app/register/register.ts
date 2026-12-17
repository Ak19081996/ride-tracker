import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { normalizePhone } from '../core/phone';
import { errorMessage } from '../core/trip.service';

@Component({
  selector: 'app-register',
  imports: [RouterLink],
  templateUrl: './register.html',
  styleUrl: '../login/login.css',
})
export class RegisterPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly mobile = signal('');
  protected readonly username = signal('');
  protected readonly password = signal('');
  protected readonly confirmPassword = signal('');
  protected readonly loading = signal(false);
  protected readonly error = signal('');

  protected submit(event: Event): void {
    event.preventDefault();
    const problem = this.check();
    if (problem) {
      this.error.set(problem);
      return;
    }
    this.loading.set(true);
    this.error.set('');
    this.auth
      .register({
        mobile: this.mobile().trim(),
        username: this.username().trim(),
        password: this.password(),
        confirmPassword: this.confirmPassword(),
      })
      .subscribe({
        next: () => this.router.navigateByUrl('/'),
        error: (err) => {
          this.loading.set(false);
          this.error.set(errorMessage(err));
        },
      });
  }

  /** Same checks as the server, so mistakes show at once. No minimum lengths. */
  private check(): string {
    if (!this.mobile().trim()) return 'Enter your mobile number';
    if (!normalizePhone(this.mobile())) return "That mobile number doesn't look right";
    if (!this.username().trim()) return 'Choose a username';
    if (!this.password()) return 'Choose a password';
    if (this.password() !== this.confirmPassword()) return "Passwords don't match";
    return '';
  }
}
