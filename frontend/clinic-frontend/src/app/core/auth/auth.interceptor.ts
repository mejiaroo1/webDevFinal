import { HttpInterceptorFn } from '@angular/common/http';

// JWT is stored in an httpOnly cookie; we just ensure credentials are sent.
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  return next(req.clone({ withCredentials: true }));
};

