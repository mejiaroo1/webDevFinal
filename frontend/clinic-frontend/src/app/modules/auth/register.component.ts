import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../core/auth/auth.service';
import type { Role } from '../../core/auth/auth.types';

@Component({
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatSnackBarModule
  ],
  template: `
    <div class="auth-layout">
      <section class="auth-brand">
        <div class="auth-brand-chip">ClinicCare</div>
        <h1>Patient access built for speed and trust.</h1>
        <p>Create your account to book visits, track appointments, and chat with our assistant.</p>
      </section>

      <section class="auth-form">
        <mat-card>
          <mat-card-header>
            <mat-card-title>Create patient account</mat-card-title>
          </mat-card-header>
          <mat-card-content>
            <form [formGroup]="form" class="auth-fields" (ngSubmit)="onSubmit()">
              <mat-form-field>
                <mat-label>Full name</mat-label>
                <input matInput formControlName="fullName" />
                <mat-error *ngIf="form.controls.fullName.hasError('required')">Full name is required.</mat-error>
                <mat-error *ngIf="form.controls.fullName.hasError('minlength')">Use at least 2 characters.</mat-error>
              </mat-form-field>

              <mat-form-field>
                <mat-label>Email</mat-label>
                <input matInput formControlName="email" type="email" />
                <mat-error *ngIf="form.controls.email.hasError('required')">Email is required.</mat-error>
                <mat-error *ngIf="form.controls.email.hasError('email')">Enter a valid email address.</mat-error>
              </mat-form-field>

              <mat-form-field>
                <mat-label>Password</mat-label>
                <input matInput formControlName="password" type="password" />
                <mat-hint>Minimum 8 characters</mat-hint>
                <mat-error *ngIf="form.controls.password.hasError('required')">Password is required.</mat-error>
                <mat-error *ngIf="form.controls.password.hasError('minlength')">
                  Password must be at least 8 characters.
                </mat-error>
              </mat-form-field>

              <button mat-raised-button color="primary" type="submit" [disabled]="form.invalid || loading">
                {{ loading ? 'Creating…' : 'Create account' }}
              </button>
            </form>

            <p class="auth-help">
              Already have an account? <a routerLink="/login">Login</a>
            </p>
          </mat-card-content>
        </mat-card>
      </section>
    </div>
  `,
  styles: `
    .auth-layout {
      min-height: 100vh;
      display: grid;
      grid-template-columns: 1fr;
      background: #f4f9ff;
    }

    .auth-brand {
      display: none;
    }

    .auth-form {
      display: grid;
      place-items: center;
      padding: 2rem 1rem;
    }

    mat-card {
      width: min(460px, 100%);
      border-radius: 1rem;
    }

    .auth-fields {
      display: grid;
      gap: 0.75rem;
    }

    .auth-help {
      margin-top: 1rem;
      font-size: 0.88rem;
      color: #475569;
    }

    .auth-help a {
      color: #0f766e;
      font-weight: 600;
    }

    @media (min-width: 960px) {
      .auth-layout {
        grid-template-columns: 1.1fr 1fr;
      }

      .auth-brand {
        display: grid;
        align-content: center;
        gap: 1rem;
        padding: 4rem;
        background: linear-gradient(150deg, #0ea5a8 0%, #0ea5e9 50%, #1d4ed8 100%);
        color: #fff;
      }

      .auth-brand-chip {
        width: fit-content;
        padding: 0.35rem 0.7rem;
        border-radius: 999px;
        font-size: 0.72rem;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        border: 1px solid rgba(255, 255, 255, 0.4);
      }

      .auth-brand h1 {
        margin: 0;
        font-size: clamp(2rem, 3vw, 2.8rem);
        line-height: 1.15;
      }

      .auth-brand p {
        margin: 0;
        max-width: 36ch;
        color: rgba(255, 255, 255, 0.92);
      }
    }
  `
})
export class RegisterComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);

  loading = false;

  form = new FormGroup({
    fullName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2)] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(8)] })
  });

  async onSubmit() {
    if (this.form.invalid) return;
    this.loading = true;
    try {
      await this.auth.register(
        this.form.value.fullName!,
        this.form.value.email!,
        this.form.value.password!
      );
      await this.router.navigateByUrl(roleToDashboardPath(this.auth.user()?.role));
    } catch (err) {
      const msg = getErrorMessage(err);
      this.snackBar.open(msg, 'Dismiss', { duration: 6000 });
    } finally {
      this.loading = false;
    }
  }
}

function getErrorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    const apiMsg =
      typeof err.error === 'object' && err.error && 'error' in err.error
        ? String((err.error as any).error)
        : undefined;

    if (apiMsg) return apiMsg;
    if (err.status === 0) return 'Cannot reach API. Is the backend running on port 4000?';
    return `Request failed (${err.status}).`;
  }
  if (err instanceof Error && err.message) return err.message;
  return 'Something went wrong.';
}

function roleToDashboardPath(role: Role | null | undefined): string {
  if (role === 'admin') return '/admin';
  if (role === 'doctor') return '/doctor';
  return '/patient';
}

