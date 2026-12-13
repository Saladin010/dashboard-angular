import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { roleGuard } from './role.guard';
import { AuthService } from '../services/auth.service';

describe('roleGuard (SuperAdmin & Staff Route Isolation)', () => {
  let authService: AuthService;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    });
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
  });

  function runGuard(allowedRoles: string[], userRole: 'SuperAdmin' | 'Admin' | 'Agent'): boolean {
    authService.currentUser.set({
      id: 'u1',
      email: 'u@test.local',
      fullName: 'User',
      role: userRole,
      isActive: true,
      createdAt: '2026-12-13T00:00:00Z'
    });
    const route = { data: { roles: allowedRoles } } as unknown as ActivatedRouteSnapshot;
    return TestBed.runInInjectionContext(() => roleGuard(route, {} as any)) as boolean;
  }

  it('redirects SuperAdmin away from tenant staff routes to /admin/tenants', () => {
    const navSpy = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));

    expect(runGuard(['Admin', 'Agent'], 'SuperAdmin')).toBe(false);
    expect(navSpy).toHaveBeenCalledWith(['/admin/tenants']);

    expect(runGuard(['SuperAdmin'], 'SuperAdmin')).toBe(true);
  });

  it('isolates SuperAdmin routes and Admin-only routes from Agents', () => {
    const navSpy = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));

    expect(runGuard(['SuperAdmin'], 'Admin')).toBe(false);
    expect(navSpy).toHaveBeenCalledWith(['/dashboard']);

    expect(runGuard(['Admin'], 'Agent')).toBe(false);
    expect(navSpy).toHaveBeenCalledWith(['/dashboard']);

    expect(runGuard(['Admin', 'Agent'], 'Agent')).toBe(true);
  });
});
