import { Injectable, computed, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { User } from './auth.types';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly apiBase = '/api';

  private readonly _user = signal<User | null>(null);
  readonly user = computed(() => this._user());
  readonly role = computed(() => this._user()?.role ?? null);
  readonly isAuthed = computed(() => Boolean(this._user()));

  constructor(private readonly http: HttpClient) {}

  async loadMe(): Promise<User | null> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ user: User }>(`${this.apiBase}/auth/me`, { withCredentials: true })
      );
      this._user.set(res.user);
      return res.user;
    } catch {
      this._user.set(null);
      return null;
    }
  }

  async register(fullName: string, email: string, password: string): Promise<User> {
    const res = await firstValueFrom(
      this.http.post<{ user: User }>(
        `${this.apiBase}/auth/register`,
        { fullName, email, password },
        { withCredentials: true }
      )
    );
    this._user.set(res.user);
    return res.user;
  }

  async login(email: string, password: string): Promise<User> {
    const res = await firstValueFrom(
      this.http.post<{ user: User }>(
        `${this.apiBase}/auth/login`,
        { email, password },
        { withCredentials: true }
      )
    );
    this._user.set(res.user);
    return res.user;
  }

  async logout(): Promise<void> {
    await firstValueFrom(this.http.post(`${this.apiBase}/auth/logout`, {}, { withCredentials: true }));
    this._user.set(null);
  }
}

