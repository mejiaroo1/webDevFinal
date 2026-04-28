import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatIconModule } from '@angular/material/icon';

type CalendarEventRow = {
  id: number;
  scheduled_at: string;
  ends_at: string | null;
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed';
};

type Slot = {
  start: Date;
  end: Date;
};

@Component({
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    ReactiveFormsModule,
    MatCardModule,
    MatButtonModule,
    MatSnackBarModule,
    MatFormFieldModule,
    MatInputModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatIconModule
  ],
  template: `
    <div class="dashboard-page">
      <div class="section-heading">
        <div>
          <h2 class="text-xl font-semibold mb-1">Pick appointment day</h2>
          <p class="section-subtitle">
            Choose a day first, then select from generated available 1-hour slots.
          </p>
        </div>
        <a mat-stroked-button routerLink="/patient">Back</a>
      </div>

      <mat-card class="hover-lift">
        <mat-card-header>
          <mat-card-title>Select date</mat-card-title>
        </mat-card-header>
        <mat-card-content (click)="picker.open()">
          <mat-form-field>
            <mat-label>Appointment date</mat-label>
            <input matInput [matDatepicker]="picker" [formControl]="dateControl" readonly />
            <mat-datepicker-toggle matIconSuffix [for]="picker"></mat-datepicker-toggle>
            <mat-datepicker #picker></mat-datepicker>
          </mat-form-field>
        </mat-card-content>
      </mat-card>

      <mat-card class="hover-lift">
        <mat-card-header>
          <mat-card-title>Already booked on this day</mat-card-title>
        </mat-card-header>
        <mat-card-content>
          <p class="section-subtitle" *ngIf="selectedDateObj">
            {{ selectedDate.toLocaleDateString() }}
          </p>
          <div class="slot-grid" *ngIf="bookedForSelectedDay.length > 0">
            <span class="booked-pill" *ngFor="let slot of bookedForSelectedDay">
              {{ formatTime(slot.start) }} - {{ formatTime(slot.end) }}
            </span>
          </div>
          <div class="empty-state" *ngIf="bookedForSelectedDay.length === 0">
            No booked appointments for this day.
          </div>
        </mat-card-content>
      </mat-card>

      <mat-card class="hover-lift" *ngIf="draft">
        <mat-card-header>
          <mat-card-title>Draft appointment</mat-card-title>
        </mat-card-header>
        <mat-card-content class="grid gap-2">
          <div><b>Start:</b> {{ draft.start.toLocaleString() }}</div>
          <div><b>End:</b> {{ draft.end.toLocaleString() }}</div>
          <div class="flex gap-2">
            <button mat-raised-button color="primary" (click)="applySelection()">
              Use this time
            </button>
            <button mat-stroked-button color="warn" (click)="clearDraft()">
              Clear
            </button>
          </div>
        </mat-card-content>
      </mat-card>

      <mat-card class="hover-lift">
        <mat-card-header>
          <mat-card-title>Available time slots</mat-card-title>
        </mat-card-header>
        <mat-card-content>
          <p class="section-subtitle" *ngIf="selectedDateObj">
            {{ selectedDate.toLocaleDateString() }} — select a slot to use in the booking form.
          </p>
          <p class="section-subtitle" *ngIf="!selectedDateObj">Pick a day to view open slots.</p>

          <div class="slot-grid" *ngIf="availableSlots.length > 0">
            <button mat-stroked-button type="button" *ngFor="let slot of availableSlots" (click)="pickSlot(slot)">
              {{ formatTime(slot.start) }} - {{ formatTime(slot.end) }}
            </button>
          </div>

          <div class="empty-state" *ngIf="selectedDateObj && availableSlots.length === 0">
            No available slots for this day.
          </div>
        </mat-card-content>
      </mat-card>
    </div>
  `,
  styles: `
    .slot-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-top: 0.75rem;
    }

    .booked-pill {
      display: inline-flex;
      border-radius: 999px;
      padding: 0.25rem 0.65rem;
      background: #fee2e2;
      color: #991b1b;
      font-size: 0.8rem;
      font-weight: 600;
      border: 1px solid #fecaca;
    }
  `
})
export class DoctorCalendarComponent {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);

  private readonly apiBase = '/api';
  readonly doctorId = Number(this.route.snapshot.paramMap.get('id'));

  readonly dateControl = new FormControl<Date | null>(null, { validators: [Validators.required] });
  draft: { start: Date; end: Date; tempEventId: string } | null = null;
  private bookedSlots: Slot[] = [];
  bookedForSelectedDay: Slot[] = [];
  availableSlots: Slot[] = [];

  constructor() {
    const today = startOfDay(new Date());
    this.dateControl.valueChanges.subscribe((dateValue) => {
      this.onDateChanged(dateValue);
    });
    this.dateControl.setValue(today);
    this.onDateChanged(today);
    void this.load();
  }

  async load() {
    try {
      const res = await firstValueFrom(
        this.http.get<{ events: CalendarEventRow[] }>(`${this.apiBase}/patient/doctors/${this.doctorId}/calendar`)
      );

      this.bookedSlots = (res.events ?? []).map((e) => ({
        start: new Date(e.scheduled_at),
        end: new Date(e.ends_at ?? addHoursIso(e.scheduled_at, 1))
      }));
      this.onDateChanged(this.dateControl.value);
    } catch (err) {
      this.onDateChanged(this.dateControl.value);
      this.snackBar.open(getErrorMessage(err), 'Dismiss', { duration: 7000 });
    }
  }

  get selectedDateObj(): Date | null {
    const value = this.dateControl.value;
    return value ? startOfDay(value) : null;
  }

  get selectedDate(): Date {
    return this.selectedDateObj ?? new Date();
  }

  clearDraft() {
    if (!this.draft) return;
    this.draft = null;
  }

  async applySelection() {
    if (!this.draft) return;
    await this.router.navigate(['/patient'], {
      queryParams: {
        doctorId: this.doctorId,
        startsAt: this.draft.start.toISOString(),
        endsAt: this.draft.end.toISOString()
      }
    });
  }

  pickSlot(slot: Slot) {
    this.draft = { start: slot.start, end: slot.end, tempEventId: `draft-${Date.now()}` };
  }

  formatTime(date: Date): string {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  private onDateChanged(dateValue: Date | null) {
    const date = dateValue ? startOfDay(dateValue) : null;
    if (!date) {
      this.availableSlots = [];
      this.bookedForSelectedDay = [];
      return;
    }

    this.bookedForSelectedDay = this.bookedSlots.filter((slot) => isSameDay(slot.start, date));
    this.availableSlots = this.computeAvailableSlots(date);
    this.draft = null;
  }

  private computeAvailableSlots(date: Date): Slot[] {
    const day = new Date(date);
    const openSlots: Slot[] = [];
    for (let hour = 7; hour < 19; hour++) {
      const start = new Date(day);
      start.setHours(hour, 0, 0, 0);
      const end = new Date(start.getTime() + 60 * 60 * 1000);

      const isTaken = this.bookedSlots.some((slot) => overlaps(start, end, slot.start, slot.end));
      if (!isTaken) {
        openSlots.push({ start, end });
      }
    }
    return openSlots;
  }
}

function addHoursIso(iso: string, hours: number): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  date.setHours(date.getHours() + hours);
  return date.toISOString();
}

function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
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

