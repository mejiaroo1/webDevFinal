import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatIconModule } from '@angular/material/icon';

type UserRow = {
  id: number;
  full_name: string;
  email: string;
  role: 'admin' | 'doctor' | 'patient';
  created_at: string;
};

type AppointmentRow = {
  id: number;
  scheduled_at: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed';
  patient_name: string;
  doctor_name: string;
  department: string | null;
};

@Component({
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatSnackBarModule,
    MatIconModule
  ],
  template: `
    <div class="dashboard-page">
      <div class="section-heading">
        <div>
          <h2 class="text-xl font-semibold">Admin Command Center</h2>
          <p class="section-subtitle">Monitor users, roles, and system appointments in one place.</p>
        </div>
        <button mat-stroked-button (click)="reload()" [disabled]="loading">Refresh</button>
      </div>

      <section class="stat-grid">
        <article class="stat-card hover-lift">
          <div class="stat-label">Total Users</div>
          <div class="stat-value">{{ users.length }}</div>
        </article>
        <article class="stat-card hover-lift">
          <div class="stat-label">Total Doctors</div>
          <div class="stat-value">{{ totalDoctors() }}</div>
        </article>
        <article class="stat-card hover-lift">
          <div class="stat-label">Total Patients</div>
          <div class="stat-value">{{ totalPatients() }}</div>
        </article>
        <article class="stat-card hover-lift">
          <div class="stat-label">Appointments Today</div>
          <div class="stat-value">{{ appointmentsToday() }}</div>
        </article>
      </section>

      <mat-card class="hover-lift">
        <mat-card-header>
          <mat-card-title>Create user</mat-card-title>
        </mat-card-header>
        <mat-card-content>
          <form class="grid gap-3" [formGroup]="createUserForm" (ngSubmit)="createUser()">
            <mat-form-field>
              <mat-label>Full name</mat-label>
              <input matInput formControlName="fullName" />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Email</mat-label>
              <input matInput formControlName="email" type="email" />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Password</mat-label>
              <input matInput formControlName="password" type="password" />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Role</mat-label>
              <mat-select formControlName="role">
                <mat-option value="admin">Admin</mat-option>
                <mat-option value="doctor">Doctor</mat-option>
                <mat-option value="patient">Patient</mat-option>
              </mat-select>
            </mat-form-field>
            <mat-form-field class="md:col-span-2" *ngIf="createUserForm.value.role === 'doctor'">
              <mat-label>Specialty (optional)</mat-label>
              <input matInput formControlName="specialty" />
            </mat-form-field>
            <div class="md:col-span-2">
              <button
                mat-raised-button
                color="primary"
                type="submit"
                [disabled]="createUserForm.invalid || creatingUser"
              >
                {{ creatingUser ? 'Creating…' : 'Create user' }}
              </button>
            </div>
          </form>
        </mat-card-content>
      </mat-card>

      <mat-card class="hover-lift">
        <mat-card-header>
          <mat-card-title>User Management</mat-card-title>
        </mat-card-header>
        <mat-card-content>
          <div class="grid gap-2" style="grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); margin-bottom: 0.75rem;">
            <mat-form-field>
              <mat-label>Role filter</mat-label>
              <mat-select [value]="roleFilter" (valueChange)="roleFilter = $event">
                <mat-option value="all">All</mat-option>
                <mat-option value="admin">Admin</mat-option>
                <mat-option value="doctor">Doctor</mat-option>
                <mat-option value="patient">Patient</mat-option>
              </mat-select>
            </mat-form-field>
            <mat-form-field>
              <mat-label>Search users</mat-label>
              <input matInput [value]="searchTerm" (input)="searchTerm = getInputValue($event)" />
            </mat-form-field>
          </div>
          <div class="opacity-70" *ngIf="loading">Loading…</div>
          <div class="empty-state" *ngIf="!loading && filteredUsers().length === 0">No users match current filters.</div>
          <div class="grid gap-2" *ngIf="filteredUsers().length > 0">
            <div class="border rounded p-3 flex flex-wrap gap-2 items-center justify-between hover-lift" *ngFor="let user of filteredUsers()">
              <div>
                <div class="font-medium">{{ user.full_name }}</div>
                <div class="text-sm opacity-80">{{ user.email }}</div>
              </div>
              <span class="status-chip" [class.status-confirmed]="true">{{ user.role }}</span>
            </div>
          </div>
        </mat-card-content>
      </mat-card>

      <mat-card class="hover-lift">
        <mat-card-header>
          <mat-card-title>Appointment Management</mat-card-title>
        </mat-card-header>
        <mat-card-content>
          <div class="opacity-70" *ngIf="loading">Loading…</div>
          <div class="empty-state" *ngIf="!loading && appointments.length === 0">No appointments found yet.</div>
          <div class="grid gap-2" *ngIf="appointments.length > 0">
            <div class="border rounded p-3 flex flex-col gap-1" *ngFor="let appointment of appointments">
              <div class="flex flex-wrap gap-2 items-center justify-between">
                <div class="font-medium">{{ formatDate(appointment.scheduled_at) }}</div>
                <span class="status-chip" [class]="statusClass(appointment.status)">
                  {{ appointment.status }}
                </span>
              </div>
              <div class="text-sm opacity-80">
                {{ appointment.patient_name }} with {{ appointment.doctor_name }} ({{ appointment.department || 'General' }})
              </div>
            </div>
          </div>
        </mat-card-content>
      </mat-card>
    </div>
  `
})
export class AdminComponent {
  private readonly http = inject(HttpClient);
  private readonly snackBar = inject(MatSnackBar);
  private readonly apiBase = '/api';

