import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  BrandingThemeService,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_PRIMARY_COLOR,
  DEFAULT_PRIMARY_HOVER,
  computeBrandTokens
} from './branding-theme.service';
import { AuthService } from './auth.service';
import { API_CONFIG } from '../config/api.config';

describe('BrandingThemeService', () => {
  let themeService: BrandingThemeService;
  let authService: AuthService;
  let httpTesting: HttpTestingController;

  function setSession(role: 'SuperAdmin' | 'Admin' | 'Agent'): void {
    const session = {
      sessionId: crypto.randomUUID(),
      accessToken: 'tok-abc',
      refreshToken: 'ref-abc',
      expiresIn: 900,
      role,
      user: {
        id: 'u-1',
        email: `${role.toLowerCase()}@test.local`,
        fullName: role,
        role,
        isActive: true,
        createdAt: '2026-12-13T00:00:00Z'
      }
    };
    localStorage.setItem('realestate3d_session', JSON.stringify(session));
    authService.currentUser.set(session.user);
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    });
    themeService = TestBed.inject(BrandingThemeService);
    authService = TestBed.inject(AuthService);
    httpTesting = TestBed.inject(HttpTestingController);
    themeService.resetToDefaults();
  });

  afterEach(() => {
    httpTesting.verify();
    themeService.resetToDefaults();
    localStorage.clear();
  });

  it('validates #RRGGBB colors, computes WCAG AA contrast, and sets :root CSS variables', () => {
    const darkPrimaryTokens = computeBrandTokens('#0F766E', '#F59E0B');
    expect(darkPrimaryTokens.primary).toBe('#0F766E');
    expect(darkPrimaryTokens.brandAccent).toBe('#F59E0B');
    expect(darkPrimaryTokens.brandPrimaryContrast).toBe('#ffffff');

    const invalidFallback = computeBrandTokens('not-a-color', 'javascript:alert(1)');
    expect(invalidFallback.primary).toBe(DEFAULT_PRIMARY_COLOR);
    expect(invalidFallback.primaryHover).toBe(DEFAULT_PRIMARY_HOVER);
    expect(invalidFallback.brandAccent).toBe(DEFAULT_ACCENT_COLOR);

    themeService.applyColors('#0F766E', '#F59E0B');
    const rootStyle = document.documentElement.style;
    expect(rootStyle.getPropertyValue('--primary').trim()).toBe('#0F766E');
    expect(rootStyle.getPropertyValue('--brand-accent').trim()).toBe('#F59E0B');
    expect(rootStyle.getPropertyValue('--brand-primary-contrast').trim()).toBe('#ffffff');
  });

  it('skips load() for SuperAdmin and resets CSS tokens on logout', async () => {
    setSession('SuperAdmin');
    themeService.load();
    httpTesting.expectNone(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.branding.get}`);
    expect(document.documentElement.style.getPropertyValue('--primary').trim()).toBe(DEFAULT_PRIMARY_COLOR);

    setSession('Admin');
    themeService.load();
    const req = httpTesting.expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.branding.get}`);
    req.flush({
      displayName: 'النيل العقارية',
      hasCustomLogo: false,
      primaryColor: '#0F766E',
      accentColor: '#F59E0B'
    });
    expect(document.documentElement.style.getPropertyValue('--primary').trim()).toBe('#0F766E');

    const logoutPromise = firstValueFrom(authService.logout());
    const logoutUrl = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.auth.logout}`;
    const deadline = Date.now() + 2000;
    let matched = httpTesting.match(logoutUrl);
    while (matched.length === 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      matched = httpTesting.match(logoutUrl);
    }
    expect(matched.length).toBe(1);
    matched[0].flush(null, { status: 204, statusText: 'No Content' });
    await logoutPromise;

    expect(themeService.branding()).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--primary').trim()).toBe(DEFAULT_PRIMARY_COLOR);
    expect(document.documentElement.style.getPropertyValue('--primary-hover').trim()).toBe(DEFAULT_PRIMARY_HOVER);
  });
});
