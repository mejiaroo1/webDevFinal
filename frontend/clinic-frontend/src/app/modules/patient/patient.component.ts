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
import { ActivatedRoute, ParamMap, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectChange } from '@angular/material/select';

type Doctor = {
  id: number;
  full_name: string;
  email: string;
  department: string | null;
  specialty: string | null;
  bio: string | null;
};

type Appointment = {
  id: number;
  patient_id: number;
  doctor_id: number;
  scheduled_at: string;
  ends_at: string | null;
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed';
  notes: string | null;
  created_at: string;
};

type CalendarEventRow = {
  id: number;
  scheduled_at: string;
  ends_at: string | null;
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed';
};

type ChatMessage = {
  role: 'user' | 'assistant';
  text: string;
};

@Component({
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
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
      <section class="hero-card">
        <div>
          <h2 class="text-xl font-semibold mb-1">Welcome back to ClinicCare</h2>
          <p class="section-subtitle">
            Book new appointments, manage your history, and get guidance from our virtual care assistant.
          </p>
        </div>
      </section>

      <mat-card class="hover-lift">
        <mat-card-header>
          <mat-card-title>Browse Doctors</mat-card-title>
        </mat-card-header>
        <mat-card-content>
          <div class="empty-state" *ngIf="!loadingAll && doctors.length === 0">No doctors available right now.</div>
          <div class="doctor-grid" *ngIf="doctors.length > 0">
            <article class="doctor-card hover-lift" *ngFor="let doctor of doctors">
              <div class="doctor-name">{{ doctor.full_name }}</div>
              <div class="section-subtitle">{{ doctor.specialty || 'General Practice' }}</div>
              <div class="text-sm opacity-80">Department: {{ doctor.department || 'General' }}</div>
              <div class="text-sm opacity-80">Availability today: {{ availabilityLabel(doctor.id) }}</div>
              <button mat-stroked-button (click)="chooseDoctor(doctor.id)">Select doctor</button>
            </article>
          </div>
        </mat-card-content>
      </mat-card>

      <mat-card class="hover-lift">
        <mat-card-header>
          <mat-card-title>Book Appointment</mat-card-title>
        </mat-card-header>
        <mat-card-content>
          <form class="grid gap-3" [formGroup]="bookForm" (ngSubmit)="book()">
            <div class="booking-grid">
              <mat-form-field>
                <mat-label>Doctor</mat-label>
                <mat-select formControlName="doctorId" (selectionChange)="onDoctorSelectionChanged($event)">
                  <mat-option *ngFor="let d of doctors" [value]="d.id">
                    {{ d.full_name }} — {{ d.department || 'General' }}
                  </mat-option>
                </mat-select>
              </mat-form-field>

              <div class="slot-summary">
                <div class="slot-summary-label">Selected slot</div>
                <div class="slot-summary-value" *ngIf="bookForm.value.startsAt && bookForm.value.endsAt; else noSlot">
                  {{ formatDate(bookForm.value.startsAt || '') }} - {{ formatDate(bookForm.value.endsAt || '') }}
                </div>
                <ng-template #noSlot>
                  <div class="slot-summary-empty">No time selected yet. Choose an available slot first.</div>
                </ng-template>
              </div>
            </div>

            <mat-form-field>
              <mat-label>Notes (optional)</mat-label>
              <input matInput formControlName="notes" />
            </mat-form-field>

            <div class="flex items-center gap-2 flex-wrap">
              <button mat-raised-button color="primary" type="submit" [disabled]="bookForm.invalid || booking">
                {{ booking ? 'Booking…' : 'Book appointment' }}
              </button>
              <a
                mat-stroked-button
                *ngIf="bookForm.value.doctorId"
                [routerLink]="['/patient/doctors', bookForm.value.doctorId, 'calendar']"
              >
                Open calendar
              </a>
              <button mat-stroked-button type="button" (click)="reload()" [disabled]="loadingAll">Refresh</button>
            </div>
          </form>
        </mat-card-content>
      </mat-card>

      <mat-card class="hover-lift">
        <mat-card-header>
          <mat-card-title>Appointment History</mat-card-title>
        </mat-card-header>
        <mat-card-content>
          <div *ngIf="loadingAll" class="opacity-70">Loading appointments…</div>
          <div *ngIf="!loadingAll && appointments.length === 0" class="empty-state">No appointments yet.</div>

          <div class="grid gap-2" *ngIf="appointments.length > 0">
            <div class="border rounded p-3 flex flex-col gap-1 hover-lift" *ngFor="let a of appointments">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="font-medium">
                  {{ formatDate(a.scheduled_at) }} – {{ formatDate(a.ends_at || a.scheduled_at) }}
                </div>
                <span class="status-chip" [class]="statusClass(a.status)">
                  {{ a.status }}
                </span>
              </div>
              <div class="text-sm opacity-90">
                Doctor: {{ doctorName(a.doctor_id) }}
              </div>
              <div class="text-sm opacity-70" *ngIf="a.notes">Notes: {{ a.notes }}</div>
              <div class="mt-2">
                <button
                  mat-stroked-button
                  color="warn"
                  (click)="cancel(a.id)"
                  [disabled]="cancellingId === a.id || a.status === 'cancelled' || a.status === 'completed'"
                >
                  {{ cancellingId === a.id ? 'Cancelling…' : 'Cancel' }}
                </button>
              </div>
            </div>
          </div>
        </mat-card-content>
      </mat-card>

      <button mat-fab color="primary" class="chat-fab" (click)="chatOpen = !chatOpen">
        <mat-icon>{{ chatOpen ? 'close' : 'forum' }}</mat-icon>
      </button>

      <section class="chat-panel" *ngIf="chatOpen">
        <header>
          <h3>Clinic Assistant</h3>
          <p>Ask about symptoms, appointments, and scheduling in plain language.</p>
        </header>
        <div class="chat-messages">
          <div class="chat-empty" *ngIf="chatMessages.length === 0">
            Start a conversation. We only provide clinic guidance, not diagnosis.
          </div>
          <div class="chat-bubble" [class.user]="message.role === 'user'" *ngFor="let message of chatMessages">
            {{ renderChatText(message) }}
          </div>
        </div>
        <div class="chat-controls">
          <mat-form-field appearance="outline">
            <mat-label>Assistant mode</mat-label>
            <mat-select [(value)]="chatPersona">
              <mat-option value="dav">SESMag DAV (simple + low-risk)</mat-option>
              <mat-option value="standard">Standard</mat-option>
            </mat-select>
          </mat-form-field>
          <button mat-stroked-button type="button" (click)="clearChat()" [disabled]="chatMessages.length === 0">
            Clear chat
          </button>
        </div>
        <form class="chat-input-row" [formGroup]="chatForm" (ngSubmit)="sendChat()">
          <mat-form-field class="flex-1">
            <mat-label>Your message</mat-label>
            <input matInput formControlName="message" />
          </mat-form-field>
          <button mat-raised-button color="primary" type="submit" [disabled]="chatForm.invalid || chatting">
            {{ chatting ? 'Sending…' : 'Send' }}
          </button>
        </form>
      </section>
    </div>
  `,
  styles: `
    .hero-card {
      background: linear-gradient(135deg, #eff6ff 0%, #ecfeff 100%);
      border: 1px solid #dbeafe;
      border-radius: 1rem;
      padding: 1.2rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      flex-wrap: wrap;
    }

    .doctor-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 0.75rem;
    }

    .doctor-card {
      border: 1px solid #dbe7f2;
      border-radius: 1rem;
      padding: 0.9rem;
      display: grid;
      gap: 0.35rem;
      background: #fff;
    }

    .slot-summary {
      border: 1px dashed #cbd5e1;
      border-radius: 0.8rem;
      padding: 0.75rem;
      background: #f8fafc;
      display: grid;
      gap: 0.2rem;
      align-content: center;
      min-height: 88px;
    }

    .slot-summary-label {
      font-size: 0.75rem;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      font-weight: 600;
    }

    .slot-summary-value {
      font-size: 0.9rem;
      font-weight: 600;
      color: #0f172a;
    }

    .slot-summary-empty {
      font-size: 0.85rem;
      color: #64748b;
    }

    .doctor-name {
      font-weight: 700;
    }

    .booking-grid {
      display: grid;
      gap: 0.75rem;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    }

    .chat-fab {
      position: fixed;
      right: 1.5rem;
      bottom: 1.5rem;
      z-index: 30;
    }

    .chat-panel {
      position: fixed;
      right: 1.5rem;
      bottom: 5.8rem;
      width: min(380px, calc(100vw - 2rem));
      height: 460px;
      border-radius: 1rem;
      border: 1px solid #dbe7f2;
      background: #fff;
      box-shadow: 0 20px 48px rgba(15, 23, 42, 0.2);
      display: grid;
      grid-template-rows: auto 1fr auto;
      z-index: 30;
      overflow: hidden;
    }

    .chat-panel header {
      padding: 0.9rem 1rem;
      border-bottom: 1px solid #e2e8f0;
      background: #f8fbff;
    }

    .chat-panel h3 {
      margin: 0;
      font-size: 0.95rem;
    }

    .chat-panel p {
      margin: 0.2rem 0 0;
      font-size: 0.76rem;
      color: #64748b;
    }

    .chat-messages {
      padding: 0.85rem;
      overflow: auto;
      display: flex;
      flex-direction: column;
      gap: 0.55rem;
      background: #fcfdff;
    }

    .chat-bubble {
      max-width: 85%;
      align-self: flex-start;
      border-radius: 0.8rem;
      padding: 0.55rem 0.7rem;
      font-size: 0.85rem;
      background: #ecfeff;
      border: 1px solid #bae6fd;
      white-space: pre-wrap;
      word-break: break-word;
    }

    .chat-bubble.user {
      align-self: flex-end;
      background: #dbeafe;
      border-color: #bfdbfe;
    }

    .chat-empty {
      border: 1px dashed #cbd5e1;
      border-radius: 0.7rem;
      padding: 0.75rem;
      font-size: 0.8rem;
      color: #64748b;
    }

    .chat-controls {
      padding: 0.6rem 0.65rem 0;
      display: flex;
      gap: 0.5rem;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      border-top: 1px solid #e2e8f0;
      background: #ffffff;
    }

    .chat-controls mat-form-field {
      min-width: 220px;
      flex: 1;
    }

    .chat-input-row {
      padding: 0.65rem;
      display: flex;
      gap: 0.5rem;
      border-top: 1px solid #e2e8f0;
      align-items: center;
    }
  `
})
export class PatientComponent {
  private readonly http = inject(HttpClient);
  private readonly snackBar = inject(MatSnackBar);
  private readonly route = inject(ActivatedRoute);

  private readonly apiBase = '/api';

  loadingAll = false;
  booking = false;
  chatting = false;
  cancellingId: number | null = null;
  chatOpen = false;
  chatPersona: 'dav' | 'standard' = 'dav';
  private lastPrefillSignature = '';

  doctors: Doctor[] = [];
  appointments: Appointment[] = [];
  availabilityByDoctorId: Record<number, number> = {};
  chatMessages: ChatMessage[] = [];

  bookForm = new FormGroup({
    doctorId: new FormControl<number | null>(null, { validators: [Validators.required] }),
    startsAt: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    endsAt: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    notes: new FormControl('', { nonNullable: true })
  });

  chatForm = new FormGroup({
    message: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(1), Validators.maxLength(2000)]
    })
  });

  constructor() {
    this.route.queryParamMap.subscribe((params) => {
      this.applyPrefillFromQuery(params);
    });
    void this.reload();
  }

  async reload() {
    this.loadingAll = true;
    try {
      const [docs, appts] = await Promise.all([this.fetchDoctors(), this.fetchAppointments()]);
      this.doctors = docs;
      this.appointments = appts;
      await this.fetchAvailability(docs);

      if (!this.bookForm.value.doctorId && this.doctors.length > 0) {
        this.bookForm.patchValue({ doctorId: this.doctors[0].id });
      }

    } catch (err) {
      this.snackBar.open(getErrorMessage(err), 'Dismiss', { duration: 7000 });
    } finally {
      this.loadingAll = false;
    }
  }

  async fetchDoctors(): Promise<Doctor[]> {
    const res = await firstValueFrom(this.http.get<{ doctors: Doctor[] }>(`${this.apiBase}/patient/doctors`));
    return res.doctors ?? [];
  }

  async fetchAppointments(): Promise<Appointment[]> {
    const res = await firstValueFrom(
      this.http.get<{ appointments: Appointment[] }>(`${this.apiBase}/patient/appointments`)
    );
    return res.appointments ?? [];
  }

  async book() {
    if (this.bookForm.invalid) return;
    this.booking = true;
    try {
      const doctorId = Number(this.bookForm.value.doctorId);
      const startsAt = String(this.bookForm.value.startsAt ?? '').trim();
      const endsAt = String(this.bookForm.value.endsAt ?? '').trim();
      const notes = String(this.bookForm.value.notes ?? '').trim();

      await firstValueFrom(
        this.http.post(`${this.apiBase}/patient/appointments`, {
          doctorId,
          startsAt,
          endsAt,
          notes: notes.length ? notes : undefined
        })
      );

      this.snackBar.open('Appointment requested.', 'Dismiss', { duration: 4000 });
      await this.reload();
    } catch (err) {
      this.snackBar.open(getErrorMessage(err), 'Dismiss', { duration: 7000 });
    } finally {
      this.booking = false;
    }
  }

  async cancel(appointmentId: number) {
    this.cancellingId = appointmentId;
    try {
      await firstValueFrom(this.http.delete(`${this.apiBase}/patient/appointments/${appointmentId}`));
      this.snackBar.open('Appointment cancelled.', 'Dismiss', { duration: 4000 });
      await this.reload();
    } catch (err) {
      this.snackBar.open(getErrorMessage(err), 'Dismiss', { duration: 7000 });
    } finally {
      this.cancellingId = null;
    }
  }

  async sendChat() {
    if (this.chatForm.invalid) return;
    this.chatting = true;
    try {
      const message = this.chatForm.value.message!.trim();
      if (!message) return;
      this.chatMessages.push({ role: 'user', text: message });
      // Clear immediately after send so the input never keeps old text.
      this.chatForm.reset({ message: '' });
      const res = await firstValueFrom(
        this.http.post<{ reply: string }>(`${this.apiBase}/chat`, {
          message,
          persona: this.chatPersona
        })
      );
      this.chatMessages.push({ role: 'assistant', text: res.reply ?? '' });
    } catch (err) {
      this.snackBar.open(getErrorMessage(err), 'Dismiss', { duration: 7000 });
    } finally {
      this.chatting = false;
    }
  }

  doctorName(doctorId: number): string {
    const d = this.doctors.find((x) => x.id === doctorId);
    return d ? d.full_name : `#${doctorId}`;
  }

  formatDate(iso: string): string {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
  }

  statusClass(status: Appointment['status']): string {
    return `status-${status}`;
  }

  chooseDoctor(doctorId: number) {
    this.bookForm.patchValue({ doctorId, startsAt: '', endsAt: '' });
  }

  onDoctorSelectionChanged(event: MatSelectChange) {
    const doctorId = Number(event.value);
    if (!Number.isFinite(doctorId) || doctorId <= 0) return;
    this.bookForm.patchValue({ doctorId, startsAt: '', endsAt: '' });
  }

  availabilityLabel(doctorId: number): string {
    if (this.availabilityByDoctorId[doctorId] === undefined) return 'Loading...';
    return `${this.availabilityByDoctorId[doctorId]} open slots`;
  }

  clearChat() {
    this.chatMessages = [];
  }

  renderChatText(message: ChatMessage): string {
    if (message.role === 'user') {
      return message.text;
    }

    // Keep chat readable even when model returns markdown styling.
    return message.text
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/__(.*?)__/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .trim();
  }

  private applyPrefillFromQuery(params: ParamMap) {
    const doctorIdParam = params.get('doctorId');
    const startsAt = params.get('startsAt');
    const endsAt = params.get('endsAt');
    const signature = `${doctorIdParam ?? ''}|${startsAt ?? ''}|${endsAt ?? ''}`;
    if (signature === this.lastPrefillSignature) return;

    const patch: {
      doctorId?: number;
      startsAt?: string;
      endsAt?: string;
    } = {};

    const doctorId = doctorIdParam ? Number(doctorIdParam) : NaN;
    if (Number.isFinite(doctorId) && doctorId > 0) {
      patch.doctorId = doctorId;
    }

    if (startsAt) patch.startsAt = startsAt;
    if (endsAt) patch.endsAt = endsAt;

    if (Object.keys(patch).length > 0) {
      this.bookForm.patchValue(patch);
      this.lastPrefillSignature = signature;
    }
  }

  private async fetchAvailability(doctors: Doctor[]) {
    const todayStart = new Date();
    todayStart.setHours(7, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(19, 0, 0, 0);
    const totalSlots = 12;

    const entries = await Promise.all(
      doctors.map(async (doctor) => {
        try {
          const res = await firstValueFrom(
            this.http.get<{ events: CalendarEventRow[] }>(`${this.apiBase}/patient/doctors/${doctor.id}/calendar`)
          );
          const busySlots = (res.events ?? []).filter((event) => {
            const start = new Date(event.scheduled_at);
            return start >= todayStart && start < todayEnd;
          }).length;
          return [doctor.id, Math.max(totalSlots - busySlots, 0)] as const;
        } catch {
          return [doctor.id, 0] as const;
        }
      })
    );

    this.availabilityByDoctorId = Object.fromEntries(entries);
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

