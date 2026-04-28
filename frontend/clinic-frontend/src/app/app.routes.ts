import { Routes } from '@angular/router';
import { ShellComponent } from './shared/ui/shell.component';
import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';
import { DoctorCalendarComponent } from './modules/patient';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  {
    path: 'login',
    loadComponent: () => import('./modules/auth/login.component').then((m) => m.LoginComponent)
  },
  {
    path: 'register',
    loadComponent: () => import('./modules/auth/register.component').then((m) => m.RegisterComponent)
  },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      {
        path: 'admin',
        canActivate: [roleGuard(['admin'])],
        loadComponent: () => import('./modules/admin/admin.component').then((m) => m.AdminComponent)
      },
      {
        path: 'doctor',
        canActivate: [roleGuard(['doctor'])],
        loadComponent: () => import('./modules/doctor/doctor.component').then((m) => m.DoctorComponent)
      },
      {
        path: 'patient',
        canActivate: [roleGuard(['patient'])],
        loadComponent: () => import('./modules/patient/patient.component').then((m) => m.PatientComponent)
      },
      {
        path: 'patient/doctors/:id/calendar',
        canActivate: [roleGuard(['patient'])],
        loadComponent: () => DoctorCalendarComponent
      },
      {
        path: '**',
        redirectTo: 'patient'
      }
    ]
  },
  { path: '**', redirectTo: 'login' }
];
