import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import type { Role } from '../auth/auth.types';

export function roleGuard(allowed: Role[]): CanActivateFn {
  return async () => {
    const auth = inject(AuthService);
    const router = inject(Router);

    if (!auth.user()) {
      await auth.loadMe();
    }

    const u = auth.user();
    if (!u) return router.parseUrl('/login');

    if (!allowed.includes(u.role)) return router.parseUrl(`/${u.role}`);

    return true;
  };
}

