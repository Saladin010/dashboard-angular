import { DestroyRef, Injectable, Injector, signal, computed, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { defer, firstValueFrom, from, Observable, switchMap, timeout } from 'rxjs';
import { API_CONFIG } from '../config/api.config';
import { AuthResultDto, LoginRequest, UserDto } from '../models/auth.model';
import { BrandingThemeService } from './branding-theme.service';

export type Session = AuthResultDto & { sessionId: string };
const key = 'realestate3d_session';
const lockName = 'realestate3d_token_refresh';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly flights = new Map<string, Promise<Session>>();
  readonly currentUser = signal<UserDto | null>(this.snapshot()?.user ?? null);
  readonly isAuthenticated = computed(() => !!this.currentUser() && !!this.getAccessToken());
  readonly isSuperAdmin = computed(() => this.currentUser()?.role === 'SuperAdmin');
  readonly isAdmin = computed(() => this.currentUser()?.role === 'Admin');
  readonly isAgent = computed(() => this.currentUser()?.role === 'Agent');
  readonly isStaff = computed(() => this.isAdmin() || this.isAgent());

  constructor() {
    const sync = () => this.currentUser.set(this.snapshot()?.user ?? null);
    window.addEventListener('storage', sync);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', sync));
  }

  snapshot(): Session | null {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? 'null');
      return typeof value?.sessionId === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.sessionId) &&
        [value.user?.id, value.accessToken, value.refreshToken].every(v => typeof v === 'string' && v.trim())
        ? value : null;
    } catch {
      return null;
    }
  }

  getAccessToken(): string | null { return this.snapshot()?.accessToken ?? null; }
  getRefreshToken(): string | null { return this.snapshot()?.refreshToken ?? null; }

  private async locked<T>(work: () => Promise<T>): Promise<T> {
    if (!navigator.locks) return work();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      return await navigator.locks.request(lockName, { signal: controller.signal }, () => {
        clearTimeout(timer);
        return work();
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private matches(expected: Session | null): boolean {
    const current = this.snapshot();
    return current?.sessionId === expected?.sessionId && current?.accessToken === expected?.accessToken;
  }

  private save(session: Session, expected: Session | null): Session {
    if (!this.matches(expected)) throw new Error('Session changed');
    localStorage.setItem(key, JSON.stringify(session));
    if (!this.matches(session)) throw new Error('Session unavailable');
    this.currentUser.set(session.user);
    return session;
  }

  private signOut(expected: Session, navigate = true): void {
    if (!this.matches(expected)) return;
    localStorage.removeItem(key);
    this.currentUser.set(null);
    this.injector.get(BrandingThemeService, null)?.resetToDefaults();
    if (navigate) void this.router.navigate(['/login']);
  }

  login(credentials: LoginRequest): Observable<AuthResultDto> {
    const previous = this.snapshot();
    return this.http.post<AuthResultDto>(API_CONFIG.baseUrl + API_CONFIG.endpoints.auth.login, credentials).pipe(
      timeout(15000),
      switchMap(result => this.locked(async () =>
        this.save({ ...result, sessionId: crypto.randomUUID() }, previous)))
    );
  }

  refreshToken(failed = this.snapshot()): Observable<Session> {
    return defer(() => {
      if (!failed || this.snapshot()?.sessionId !== failed.sessionId) throw new Error('Sign in required');
      const id = failed.sessionId + ':' + failed.accessToken;
      let flight = this.flights.get(id);
      if (!flight) {
        flight = (navigator.locks ? this.locked(() => this.rotate(failed)) : this.observeRotation(failed))
          .catch(error => {
            if (this.matches(failed) || !this.snapshot()) {
              this.currentUser.set(null);
              void this.router.navigate(['/login']);
            }
            throw error;
          }).finally(() => this.flights.delete(id));
        this.flights.set(id, flight);
      }
      return from(flight);
    });
  }

  private async rotate(failed: Session): Promise<Session> {
    const current = this.snapshot();
    if (current?.sessionId !== failed.sessionId) throw new Error('Session changed');
    if (current.accessToken !== failed.accessToken) return current;
    try {
      const result = await firstValueFrom(this.http.post<AuthResultDto>(
        API_CONFIG.baseUrl + API_CONFIG.endpoints.auth.refresh, { refreshToken: current.refreshToken }
      ).pipe(timeout(15000)));
      if (result.user.id !== current.user.id) throw new Error('Account changed');
      return this.save({ ...result, sessionId: current.sessionId }, current);
    } catch (error) {
      this.signOut(current, false);
      throw error;
    }
  }

  private observeRotation(failed: Session): Promise<Session> {
    return new Promise((resolve, reject) => {
      const check = (expired = false) => {
        const current = this.snapshot();
        if (!expired && this.matches(failed)) return;
        window.removeEventListener('storage', changed);
        clearTimeout(timer);
        if (current?.sessionId === failed.sessionId && current.accessToken !== failed.accessToken) resolve(current);
        else reject(new Error('Sign in required'));
      };
      const changed = () => check();
      const timer = setTimeout(() => check(true), 5000);
      window.addEventListener('storage', changed);
      check();
    });
  }

  logout(): Observable<void> {
    const previous = this.snapshot();
    return defer(() => this.locked(async () => {
      if (!previous) {
        if (!this.snapshot()) {
          this.currentUser.set(null);
          this.injector.get(BrandingThemeService, null)?.resetToDefaults();
          void this.router.navigate(['/login']);
        }
        return;
      }
      if (!this.matches(previous)) return;
      try {
        await firstValueFrom(this.http.post<void>(API_CONFIG.baseUrl + API_CONFIG.endpoints.auth.logout,
          { refreshToken: previous.refreshToken }).pipe(timeout(15000)));
      } catch {
        // Local sign-out still applies if remote revocation was unavailable.
      } finally {
        this.signOut(previous);
      }
    }));
  }
}
