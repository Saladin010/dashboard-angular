import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { DashboardHomeComponent } from './dashboard-home.component';
import { AuthService } from '../../core/services/auth.service';
import { I18nService } from '../../core/services/i18n.service';
import { API_CONFIG } from '../../core/config/api.config';

describe('DashboardHomeComponent', () => {
  let fixture: ComponentFixture<DashboardHomeComponent>;
  let component: DashboardHomeComponent;
  let httpTesting: HttpTestingController;
  let authService: AuthService;
  let i18n: I18nService;

  const listUrl = `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.list}`;

  function seedUser(role: 'Admin' | 'Agent'): void {
    authService.currentUser.set({
      id: `u-${role}`,
      email: `${role.toLowerCase()}@office.test`,
      fullName: role === 'Admin' ? 'أحمد المنصور' : 'سارة الوكيل',
      role,
      isActive: true,
      createdAt: '2026-12-24T00:00:00Z'
    });
  }

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [DashboardHomeComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    }).compileComponents();

    authService = TestBed.inject(AuthService);
    i18n = TestBed.inject(I18nService);
    httpTesting = TestBed.inject(HttpTestingController);
    i18n.setLanguage('ar');
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.clear();
  });

  it('fetches total, active, and draft metrics and computes activeRatio', () => {
    seedUser('Admin');
    fixture = TestBed.createComponent(DashboardHomeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(component.loadingMetrics()).toBeTrue();

    const totalReq = httpTesting.expectOne((r) => r.url === listUrl && !r.params.has('status') && r.params.get('pageSize') === '1');
    const activeReq = httpTesting.expectOne((r) => r.url === listUrl && r.params.get('status') === 'Active' && r.params.get('pageSize') === '1');
    const draftReq = httpTesting.expectOne((r) => r.url === listUrl && r.params.get('status') === 'Draft' && r.params.get('pageSize') === '1');

    totalReq.flush({ items: [], totalCount: 42, page: 1, pageSize: 1 });
    activeReq.flush({ items: [], totalCount: 28, page: 1, pageSize: 1 });
    draftReq.flush({ items: [], totalCount: 14, page: 1, pageSize: 1 });
    fixture.detectChanges();

    expect(component.loadingMetrics()).toBeFalse();
    expect(component.totalProperties()).toBe(42);
    expect(component.activeProperties()).toBe(28);
    expect(component.draftProperties()).toBe(14);
    expect(component.activeRatio()).toBe(67);
    expect(fixture.nativeElement.querySelector('.ratio-pct')?.textContent?.trim()).toBe('67%');
    expect(fixture.nativeElement.querySelectorAll('.window-cell.is-lit').length).toBe(8);
  });

  it('clears loading state gracefully when metric requests fail', () => {
    seedUser('Admin');
    fixture = TestBed.createComponent(DashboardHomeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    const reqs = httpTesting.match((r) => r.url === listUrl);
    expect(reqs.length).toBe(3);
    reqs.forEach((r) => r.flush({}, { status: 500, statusText: 'Server Error' }));
    fixture.detectChanges();

    expect(component.loadingMetrics()).toBeFalse();
    expect(component.totalProperties()).toBe(0);
    expect(component.activeRatio()).toBe(0);
  });

  it('gates admin workflow cards and renders both AR RTL and EN LTR without emojis', () => {
    seedUser('Admin');
    fixture = TestBed.createComponent(DashboardHomeComponent);
    fixture.detectChanges();
    httpTesting.match((r) => r.url === listUrl).forEach((r) => r.flush({ items: [], totalCount: 0, page: 1, pageSize: 1 }));
    fixture.detectChanges();

    const adminHrefs = (Array.from(fixture.nativeElement.querySelectorAll('.workflow-card')) as HTMLAnchorElement[]).map(
      (a) => a.getAttribute('href')
    );
    expect(adminHrefs).toContain('/agents');
    expect(adminHrefs).toContain('/settings/branding');
    expect(fixture.nativeElement.textContent).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);

    i18n.setLanguage('en');
    seedUser('Agent');
    fixture.detectChanges();

    const agentHrefs = (Array.from(fixture.nativeElement.querySelectorAll('.workflow-card')) as HTMLAnchorElement[]).map(
      (a) => a.getAttribute('href')
    );
    expect(agentHrefs).toEqual(['/properties', '/scans', '/studio', '/furniture']);
    expect(fixture.nativeElement.querySelector('.dash-subtitle')?.textContent).toContain('Welcome back');
  });
});
