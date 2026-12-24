import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { LoginComponent } from './login.component';
import { API_CONFIG } from '../../core/config/api.config';

describe('LoginComponent', () => {
  let fixture: ComponentFixture<LoginComponent>;
  let component: LoginComponent;
  let httpTesting: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParams: {} } }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    httpTesting = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.returnValue(Promise.resolve(true));
    fixture.detectChanges();
  });

  afterEach(() => {
    httpTesting.verify();
    localStorage.clear();
  });

  it('renders editorial wordmark and toggles architectural LIGHTS switch', () => {
    const wordmark = fixture.nativeElement.querySelector('.wordmark') as HTMLElement;
    expect(wordmark.textContent?.replace(/\s+/g, '')).toBe('RealEstate3D');

    const toggleBtn = fixture.nativeElement.querySelector('.lights-toggle') as HTMLButtonElement;
    const card = fixture.nativeElement.querySelector('.elevation-card') as HTMLElement;
    expect(component.lightsOn()).toBeTrue();
    expect(card.classList.contains('lights-on')).toBeTrue();

    toggleBtn.click();
    fixture.detectChanges();
    expect(component.lightsOn()).toBeFalse();
    expect(card.classList.contains('lights-on')).toBeFalse();
  });

  it('validates form inputs and shows deactivated alert on inactive 401', () => {
    expect(component.loginForm.invalid).toBeTrue();

    component.loginForm.setValue({ email: 'inactive@office.test', password: 'password123' });
    component.onSubmit();

    const req = httpTesting.expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.auth.login}`);
    req.flush({ detail: 'User account is deactivated' }, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();

    expect(component.deactivatedError()).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('حساب معطل');
  });

  async function waitForRedirect(spy: jasmine.Spy, expected: string): Promise<void> {
    const deadline = Date.now() + 2000;
    while (!spy.calls.any() && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(spy).toHaveBeenCalledWith(expected);
  }

  it('redirects SuperAdmin to /admin/tenants and Admin to /dashboard', async () => {
    const navSpy = router.navigateByUrl as jasmine.Spy;
    component.loginForm.setValue({ email: 'super@platform.test', password: 'password123' });
    component.onSubmit();

    const superReq = httpTesting.expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.auth.login}`);
    superReq.flush({
      accessToken: 'tok-sa',
      refreshToken: 'ref-sa',
      expiresIn: 900,
      role: 'SuperAdmin',
      user: {
        id: 'u-sa',
        email: 'super@platform.test',
        fullName: 'Super Admin',
        role: 'SuperAdmin',
        isActive: true,
        createdAt: '2026-12-24T00:00:00Z'
      }
    });
    await waitForRedirect(navSpy, '/admin/tenants');

    navSpy.calls.reset();
    component.loginForm.setValue({ email: 'admin@office.test', password: 'password123' });
    component.onSubmit();

    const adminReq = httpTesting.expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.auth.login}`);
    adminReq.flush({
      accessToken: 'tok-ad',
      refreshToken: 'ref-ad',
      expiresIn: 900,
      role: 'Admin',
      user: {
        id: 'u-ad',
        email: 'admin@office.test',
        fullName: 'Office Admin',
        role: 'Admin',
        isActive: true,
        createdAt: '2026-12-24T00:00:00Z'
      }
    });
    await waitForRedirect(navSpy, '/dashboard');

    // Flush branding load triggered for non-SuperAdmin login
    const brandingReqs = httpTesting.match(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.branding.get}`);
    brandingReqs.forEach((r) => r.flush({ displayName: 'Office', hasCustomLogo: false, primaryColor: '#10b981', accentColor: '#38bdf8' }));
  });
});
