import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { LayoutComponent } from './layout.component';
import { AuthService } from '../core/services/auth.service';
import { BrandingThemeService } from '../core/services/branding-theme.service';
import { API_CONFIG } from '../core/config/api.config';

describe('Layout Shell (Layout, Header, Sidebar)', () => {
  let fixture: ComponentFixture<LayoutComponent>;
  let authService: AuthService;
  let brandingTheme: BrandingThemeService;
  let httpTesting: HttpTestingController;

  function seedUser(role: 'SuperAdmin' | 'Admin' | 'Agent'): void {
    const user = {
      id: `u-${role}`,
      email: `${role.toLowerCase()}@test.local`,
      fullName: role,
      role,
      isActive: true,
      createdAt: '2026-12-24T00:00:00Z'
    };
    localStorage.setItem(
      'realestate3d_session',
      JSON.stringify({
        sessionId: crypto.randomUUID(),
        accessToken: 'tok-shell',
        refreshToken: 'ref-shell',
        expiresIn: 900,
        role,
        user
      })
    );
    authService.currentUser.set(user);
  }

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [LayoutComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    }).compileComponents();

    authService = TestBed.inject(AuthService);
    brandingTheme = TestBed.inject(BrandingThemeService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.match(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.branding.get}`).forEach((r) =>
      r.flush({ displayName: 'Office', hasCustomLogo: false, primaryColor: '#10b981', accentColor: '#38bdf8' })
    );
    httpTesting.verify();
    brandingTheme.resetToDefaults();
    localStorage.clear();
  });

  it('shows only SuperAdmin routes for SuperAdmin and renders Platform Admin header text', () => {
    seedUser('SuperAdmin');
    fixture = TestBed.createComponent(LayoutComponent);
    fixture.detectChanges();

    const links = Array.from(fixture.nativeElement.querySelectorAll('.nav-link')) as HTMLAnchorElement[];
    const hrefs = links.map((l) => l.getAttribute('href'));
    expect(hrefs).toEqual(['/admin/tenants', '/admin/furniture']);
    expect(fixture.nativeElement.querySelector('.status-text')?.textContent).toContain('Platform Admin');
  });

  it('shows office routes + admin settings for Admin and hides admin-only links for Agent', () => {
    seedUser('Admin');
    fixture = TestBed.createComponent(LayoutComponent);
    fixture.detectChanges();

    const brandingReq = httpTesting.expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.branding.get}`);
    brandingReq.flush({
      displayName: 'النيل العقارية',
      hasCustomLogo: false,
      primaryColor: '#0F766E',
      accentColor: '#F59E0B'
    });
    fixture.detectChanges();

    const adminHrefs = (Array.from(fixture.nativeElement.querySelectorAll('.nav-link')) as HTMLAnchorElement[]).map(
      (l) => l.getAttribute('href')
    );
    expect(adminHrefs).toContain('/agents');
    expect(adminHrefs).toContain('/settings/branding');
    expect(fixture.nativeElement.querySelector('.status-text')?.textContent).toContain('النيل العقارية');

    seedUser('Agent');
    fixture.detectChanges();
    const agentHrefs = (Array.from(fixture.nativeElement.querySelectorAll('.nav-link')) as HTMLAnchorElement[]).map(
      (l) => l.getAttribute('href')
    );
    expect(agentHrefs).toContain('/properties');
    expect(agentHrefs).not.toContain('/agents');
    expect(agentHrefs).not.toContain('/settings/branding');
  });

  it('toggles mobile drawer via Header button and closes on Escape', () => {
    seedUser('Admin');
    fixture = TestBed.createComponent(LayoutComponent);
    fixture.detectChanges();

    const toggleBtn = fixture.nativeElement.querySelector('.menu-toggle-btn') as HTMLButtonElement;
    const sidebar = fixture.nativeElement.querySelector('.sidebar') as HTMLElement;

    expect(sidebar.classList.contains('mobile-open')).toBeFalse();
    toggleBtn.click();
    fixture.detectChanges();
    expect(sidebar.classList.contains('mobile-open')).toBeTrue();
    expect(toggleBtn.classList.contains('is-open')).toBeTrue();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(sidebar.classList.contains('mobile-open')).toBeFalse();
  });
});
