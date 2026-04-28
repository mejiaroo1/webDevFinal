import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatIconModule } from '@angular/material/icon';

type AppointmentRow = {
  id: number;
  patient_id: number;
  doctor_id: number;
  scheduled_at: string;
  ends_at: string | null;
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed';
  notes: string | null;
};

type PatientInfo = {
  patient_id: number;
  full_name: string;
  email: string;
  phone: string | null;
  address: string | null;
};

@Component({
  standalone: true,
  imports: [
    CommonModule,
    MatCardModule,
    MatSelectModule,
    MatFormFieldModule,
    MatButtonModule,
    MatSnackBarModule,
    MatIconModule
  ],
  template: `
    <div class="dashboard-page">
      <div class="section-heading">
        <div>
          <h2 class="text-xl font-semibold mb-1">Doctor Workspace</h2>
          <p class="section-subtitle">Today’s schedule, upcoming visits, and quick patient context.</p>
        </div>
        <button mat-stroked-button type="button" (click)="reload()" [disabled]="loading">
          {{ loading ? 'Loading…' : 'Refresh' }}
        </button>
      </div>

      <section class="stat-grid">
        <article class="stat-card">
          <div class="stat-label">Today’s Appointments</div>
          <div class="stat-value">{{ todaysAppointments().length }}</div>
        </article>
        <article class="stat-card">
          <div class="stat-label">Upcoming Appointments</div>
          <div class="stat-value">{{ upcomingAppointments().length }}</div>
        </article>
      </section>

      <mat-card class="hover-lift">
        <mat-card-header>
          <mat-card-title>Upcoming Appointments</mat-card-title>
        </mat-card-header>
        <mat-card-content>
          <div class="opacity-70" *ngIf="loading">Loading…</div>
          <div class="empty-state" *ngIf="!loading && appointments.length === 0">No appointments assigned yet.</div>

          <div class="grid gap-2" *ngIf="upcomingAppointments().length > 0">
            <div class="border rounded p-3 flex flex-col gap-2 hover-lift" *ngFor="let appointment of upcomingAppointments()">
              <div class="flex items-center justify-between flex-wrap gap-2">
                <div class="font-medium">{{ formatDate(appointment.scheduled_at) }}</div>
                <span class="status-chip" [class]="statusClass(appointment.status)">
                  {{ appointment.status }}
                </span>
              </div>

              <div class="border rounded p-3 bg-white/70" *ngIf="patientForAppointment(appointment) as patient">
                <div class="font-medium">{{ patient.full_name }}</div>
                <div class="text-sm opacity-80">{{ patient.email }}</div>
                <div class="text-sm opacity-80" *ngIf="patient.phone">Phone: {{ patient.phone }}</div>
                <div class="text-sm opacity-80" *ngIf="patient.address">Address: {{ patient.address }}</div>
              </div>
              <div class="text-sm opacity-70" *ngIf="!patientForAppointment(appointment)">
                Patient details unavailable.
              </div>

              <div class="text-sm opacity-80" *ngIf="appointment.notes">Notes: {{ appointment.notes }}</div>

              <div class="flex items-center gap-2 flex-wrap">
                <mat-form-field class="w-48">
                  <mat-label>Status</mat-label>
                  <mat-select
                    [value]="appointment.status"
                    (valueChange)="updateStatus(appointment.id, $event)"
                    [disabled]="updatingId === appointment.id"
                  >
                    <mat-option value="pending">Pending</mat-option>
                    <mat-option value="confirmed">Confirmed</mat-option>
                    <mat-option value="cancelled">Cancelled</mat-option>
                    <mat-option value="completed">Completed</mat-option>
                  </mat-select>
                </mat-form-field>
                <span class="text-sm opacity-70" *ngIf="updatingId === appointment.id">Saving…</span>
              </div>
            </div>
          </div>
        </mat-card-content>
      </mat-card>
    </div>
  `
})
export class DoctorComponent {
  private readonly http = inject(HttpClient);
  private readonly snackBar = inject(MatSnackBar);
  private readonly apiBase = '/api';

  loading = false;
  updatingId: number | null = null;
  appointments: AppointmentRow[] = [];
  patientInfoById: Record<number, PatientInfo> = {};

  constructor() {
    void this.reload();
  }

  async reload() {
    this.loading = true;
    try {
      const res = await firstValueFrom(
        this.http.get<{ appointments: AppointmentRow[] }>(`${this.apiBase}/doctor/appointments`)
      );
      this.appointments = res.appointments ?? [];
      await this.fetchPatientCards();
    } catch (err) {
      this.snackBar.open(getErrorMessage(err), 'Dismiss', { duration: 7000 });
    } finally {
      this.loading = false;
    }
  }

  async updateStatus(appointmentId: number, status: AppointmentRow['status']) {
    const current = this.appointments.find((appointment) => appointment.id === appointmentId);
    if (!current || current.status === status) return;

    this.updatingId = appointmentId;
    try {
      const res = await firstValueFrom(
        this.http.put<{ appointment: AppointmentRow }>(`${this.apiBase}/doctor/appointments/${appointmentId}`, {
          status
        })
      );
      const updated = res.appointment;
      this.appointments = this.appointments.map((appointment) =>
        appointment.id === appointmentId ? updated : appointment
      );
      this.snackBar.open('Appointment updated.', 'Dismiss', { duration: 4000 });
    } catch (err) {
      this.snackBar.open(getErrorMessage(err), 'Dismiss', { duration: 7000 });
      await this.reload();
    } finally {
      this.updatingId = null;
    }
  }

  formatDate(iso: string): string {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
  }

  todaysAppointments(): AppointmentRow[] {
    const today = new Date();
    return this.appointments.filter((appointment) => {
      const value = new Date(appointment.scheduled_at);
      return (
        value.getFullYear() === today.getFullYear() &&
        value.getMonth() === today.getMonth() &&
        value.getDate() === today.getDate()
      );
    });
  }

  upcomingAppointments(): AppointmentRow[] {
    const now = Date.now();
    return this.appointments
      .filter((appointment) => new Date(appointment.scheduled_at).getTime() >= now)
      .sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime())
      .slice(0, 12);
  }

  statusClass(status: AppointmentRow['status']): string {
    return `status-${status}`;
  }

  patientForAppointment(appointment: AppointmentRow): PatientInfo | null {
    return this.patientInfoById[appointment.patient_id] ?? null;
  }

  private async fetchPatientCards() {
    const uniqueIds = [...new Set(this.appointments.map((appointment) => appointment.patient_id))];
    const entries = await Promise.all(
      uniqueIds.map(async (patientId) => {
        try {
          const result = await firstValueFrom(
            this.http.get<{ patient: PatientInfo }>(`${this.apiBase}/doctor/patients/${patientId}`)
          );
          return [patientId, result.patient] as const;
        } catch {
          return [patientId, null] as const;
        }
      })
    );

    const nextMap: Record<number, PatientInfo> = {};
    for (const [patientId, patient] of entries) {
      if (patient) {
        nextMap[patientId] = patient;
      }
    }
    this.patientInfoById = nextMap;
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

