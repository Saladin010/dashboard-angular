import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { AdminTenantsComponent } from './admin-tenants.component';
import { API_CONFIG } from '../../core/config/api.config';
import { TenantSummaryDto } from '../../core/models/tenant.model';

const INITIAL_TENANTS: TenantSummaryDto[] = [
  {
    id: 'ten-1',
    name: 'شركة النيل',
    slug: 'nile-realty',
    isActive: true,
    usersCount: 4,
    propertiesCount: 12,
    createdAt: '2026-12-13T10:00:00Z'
  },
  {
    id: 'ten-2',
    name: 'Cedar Estates',
    slug: 'cedar-estates',
    isActive: false,
    usersCount: 2,
    propertiesCount: 5,
    createdAt: '2026-11-01T08:00:00Z'
  }
];

describe('AdminTenantsComponent', () => {
  let fixture: ComponentFixture<AdminTenantsComponent>;
  let component: AdminTenantsComponent;
  let httpTesting: HttpTestingController;

  const flushList = (items = INITIAL_TENANTS) => {
    const listReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.adminTenants.list}?page=1&pageSize=20`
    );
    listReq.flush({
      items,
      page: 1,
      pageSize: 20,
      totalPages: 1,
      totalCount: items.length,
      hasPreviousPage: false,
      hasNextPage: false
    });
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminTenantsComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AdminTenantsComponent);
    component = fixture.componentInstance;

    fixture.detectChanges();
    flushList();
  });

  afterEach(() => {
    httpTesting.verify();
    fixture.destroy();
  });

  it('handles 409 Conflict inline on createTenant and toggles suspend via PATCH', () => {
    component.openCreateTenantModal();
    component.newTenant = {
      name: 'شركة النيل',
      slug: 'nile-realty',
      adminFullName: 'أحمد',
      adminEmail: 'dup@nile.test',
      adminPassword: 'Password123!',
      adminOfficePhone: '+201000000000'
    };
    component.submitCreateTenant();

    const createReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.adminTenants.create}`
    );
    createReq.flush(
      { detail: 'Slug already exists.' },
      { status: 409, statusText: 'Conflict' }
    );
    fixture.detectChanges();

    expect(component.showCreateTenantModal()).toBe(true);
    expect(component.createTenantError()).toContain('Slug already exists');

    component.closeCreateTenantModal();
    const tenant = component.tenants()[0];
    component.toggleTenantActive(tenant);
    const patchReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.adminTenants.patch('ten-1')}`
    );
    expect(patchReq.request.method).toBe('PATCH');
    expect(patchReq.request.body).toEqual({ isActive: false });
    patchReq.flush({ ...tenant, isActive: false, updatedAt: '2026-12-13T11:00:00Z' });
    expect(component.tenants()[0].isActive).toBe(false);
  });

  it('renders zero emojis and computes KPI counts accurately', () => {
    const text = (fixture.nativeElement.textContent || '') as string;
    expect(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text)).toBeFalse();
    expect(component.totalCount()).toBe(2);
    expect(component.activeOnPageCount()).toBe(1);
    expect(component.suspendedOnPageCount()).toBe(1);
  });

  it('creates a new tenant and reloads list on success', () => {
    component.openCreateTenantModal();
    component.newTenant = {
      name: 'Palm Hills Brokerage',
      slug: 'palm-hills',
      adminFullName: 'Youssef Karim',
      adminEmail: 'youssef@palmhills.eg',
      adminPassword: 'Password123!',
      adminOfficePhone: '+201055551111'
    };
    component.submitCreateTenant();

    const createReq = httpTesting.expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.adminTenants.create}`);
    expect(createReq.request.method).toBe('POST');
    createReq.flush({ id: 'ten-3', name: 'Palm Hills Brokerage', slug: 'palm-hills', isActive: true, createdAt: '2026-12-24T00:00:00Z' });

    flushList();
    expect(component.showCreateTenantModal()).toBeFalse();
    expect(component.toastMessage()).toBeTruthy();
  });

  it('provisions an additional tenant admin and reloads list', () => {
    component.openCreateAdminModal(INITIAL_TENANTS[0]);
    component.newAdmin = {
      fullName: 'Nadia Samir',
      email: 'nadia@nile.test',
      password: 'Password123!',
      officePhone: '+201099998888'
    };
    component.submitCreateAdmin();

    const adminReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.adminTenants.createAdmin('ten-1')}`
    );
    expect(adminReq.request.method).toBe('POST');
    adminReq.flush({ id: 'u-1', email: 'nadia@nile.test', fullName: 'Nadia Samir', role: 'Admin', isActive: true, createdAt: '2026-12-24T00:00:00Z' });

    flushList();
    expect(component.adminTargetTenant()).toBeNull();
    expect(component.toastMessage()).toBeTruthy();
  });

  it('closes provision admin modal first, then create tenant modal on Escape', () => {
    component.openCreateTenantModal();
    component.openCreateAdminModal(INITIAL_TENANTS[0]);

    component.onEscapeKey();
    expect(component.adminTargetTenant()).toBeNull();
    expect(component.showCreateTenantModal()).toBeTrue();

    component.onEscapeKey();
    expect(component.showCreateTenantModal()).toBeFalse();
  });
});
