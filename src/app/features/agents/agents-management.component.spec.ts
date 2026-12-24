import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { AgentsManagementComponent } from './agents-management.component';
import { AuthService } from '../../core/services/auth.service';
import { API_CONFIG } from '../../core/config/api.config';
import { UserDto } from '../../core/models/auth.model';

const MOCK_USERS: UserDto[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    fullName: 'أحمد المنصور',
    email: 'admin@nile-realestate.eg',
    officePhone: '+201001234567',
    role: 'Admin',
    isActive: true,
    createdAt: '2026-12-01T10:00:00Z'
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    fullName: 'Sara Mahmoud',
    email: 'sara@nile-realestate.eg',
    officePhone: '+201099887766',
    role: 'Agent',
    isActive: true,
    createdAt: '2026-12-05T12:00:00Z'
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    fullName: 'كريم عبدالله',
    email: 'karim@nile-realestate.eg',
    role: 'Agent',
    isActive: false,
    createdAt: '2026-11-20T09:00:00Z'
  }
];

describe('AgentsManagementComponent', () => {
  let fixture: ComponentFixture<AgentsManagementComponent>;
  let component: AgentsManagementComponent;
  let httpTesting: HttpTestingController;

  const flushUsers = (items = MOCK_USERS) => {
    const req = httpTesting.expectOne((r) => r.url === `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.users.list}`);
    req.flush({
      items,
      page: 1,
      pageSize: 25,
      totalCount: items.length,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false
    });
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AgentsManagementComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            isAdmin: signal(true),
            isAuthenticated: signal(true),
            isSuperAdmin: signal(false)
          }
        }
      ]
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AgentsManagementComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    flushUsers();
  });

  afterEach(() => {
    httpTesting.verify();
    fixture.destroy();
  });

  it('loads users, renders zero emojis, filters by search and role, and resets cleanly', () => {
    const text = (fixture.nativeElement.textContent || '') as string;
    expect(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text)).toBeFalse();
    expect(component.filteredUsers().length).toBe(3);

    component.searchQuery = 'sara';
    component.searchTerm.set('sara');
    fixture.detectChanges();
    expect(component.filteredUsers().length).toBe(1);
    expect(component.filteredUsers()[0].email).toBe('sara@nile-realestate.eg');

    component.searchQuery = '';
    component.searchTerm.set('');
    component.selectedRole = 'Admin';
    component.roleFilter.set('Admin');
    fixture.detectChanges();
    expect(component.filteredUsers().length).toBe(1);
    expect(component.filteredUsers()[0].role).toBe('Admin');

    component.resetFilters();
    flushUsers();
    expect(component.filteredUsers().length).toBe(3);
  });

  it('validates short passwords client-side and submits valid POST create user flow', () => {
    component.openCreateModal();
    component.newUser = {
      fullName: 'Omar Hassan',
      email: 'omar@nile-realestate.eg',
      password: '123',
      role: 'Agent',
      officePhone: '+201055554444'
    };
    component.submitCreateUser();
    expect(component.createErrorMessage()).toBeTruthy();
    httpTesting.expectNone(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.users.create}`);

    component.newUser.password = 'SecurePass123!';
    component.submitCreateUser();

    const postReq = httpTesting.expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.users.create}`);
    expect(postReq.request.method).toBe('POST');
    expect(postReq.request.body.email).toBe('omar@nile-realestate.eg');
    postReq.flush({ ...MOCK_USERS[1], id: '44444444-4444-4444-8444-444444444444', email: 'omar@nile-realestate.eg' });

    flushUsers();
    expect(component.showCreateModal()).toBeFalse();
    expect(component.toastMessage()).toBeTruthy();
  });

  it('opens deactivate confirmation modal and patches user isActive=false', () => {
    component.promptToggleActive(MOCK_USERS[1]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="toggle-user-modal"]')).toBeTruthy();

    component.confirmToggleActive();
    const patchReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.users.patch(MOCK_USERS[1].id)}`
    );
    expect(patchReq.request.method).toBe('PATCH');
    expect(patchReq.request.body).toEqual({ isActive: false });
    patchReq.flush({ ...MOCK_USERS[1], isActive: false });

    flushUsers();
    expect(component.userToToggle()).toBeNull();
    expect(component.toastMessage()).toBeTruthy();
  });

  it('closes toggle modal first, then create modal on Escape key', () => {
    component.openCreateModal();
    component.promptToggleActive(MOCK_USERS[0]);
    fixture.detectChanges();

    component.onEscapeKey();
    expect(component.userToToggle()).toBeNull();
    expect(component.showCreateModal()).toBeTrue();

    component.onEscapeKey();
    expect(component.showCreateModal()).toBeFalse();
  });
});
