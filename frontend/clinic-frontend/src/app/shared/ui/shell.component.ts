import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { CommonModule } from '@angular/common';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatToolbarModule,
    MatButtonModule,
    MatSidenavModule,
    MatIconModule
  ],
  template: `
    <mat-sidenav-container class="app-shell">
      <mat-sidenav #drawer class="shell-sidenav" [mode]="isMobile ? 'over' : 'side'" [opened]="!isMobile">
        <div class="brand-block">
          <div class="brand-icon">+</div>
          <div>
            <div class="brand-title">ClinicCare</div>
            <div class="brand-subtitle">Healthcare platform</div>
          </div>
        </div>
        <nav class="menu">
          <a class="nav-link" *ngIf="auth.role() === 'admin'" routerLink="/admin" routerLinkActive="active-link">
            <mat-icon>admin_panel_settings</mat-icon>
            <span>Admin</span>
          </a>
          <a class="nav-link" *ngIf="auth.role() === 'doctor'" routerLink="/doctor" routerLinkActive="active-link">
            <mat-icon>medical_services</mat-icon>
            <span>Doctor</span>
          </a>
          <a class="nav-link" *ngIf="auth.role() === 'patient'" routerLink="/patient" routerLinkActive="active-link">
            <mat-icon>person</mat-icon>
            <span>Patient</span>
          </a>
        </nav>
      </mat-sidenav>

      <mat-sidenav-content>
        <mat-toolbar class="topbar">
          <div class="flex items-center gap-2">
            <button mat-icon-button *ngIf="isMobile" (click)="drawer.toggle()">
              <mat-icon>menu</mat-icon>
            </button>
            <div class="topbar-title">ClinicCare Dashboard</div>
          </div>
          <div class="flex items-center gap-2">
            <span class="role-pill" *ngIf="auth.user() as u">{{ u.role }}</span>
            <span class="user-label" *ngIf="auth.user() as u">{{ u.fullName }}</span>
            <button mat-raised-button class="logout-btn" (click)="onLogout()">Logout</button>
          </div>
        </mat-toolbar>

        <main class="content-wrap">
          <router-outlet />
        </main>
      </mat-sidenav-content>
    </mat-sidenav-container>
  `
})
export class ShellComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly isMobile = window.matchMedia('(max-width: 1023px)').matches;

  async onLogout() {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }
}

