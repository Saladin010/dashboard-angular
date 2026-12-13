import { inject } from '@angular/core';
import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { API_CONFIG } from '../config/api.config';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const url = new URL(req.url, document.baseURI);
  const base = new URL(API_CONFIG.baseUrl);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname + '/')) return next(req);
  const path = url.pathname.slice(base.pathname.length).toLowerCase().replace(/\/+$/, '');
  if (path.startsWith('/public/') || path === '/auth/login' || path === '/auth/refresh') return next(req);

  const auth = inject(AuthService);
  const session = auth.snapshot();
  if (!session) return next(req);
  const send = (token: string) => next(req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }));
  return send(session.accessToken).pipe(catchError((error: unknown) => {
    if (!(error instanceof HttpErrorResponse) || error.status !== 401 || path === '/auth/logout')
      return throwError(() => error);
    return auth.refreshToken(session).pipe(switchMap(rotated => {
      const current = auth.snapshot();
      if (current?.sessionId !== session.sessionId || current.accessToken !== rotated.accessToken ||
          current.accessToken === session.accessToken) return throwError(() => error);
      return send(current.accessToken);
    }));
  }));
};
