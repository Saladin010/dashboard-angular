import { TestBed, fakeAsync, tick, flushMicrotasks } from '@angular/core/testing';
import { provideHttpClient, HttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { API_CONFIG } from '../config/api.config';
import { AuthService } from '../services/auth.service';
import { authInterceptor } from './auth.interceptor';

describe('session coordination', () => {
  const base = API_CONFIG.baseUrl;
  const key = 'realestate3d_session';
  const initial = { sessionId: crypto.randomUUID(), accessToken: 'old', refreshToken: 'first', user: { id: 'user' } };
  const rotated = { ...initial, accessToken: 'new', refreshToken: 'second' };
  const unauthorized = { status: 401, statusText: 'Unauthorized' };
  let http: HttpClient;
  let backend: HttpTestingController;
  let errors: number;

  beforeEach(() => {
    localStorage.setItem(key, JSON.stringify(initial));
    errors = 0;
    Object.defineProperty(navigator, 'locks', { configurable: true, value: {
      request: (_: string, options: unknown, fn: () => Promise<unknown>) => fn()
    } });
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])
    ] });
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'locks');
    localStorage.removeItem(key);
    backend.verify();
  });

  function failPair() {
    for (const path of ['/one', '/two']) {
      http.get(base + path).subscribe({ error: () => errors++ });
      backend.expectOne(base + path).flush(null, unauthorized);
    }
  }

  it('shares one rotation and never refreshes a failed replay', fakeAsync(() => {
    failPair();
    backend.expectOne(base + '/auth/refresh').flush(rotated);
    flushMicrotasks();
    for (const path of ['/one', '/two']) {
      const replay = backend.expectOne(base + path);
      expect(replay.request.headers.get('Authorization')).toBe('Bearer new');
      replay.flush(null, unauthorized);
    }
    expect(errors).toBe(2);
  }));

  it('cancels a timed out refresh and releases both waiters', fakeAsync(() => {
    failPair();
    const refresh = backend.expectOne(base + '/auth/refresh');
    tick(15000);
    expect(refresh.cancelled).toBeTrue();
    expect(errors).toBe(2);
  }));

  it('aborts lock acquisition after five seconds', fakeAsync(() => {
    Object.defineProperty(navigator, 'locks', { value: {
      request: (_: string, options: { signal: AbortSignal }) =>
        new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error())))
    } });
    failPair();
    tick(5000);
    expect(errors).toBe(2);
  }));

  it('observes same-session storage rotation without submitting a credential', fakeAsync(() => {
    Object.defineProperty(navigator, 'locks', { value: undefined });
    failPair();
    localStorage.setItem(key, JSON.stringify(rotated));
    window.dispatchEvent(new StorageEvent('storage'));
    flushMicrotasks();
    for (const path of ['/one', '/two']) backend.expectOne(base + path).flush({});
    expect(errors).toBe(0);
  }));

  it('cannot clear or replay across a new login', fakeAsync(() => {
    failPair();
    const other = { ...initial, sessionId: crypto.randomUUID() };
    localStorage.setItem(key, JSON.stringify(other));
    backend.expectOne(base + '/auth/refresh').flush(rotated);
    flushMicrotasks();
    expect(errors).toBe(2);
    expect(TestBed.inject(AuthService).snapshot()?.sessionId).toBe(other.sessionId);
  }));

  it('isolates logout from both recursive refresh and a later login', fakeAsync(() => {
    const auth = TestBed.inject(AuthService);
    auth.logout().subscribe();
    const req = backend.expectOne(base + '/auth/logout');
    expect(req.request.headers.get('Authorization')).toBe('Bearer old');
    localStorage.setItem(key, JSON.stringify({ ...rotated, sessionId: crypto.randomUUID() }));
    req.flush(null, unauthorized);
    flushMicrotasks();
    expect(auth.getAccessToken()).toBe('new');
  }));

  it('keeps public, storage and lookalike origins anonymous', () => {
    for (const url of [base + '/public/share/a', 'https://storage.test/file', 'https://orcaz.runasp.net.evil.test/api/v1']) {
      http.get(url).subscribe();
      const req = backend.expectOne(url);
      expect(req.request.headers.has('Authorization')).toBeFalse();
      req.flush({});
    }
  });

  it('settles every waiter on a rejected refresh and removes only its own session', fakeAsync(() => {
    failPair();
    backend.expectOne(base + '/auth/refresh').flush(null, unauthorized);
    flushMicrotasks();
    expect(errors).toBe(2);
    expect(localStorage.getItem(key)).toBeNull();
  }));

  it('requires sign-in without Web Locks or an observed rotation', fakeAsync(() => {
    Object.defineProperty(navigator, 'locks', { value: undefined });
    failPair();
    tick(5000);
    expect(errors).toBe(2);
    expect(TestBed.inject(AuthService).isAuthenticated()).toBeFalse();
  }));
});
