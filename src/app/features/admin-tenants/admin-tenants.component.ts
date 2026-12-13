import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TenantsService } from '../../core/services/tenants.service';
import { I18nService } from '../../core/services/i18n.service';
import { extractApiErrorMessage } from '../../core/utils/api-error.util';
import {
  CreateTenantAdminRequest,
  CreateTenantRequest,
  TenantSummaryDto
} from '../../core/models/tenant.model';

const SLUG_REGEX = /^[a-z0-9-]{3,80}$/;

@Component({
  selector: 'app-admin-tenants',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="tenants-page" [dir]="i18n.dir()">
      <div class="page-header">
        <div>
          <div class="title-row">
            <h1>{{ i18n.t('tenants.title') }}</h1>
            <span class="superadmin-badge">SuperAdminOnly</span>
          </div>
          <p class="subtitle">إنشاء حسابات المكاتب العقارية، تفعيل/إيقاف الاشتراكات، وإدارة مدراء المكاتب</p>
        </div>

        <button type="button" class="btn btn-primary touch-btn" data-testid="open-create-tenant-btn" (click)="openCreateTenantModal()">
          + {{ i18n.t('tenants.createTenant') }}
        </button>
      </div>

      <!-- KPIs -->
      <div class="kpis-grid">
        <div class="kpi-card card">
          <span class="kpi-label">إجمالي المكاتب</span>
          <strong class="kpi-value">{{ totalCount() }}</strong>
        </div>
        <div class="kpi-card card">
          <span class="kpi-label">المكاتب النشطة (الصفحة الحالية)</span>
          <strong class="kpi-value text-success">{{ activeOnPageCount() }}</strong>
        </div>
        <div class="kpi-card card">
          <span class="kpi-label">المكاتب الموقوفة (الصفحة الحالية)</span>
          <strong class="kpi-value text-danger">{{ suspendedOnPageCount() }}</strong>
        </div>
      </div>

      <!-- Filter Toolbar -->
      <div class="toolbar card">
        <select [(ngModel)]="selectedActiveFilter" (ngModelChange)="onFilterChange()" class="input-control filter-ctrl">
          <option value="">جميع المكاتب</option>
          <option value="true">النشطة فقط</option>
          <option value="false">الموقوفة فقط</option>
        </select>

        <select [(ngModel)]="pageSize" (ngModelChange)="onFilterChange()" class="input-control filter-ctrl">
          <option [ngValue]="10">10 / صفحة</option>
          <option [ngValue]="20">20 / صفحة</option>
          <option [ngValue]="50">50 / صفحة</option>
        </select>
      </div>

      <!-- Desktop Table -->
      <div class="table-container card desktop-only">
        <table>
          <thead>
            <tr>
              <th>{{ i18n.t('tenants.officeName') }}</th>
              <th>{{ i18n.t('tenants.slug') }}</th>
              <th>المستخدمون</th>
              <th>العقارات</th>
              <th>الحالة</th>
              <th>تاريخ الإنشاء</th>
              <th>الإجراءات</th>
            </tr>
          </thead>
          <tbody>
            @if (isLoading()) {
              <tr>
                <td colspan="7" class="text-center py-5">
                  <div class="loader-box">
                    <div class="spinner"></div>
                    <span>{{ i18n.t('common.loading') }}</span>
                  </div>
                </td>
              </tr>
            } @else if (tenants().length === 0) {
              <tr>
                <td colspan="7" class="text-center py-5 empty-box">
                  <p>لا توجد مكاتب مسجلة مطابقة للتصفية</p>
                </td>
              </tr>
            } @else {
              @for (tenant of tenants(); track tenant.id) {
                <tr>
                  <td>
                    <div class="tenant-name">{{ tenant.name }}</div>
                    <div class="tenant-id ltr">#{{ tenant.id.substring(0, 8) }}</div>
                  </td>
                  <td><span class="slug-pill ltr">{{ tenant.slug }}</span></td>
                  <td>{{ tenant.usersCount }}</td>
                  <td>{{ tenant.propertiesCount }}</td>
                  <td>
                    <span class="badge" [ngClass]="tenant.isActive ? 'badge-success' : 'badge-danger'">
                      {{ tenant.isActive ? i18n.t('tenants.active') : i18n.t('tenants.suspended') }}
                    </span>
                  </td>
                  <td>{{ tenant.createdAt | date:'mediumDate' }}</td>
                  <td>
                    <div class="actions-cell">
                      <button
                        type="button"
                        class="btn btn-outline btn-sm touch-btn"
                        [disabled]="togglingTenantId() === tenant.id"
                        (click)="toggleTenantActive(tenant)"
                      >
                        {{ tenant.isActive ? '⛔ ' + i18n.t('tenants.suspend') : '✅ ' + i18n.t('tenants.activate') }}
                      </button>
                      <button
                        type="button"
                        class="btn btn-secondary btn-sm touch-btn"
                        (click)="openCreateAdminModal(tenant)"
                      >
                        + {{ i18n.t('tenants.createAdmin') }}
                      </button>
                    </div>
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>

      <!-- Mobile Cards -->
      <div class="mobile-cards">
        @for (tenant of tenants(); track tenant.id) {
          <div class="card mobile-tenant-card">
            <div class="mobile-card-head">
              <div>
                <div class="tenant-name">{{ tenant.name }}</div>
                <div class="slug-pill ltr">{{ tenant.slug }}</div>
              </div>
              <span class="badge" [ngClass]="tenant.isActive ? 'badge-success' : 'badge-danger'">
                {{ tenant.isActive ? i18n.t('tenants.active') : i18n.t('tenants.suspended') }}
              </span>
            </div>
            <div class="mobile-card-stats">
              <span>المستخدمون: <strong>{{ tenant.usersCount }}</strong></span>
              <span>العقارات: <strong>{{ tenant.propertiesCount }}</strong></span>
            </div>
            <div class="mobile-card-actions">
              <button
                type="button"
                class="btn btn-outline touch-btn flex-1"
                [disabled]="togglingTenantId() === tenant.id"
                (click)="toggleTenantActive(tenant)"
              >
                {{ tenant.isActive ? '⛔ ' + i18n.t('tenants.suspend') : '✅ ' + i18n.t('tenants.activate') }}
              </button>
              <button
                type="button"
                class="btn btn-secondary touch-btn flex-1"
                (click)="openCreateAdminModal(tenant)"
              >
                + {{ i18n.t('tenants.createAdmin') }}
              </button>
            </div>
          </div>
        }
      </div>

      <!-- Pagination -->
      <div class="pagination-bar card">
        <div class="page-info">
          إظهار {{ tenants().length }} من إجمالي {{ totalCount() }} مكتب (صفحة {{ currentPage }} من {{ totalPages() || 1 }})
        </div>
        <div class="page-nav">
          <button
            type="button"
            class="btn btn-outline btn-sm touch-btn"
            [disabled]="currentPage <= 1 || isLoading()"
            (click)="onPageChange(currentPage - 1)"
          >
            السابق
          </button>
          <span>{{ currentPage }}</span>
          <button
            type="button"
            class="btn btn-outline btn-sm touch-btn"
            [disabled]="currentPage >= totalPages() || isLoading()"
            (click)="onPageChange(currentPage + 1)"
          >
            التالي
          </button>
        </div>
      </div>

      <!-- CREATE TENANT MODAL -->
      @if (showCreateTenantModal()) {
        <div class="modal-mask" (click)="closeCreateTenantModal()">
          <div class="modal-box" (click)="$event.stopPropagation()">
            <div class="box-head">
              <div>
                <h2>{{ i18n.t('tenants.createTenant') }}</h2>
                <p class="sub-head">إنشاء مكتب جديد مع إعدادات افتراضية وحساب المدير الأول</p>
              </div>
              <button type="button" class="close-x" (click)="closeCreateTenantModal()">✕</button>
            </div>

            @if (createTenantError()) {
              <div class="err-box" data-testid="create-tenant-error">⚠️ {{ createTenantError() }}</div>
            }

            <form (ngSubmit)="submitCreateTenant()" class="modal-form">
              <div class="form-row">
                <label>اسم المكتب *</label>
                <input
                  type="text"
                  [(ngModel)]="newTenant.name"
                  name="name"
                  class="input-control"
                  maxlength="200"
                  required
                  placeholder="مثال: شركة النيل العقارية"
                />
              </div>

              <div class="form-row">
                <label>المعرّف الفريد (Slug) *</label>
                <input
                  type="text"
                  [(ngModel)]="newTenant.slug"
                  name="slug"
                  class="input-control ltr"
                  maxlength="80"
                  required
                  placeholder="nile-realty"
                />
                <small class="hint-txt">أحرف إنجليزية صغيرة وأرقام وشرطات فقط (3-80 حرفاً)</small>
              </div>

              <hr class="divider" />

              <div class="form-row">
                <label>اسم مدير المكتب *</label>
                <input
                  type="text"
                  [(ngModel)]="newTenant.adminFullName"
                  name="adminFullName"
                  class="input-control"
                  maxlength="200"
                  required
                />
              </div>

              <div class="form-row">
                <label>البريد الإلكتروني للمدير *</label>
                <input
                  type="email"
                  [(ngModel)]="newTenant.adminEmail"
                  name="adminEmail"
                  class="input-control ltr"
                  maxlength="256"
                  required
                />
              </div>

              <div class="form-row">
                <label>هاتف المكتب *</label>
                <input
                  type="tel"
                  [(ngModel)]="newTenant.adminOfficePhone"
                  name="adminOfficePhone"
                  class="input-control ltr"
                  placeholder="+201000000000"
                  required
                />
              </div>

              <div class="form-row">
                <label>كلمة المرور *</label>
                <input
                  type="password"
                  [(ngModel)]="newTenant.adminPassword"
                  name="adminPassword"
                  class="input-control ltr"
                  minlength="8"
                  required
                />
              </div>

              <div class="box-foot">
                <button type="button" class="btn btn-secondary touch-btn" (click)="closeCreateTenantModal()">إلغاء</button>
                <button type="submit" class="btn btn-primary touch-btn" [disabled]="isSubmittingTenant()">
                  {{ isSubmittingTenant() ? 'جاري الإنشاء...' : 'إنشاء المكتب والمدير' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      <!-- CREATE ADDITIONAL ADMIN MODAL -->
      @if (adminTargetTenant(); as target) {
        <div class="modal-mask" (click)="closeCreateAdminModal()">
          <div class="modal-box" (click)="$event.stopPropagation()">
            <div class="box-head">
              <div>
                <h2>{{ i18n.t('tenants.createAdmin') }}</h2>
                <p class="sub-head">{{ target.name }} ({{ target.slug }})</p>
              </div>
              <button type="button" class="close-x" (click)="closeCreateAdminModal()">✕</button>
            </div>

            @if (createAdminError()) {
              <div class="err-box" data-testid="create-admin-error">⚠️ {{ createAdminError() }}</div>
            }

            <form (ngSubmit)="submitCreateAdmin()" class="modal-form">
              <div class="form-row">
                <label>الاسم الكامل *</label>
                <input
                  type="text"
                  [(ngModel)]="newAdmin.fullName"
                  name="fullName"
                  class="input-control"
                  maxlength="200"
                  required
                />
              </div>

              <div class="form-row">
                <label>البريد الإلكتروني *</label>
                <input
                  type="email"
                  [(ngModel)]="newAdmin.email"
                  name="email"
                  class="input-control ltr"
                  maxlength="256"
                  required
                />
              </div>

              <div class="form-row">
                <label>هاتف المكتب *</label>
                <input
                  type="tel"
                  [(ngModel)]="newAdmin.officePhone"
                  name="officePhone"
                  class="input-control ltr"
                  required
                />
              </div>

              <div class="form-row">
                <label>كلمة المرور *</label>
                <input
                  type="password"
                  [(ngModel)]="newAdmin.password"
                  name="password"
                  class="input-control ltr"
                  minlength="8"
                  required
                />
              </div>

              <div class="box-foot">
                <button type="button" class="btn btn-secondary touch-btn" (click)="closeCreateAdminModal()">إلغاء</button>
                <button type="submit" class="btn btn-primary touch-btn" [disabled]="isSubmittingAdmin()">
                  {{ isSubmittingAdmin() ? 'جاري الإضافة...' : 'إنشاء مدير المكتب' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      @if (toastMessage()) {
        <div class="toast" [ngClass]="toastType()">{{ toastMessage() }}</div>
      }
    </div>
  `,
  styles: [`
    .tenants-page { display: flex; flex-direction: column; gap: 1rem; }
    .page-header { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; h1 { font-size: 1.45rem; margin: 0; } }
    .title-row { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
    .superadmin-badge { font-size: 0.72rem; background: rgba(14,165,233,0.15); color: #38bdf8; border: 1px solid rgba(14,165,233,0.35); padding: 0.15rem 0.55rem; border-radius: 9999px; font-weight: 700; }
    .subtitle { font-size: 0.84rem; color: var(--text-muted); margin: 0.25rem 0 0; }
    .kpis-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.85rem; }
    .kpi-card { display: flex; flex-direction: column; gap: 0.35rem; }
    .kpi-label { font-size: 0.75rem; color: var(--text-muted); font-weight: 600; }
    .kpi-value { font-size: 1.5rem; font-weight: 800; }
    .toolbar { display: flex; gap: 0.75rem; flex-wrap: wrap; }
    .filter-ctrl { max-width: 220px; }
    .tenant-name { font-weight: 700; color: var(--text-main); }
    .tenant-id { font-size: 0.72rem; color: var(--text-muted); font-family: monospace; }
    .slug-pill { display: inline-block; font-family: 'JetBrains Mono', monospace; font-size: 0.78rem; color: #38bdf8; background: rgba(14,165,233,0.12); padding: 0.15rem 0.45rem; border-radius: 0.3rem; }
    .actions-cell { display: flex; gap: 0.4rem; flex-wrap: wrap; }
    .touch-btn { min-height: 44px; }
    .mobile-cards { display: none; flex-direction: column; gap: 0.75rem; }
    .mobile-tenant-card { display: flex; flex-direction: column; gap: 0.75rem; }
    .mobile-card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; }
    .mobile-card-stats { display: flex; gap: 1.25rem; font-size: 0.84rem; color: var(--text-muted); }
    .mobile-card-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .flex-1 { flex: 1; }
    .pagination-bar { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; font-size: 0.82rem; }
    .page-nav { display: flex; align-items: center; gap: 0.65rem; }
    .modal-mask { position: fixed; inset: 0; background: rgba(0,0,0,0.75); display: flex; align-items: center; justify-content: center; z-index: 1000; padding: 1rem; }
    .modal-box { width: 100%; max-width: 480px; background: #162032; border: 1px solid var(--border-color); border-radius: 0.75rem; display: flex; flex-direction: column; max-height: 92vh; overflow-y: auto; }
    .box-head { padding: 1rem 1.25rem; border-bottom: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center; h2 { font-size: 1.1rem; margin: 0; } }
    .box-foot { padding: 0.75rem 1.25rem; border-top: 1px solid var(--border-color); display: flex; justify-content: flex-end; gap: 0.5rem; }
    .modal-form { display: flex; flex-direction: column; gap: 0.85rem; padding: 1.25rem; }
    .form-row { display: flex; flex-direction: column; gap: 0.25rem; label { font-size: 0.76rem; color: var(--text-muted); font-weight: 600; } }
    .divider { border: none; border-top: 1px solid var(--border-color); margin: 0.25rem 0; }
    .toast { position: fixed; bottom: 1.5rem; left: 50%; transform: translateX(-50%); padding: 0.65rem 1.25rem; border-radius: 0.5rem; font-weight: 700; z-index: 2000; &.success { background: #10b981; color: #fff; } &.error { background: #ef4444; color: #fff; } }
    .ltr { direction: ltr; text-align: left; }
    .text-center { text-align: center; }
    .py-5 { padding: 1.5rem 0; }
    @media (max-width: 768px) {
      .desktop-only { display: none; }
      .mobile-cards { display: flex; }
    }
  `]
})
export class AdminTenantsComponent implements OnInit {
  private readonly tenantsService = inject(TenantsService);
  readonly i18n = inject(I18nService);

  readonly tenants = signal<TenantSummaryDto[]>([]);
  readonly isLoading = signal(false);
  readonly totalCount = signal(0);
  readonly totalPages = signal(1);

  readonly activeOnPageCount = computed(() => this.tenants().filter((t) => t.isActive).length);
  readonly suspendedOnPageCount = computed(() => this.tenants().filter((t) => !t.isActive).length);

  selectedActiveFilter = '';
  currentPage = 1;
  pageSize = 20;

  readonly togglingTenantId = signal<string | null>(null);

  readonly showCreateTenantModal = signal(false);
  readonly isSubmittingTenant = signal(false);
  readonly createTenantError = signal<string | null>(null);
  newTenant: CreateTenantRequest = this.emptyTenantForm();

  readonly adminTargetTenant = signal<TenantSummaryDto | null>(null);
  readonly isSubmittingAdmin = signal(false);
  readonly createAdminError = signal<string | null>(null);
  newAdmin: CreateTenantAdminRequest = this.emptyAdminForm();

  readonly toastMessage = signal<string | null>(null);
  readonly toastType = signal<'success' | 'error'>('success');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    this.loadTenants();
  }

  loadTenants(): void {
    this.isLoading.set(true);
    const isActive =
      this.selectedActiveFilter === '' ? undefined : this.selectedActiveFilter === 'true';

    this.tenantsService
      .getTenants({ page: this.currentPage, pageSize: this.pageSize, isActive })
      .subscribe({
        next: (res) => {
          this.tenants.set(res.items || []);
          this.totalCount.set(res.totalCount || 0);
          this.totalPages.set(res.totalPages || 1);
          this.isLoading.set(false);
        },
        error: (err) => {
          this.isLoading.set(false);
          this.showToast(extractApiErrorMessage(err, 'تعذر تحميل قائمة المكاتب'), 'error');
        }
      });
  }

  onFilterChange(): void {
    this.currentPage = 1;
    this.loadTenants();
  }

  onPageChange(nextPage: number): void {
    if (nextPage < 1 || nextPage > this.totalPages()) return;
    this.currentPage = nextPage;
    this.loadTenants();
  }

  toggleTenantActive(tenant: TenantSummaryDto): void {
    const nextState = !tenant.isActive;
    this.togglingTenantId.set(tenant.id);

    this.tenantsService.patchTenant(tenant.id, { isActive: nextState }).subscribe({
      next: () => {
        this.togglingTenantId.set(null);
        this.tenants.update((list) =>
          list.map((t) => (t.id === tenant.id ? { ...t, isActive: nextState } : t))
        );
        this.showToast(
          nextState
            ? `تم تفعيل مكتب "${tenant.name}" بنجاح.`
            : `تم إيقاف مكتب "${tenant.name}" وإبطال جميع جلسات التحديث النشطة.`,
          'success'
        );
      },
      error: (err) => {
        this.togglingTenantId.set(null);
        this.showToast(extractApiErrorMessage(err, 'تعذر تحديث حالة المكتب'), 'error');
      }
    });
  }

  openCreateTenantModal(): void {
    this.newTenant = this.emptyTenantForm();
    this.createTenantError.set(null);
    this.showCreateTenantModal.set(true);
  }

  closeCreateTenantModal(): void {
    this.showCreateTenantModal.set(false);
    this.createTenantError.set(null);
  }

  submitCreateTenant(): void {
    const name = this.newTenant.name.trim();
    const slug = this.newTenant.slug.trim().toLowerCase();
    const adminFullName = this.newTenant.adminFullName.trim();
    const adminEmail = this.newTenant.adminEmail.trim();
    const adminPassword = this.newTenant.adminPassword;
    const adminOfficePhone = this.newTenant.adminOfficePhone.trim();

    if (!name || !slug || !adminFullName || !adminEmail || !adminPassword || !adminOfficePhone) {
      this.createTenantError.set('يرجى ملء جميع الحقول المطلوبة.');
      return;
    }

    if (!SLUG_REGEX.test(slug)) {
      this.createTenantError.set('المعرّف (Slug) يجب أن يحتوي على 3-80 حرفاً إنجليزياً صغيراً أو أرقاماً أو شرطات.');
      return;
    }

    if (adminPassword.length < 8) {
      this.createTenantError.set('كلمة مرور المدير يجب أن لا تقل عن 8 أحرف.');
      return;
    }

    this.isSubmittingTenant.set(true);
    this.createTenantError.set(null);

    this.tenantsService
      .createTenant({
        name,
        slug,
        adminFullName,
        adminEmail,
        adminPassword,
        adminOfficePhone
      })
      .subscribe({
        next: () => {
          this.isSubmittingTenant.set(false);
          this.closeCreateTenantModal();
          this.showToast('تم إنشاء المكتب وحساب المدير بنجاح!', 'success');
          this.loadTenants();
        },
        error: (err) => {
          this.isSubmittingTenant.set(false);
          if (err?.status === 409) {
            this.createTenantError.set(
              extractApiErrorMessage(err, 'المعرّف (Slug) أو البريد الإلكتروني مسجل مسبقاً.')
            );
          } else {
            this.createTenantError.set(extractApiErrorMessage(err, 'تعذر إنشاء المكتب'));
          }
        }
      });
  }

  openCreateAdminModal(tenant: TenantSummaryDto): void {
    this.adminTargetTenant.set(tenant);
    this.newAdmin = this.emptyAdminForm();
    this.createAdminError.set(null);
  }

  closeCreateAdminModal(): void {
    this.adminTargetTenant.set(null);
    this.createAdminError.set(null);
  }

  submitCreateAdmin(): void {
    const tenant = this.adminTargetTenant();
    if (!tenant) return;

    const fullName = this.newAdmin.fullName.trim();
    const email = this.newAdmin.email.trim();
    const password = this.newAdmin.password;
    const officePhone = this.newAdmin.officePhone.trim();

    if (!fullName || !email || !password || !officePhone) {
      this.createAdminError.set('يرجى ملء جميع الحقول المطلوبة.');
      return;
    }

    if (password.length < 8) {
      this.createAdminError.set('كلمة المرور يجب أن لا تقل عن 8 أحرف.');
      return;
    }

    this.isSubmittingAdmin.set(true);
    this.createAdminError.set(null);

    this.tenantsService
      .createTenantAdmin(tenant.id, {
        fullName,
        email,
        password,
        officePhone
      })
      .subscribe({
        next: () => {
          this.isSubmittingAdmin.set(false);
          this.closeCreateAdminModal();
          this.showToast('تم إضافة مدير المكتب بنجاح!', 'success');
          this.loadTenants();
        },
        error: (err) => {
          this.isSubmittingAdmin.set(false);
          if (err?.status === 409) {
            this.createAdminError.set(
              extractApiErrorMessage(err, 'البريد الإلكتروني مستخدم بالفعل.')
            );
          } else {
            this.createAdminError.set(extractApiErrorMessage(err, 'تعذر إضافة مدير المكتب'));
          }
        }
      });
  }

  private emptyTenantForm(): CreateTenantRequest {
    return {
      name: '',
      slug: '',
      adminFullName: '',
      adminEmail: '',
      adminPassword: '',
      adminOfficePhone: ''
    };
  }

  private emptyAdminForm(): CreateTenantAdminRequest {
    return {
      fullName: '',
      email: '',
      password: '',
      officePhone: ''
    };
  }

  showToast(message: string, type: 'success' | 'error' = 'success'): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastMessage.set(message);
    this.toastType.set(type);
    this.toastTimer = setTimeout(() => this.toastMessage.set(null), 4000);
  }
}
