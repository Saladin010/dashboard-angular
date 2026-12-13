import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { AdminTenantsComponent } from './admin-tenants.component';
import { API_CONFIG } from '../../core/config/api.config';

describe('AdminTenantsComponent', () => {
  let fixture: ComponentFixture<AdminTenantsComponent>;
  let component: AdminTenantsComponent;
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminTenantsComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AdminTenantsComponent);
    component = fixture.componentInstance;

    fixture.detectChanges();
    const listReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.adminTenants.list}?page=1&pageSize=20`
    );
    listReq.flush({
      items: [
        {
          id: 'ten-1',
          name: 'شركة النيل',
          slug: 'nile-realty',
          isActive: true,
          usersCount: 4,
          propertiesCount: 12,
          createdAt: '2026-12-13T10:00:00Z'
        }
      ],
      page: 1,
      pageSize: 20,
      totalPages: 1,
      totalCount: 1,
      hasPreviousPage: false,
      hasNextPage: false
    });
    fixture.detectChanges();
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
});
