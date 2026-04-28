import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.user()) {
    await auth.loadMe();
  }

  if (!auth.user()) {
    return router.parseUrl('/login');
  }

  return true;
};