  loading = false;
  creatingUser = false;
  users: UserRow[] = [];
  appointments: AppointmentRow[] = [];
  roleFilter: 'all' | 'admin' | 'doctor' | 'patient' = 'all';
  searchTerm = '';

  createUserForm = new FormGroup({
    fullName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2)] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(8)] }),
    role: new FormControl<'admin' | 'doctor' | 'patient'>('patient', {
      nonNullable: true,
      validators: [Validators.required]
    }),
    specialty: new FormControl('', { nonNullable: true })
  });

  constructor() {
    void this.reload();
  }

  async reload() {
    this.loading = true;
    try {
      const [usersRes, appointmentsRes] = await Promise.all([
        firstValueFrom(this.http.get<{ users: UserRow[] }>(`${this.apiBase}/admin/users`)),
        firstValueFrom(this.http.get<{ appointments: AppointmentRow[] }>(`${this.apiBase}/admin/appointments?limit=25`))
      ]);
      this.users = usersRes.users ?? [];
      this.appointments = appointmentsRes.appointments ?? [];
    } catch (err) {
      this.snackBar.open(getErrorMessage(err), 'Dismiss', { duration: 7000 });
    } finally {
      this.loading = false;
    }
  }

  async createUser() {
    if (this.createUserForm.invalid) return;

    this.creatingUser = true;
    try {
      const role = this.createUserForm.value.role ?? 'patient';
      const specialty = (this.createUserForm.value.specialty ?? '').trim();

      await firstValueFrom(
        this.http.post(`${this.apiBase}/admin/users`, {
          fullName: this.createUserForm.value.fullName,
          email: this.createUserForm.value.email,
          password: this.createUserForm.value.password,
          role,
          specialty: role === 'doctor' && specialty ? specialty : undefined
        })
      );
      this.snackBar.open('User created.', 'Dismiss', { duration: 4000 });
      this.createUserForm.patchValue({ specialty: '', password: '' });
      await this.reload();
    } catch (err) {
      this.snackBar.open(getErrorMessage(err), 'Dismiss', { duration: 7000 });
    } finally {
      this.creatingUser = false;
    }
  }

  formatDate(iso: string): string {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
  }

  totalDoctors(): number {
    return this.users.filter((user) => user.role === 'doctor').length;
  }

  totalPatients(): number {
    return this.users.filter((user) => user.role === 'patient').length;
  }

  appointmentsToday(): number {
    const today = new Date();
    return this.appointments.filter((appointment) => {
      const value = new Date(appointment.scheduled_at);
      return (
        value.getFullYear() === today.getFullYear() &&
        value.getMonth() === today.getMonth() &&
        value.getDate() === today.getDate()
      );
    }).length;
  }

  filteredUsers(): UserRow[] {
    const search = this.searchTerm.trim().toLowerCase();
    return this.users.filter((user) => {
      const roleMatch = this.roleFilter === 'all' || user.role === this.roleFilter;
      const searchMatch =
        !search ||
        user.full_name.toLowerCase().includes(search) ||
        user.email.toLowerCase().includes(search);
      return roleMatch && searchMatch;
    });
  }

  statusClass(status: AppointmentRow['status']): string {
    return `status-${status}`;
  }

  getInputValue(event: Event): string {
    return (event.target as HTMLInputElement)?.value ?? '';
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

