import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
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
import { RevealOnScrollDirective, TextLineRevealDirective } from '../../shared/motion';

const SLUG_REGEX = /^[a-z0-9-]{3,80}$/;

@Component({
  selector: 'app-admin-tenants',
  standalone: true,
  imports: [CommonModule, FormsModule, RevealOnScrollDirective, TextLineRevealDirective],
  host: { '(document:keydown.escape)': 'onEscapeKey()' },
  template: `
    <div class="tn-page stk" [attr.dir]="i18n.dir()">
      <!-- Editorial Header -->
      <header class="tn-hero">
        <div class="stk tight min-0">
          <div class="tn-eyebrow type-eyebrow fx" appRevealOnScroll [revealStaggerIndex]="0">
            <span class="dot is-super" aria-hidden="true"></span>
            <span>{{ i18n.isRtl() ? 'إدارة المنصة' : 'PLATFORM CONTROL' }}</span>
            <span class="sep" aria-hidden="true">·</span>
            <span class="ltr">MULTI-TENANT SAAS</span>
          </div>

          <div class="fx title-row">
            <h1 class="tn-title type-h2" appTextLineReveal [revealStaggerIndex]="1">
              <span class="re-text-reveal__line">{{ i18n.t('tenants.title') }}</span>
            </h1>
            <span class="tag tab is-count">{{ totalCount() }}</span>
            <span class="tag is-super">SuperAdmin</span>
          </div>

          <p class="muted tn-sub">
            {{ i18n.isRtl()
              ? 'إنشاء حسابات المكاتب العقارية وتفعيل أو إيقاف الاشتراكات وإضافة مدراء المكاتب.'
              : 'Provision real-estate office tenants, manage active subscriptions, and assign office administrators.' }}
          </p>
        </div>

        <button type="button" class="tn-cta bt" data-testid="open-create-tenant-btn" (click)="openCreateTenantModal()">
          <span class="cta-dot" aria-hidden="true"></span>
          <span>+ {{ i18n.t('tenants.createTenant') }}</span>
          <svg class="ico-sm ref-dir-flip" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
        </button>
      </header>

      <!-- KPI Bento Strip -->
      <section class="kpis-grid" appRevealOnScroll [revealStaggerIndex]="1">
        <div class="tn-card kpi">
          <span class="kpi-lbl">{{ i18n.isRtl() ? 'إجمالي المكاتب' : 'TOTAL TENANTS' }}</span>
          <strong class="kpi-val tab">{{ totalCount() }}</strong>
        </div>
        <div class="tn-card kpi">
          <span class="kpi-lbl">{{ i18n.isRtl() ? 'المكاتب النشطة (الصفحة الحالية)' : 'ACTIVE (THIS PAGE)' }}</span>
          <strong class="kpi-val tab txt-ok">{{ activeOnPageCount() }}</strong>
        </div>
        <div class="tn-card kpi">
          <span class="kpi-lbl">{{ i18n.isRtl() ? 'المكاتب الموقوفة (الصفحة الحالية)' : 'SUSPENDED (THIS PAGE)' }}</span>
          <strong class="kpi-val tab txt-bad">{{ suspendedOnPageCount() }}</strong>
        </div>
      </section>

      <!-- Filter Toolbar -->
      <section class="tn-card toolbar fx">
        <select [(ngModel)]="selectedActiveFilter" (ngModelChange)="onFilterChange()" class="tn-in tn-sel" [attr.aria-label]="i18n.isRtl() ? 'تصفية الحالة' : 'Status filter'">
          <option value="">{{ i18n.isRtl() ? 'جميع المكاتب' : 'All Tenants' }}</option>
          <option value="true">{{ i18n.isRtl() ? 'النشطة فقط' : 'Active Only' }}</option>
          <option value="false">{{ i18n.isRtl() ? 'الموقوفة فقط' : 'Suspended Only' }}</option>
        </select>

        <select [(ngModel)]="pageSize" (ngModelChange)="onFilterChange()" class="tn-in tn-sel sz-sel" [attr.aria-label]="i18n.isRtl() ? 'حجم الصفحة' : 'Page size'">
          <option [ngValue]="10">{{ i18n.isRtl() ? '10 / صفحة' : '10 / page' }}</option>
          <option [ngValue]="20">{{ i18n.isRtl() ? '20 / صفحة' : '20 / page' }}</option>
          <option [ngValue]="50">{{ i18n.isRtl() ? '50 / صفحة' : '50 / page' }}</option>
        </select>

        @if (selectedActiveFilter !== '') {
          <button type="button" class="tn-btn bt sm" (click)="selectedActiveFilter = ''; onFilterChange()">
            <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8m0 0V3m0 5h5" /></svg>
            <span>{{ i18n.isRtl() ? 'إعادة ضبط' : 'Reset' }}</span>
          </button>
        }
      </section>

      <!-- Data Container: Desktop Table + Mobile Cards -->
      <section class="tn-card data-shell">
        @if (isLoading()) {
          <div class="skel-list stk" aria-busy="true">
            <div class="skel-row"></div><div class="skel-row"></div><div class="skel-row"></div><div class="skel-row"></div>
          </div>
        } @else if (tenants().length === 0) {
          <div class="empty stk">
            <span class="ico-frame" aria-hidden="true">
              <svg class="ico-lg" viewBox="0 0 24 24"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4M9 9h.01M15 9h.01M9 13h.01M15 13h.01" /></svg>
            </span>
            <h3>{{ i18n.isRtl() ? 'لا توجد مكاتب مطابقة للتصفية' : 'No matching tenants found' }}</h3>
            <p class="muted sm">{{ i18n.isRtl() ? 'عدّل التصفية أو أضف مكتباً عقارياً جديداً إلى المنصة.' : 'Adjust your filter or provision a new real-estate office tenant.' }}</p>
            <button type="button" class="tn-cta bt sm" (click)="openCreateTenantModal()">+ {{ i18n.t('tenants.createTenant') }}</button>
          </div>
        } @else {
          <!-- Desktop Table -->
          <div class="tn-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{{ i18n.t('tenants.officeName') }}</th>
                  <th>{{ i18n.t('tenants.slug') }}</th>
                  <th>{{ i18n.isRtl() ? 'المستخدمون' : 'Users' }}</th>
                  <th>{{ i18n.isRtl() ? 'العقارات' : 'Properties' }}</th>
                  <th>{{ i18n.isRtl() ? 'الحالة' : 'Status' }}</th>
                  <th>{{ i18n.isRtl() ? 'تاريخ الإنشاء' : 'Created' }}</th>
                  <th>{{ i18n.isRtl() ? 'الإجراءات' : 'Actions' }}</th>
                </tr>
              </thead>
              <tbody>
                @for (tenant of tenants(); track tenant.id) {
                  <tr class="tn-row">
                    <td>
                      <div class="fx t-cell">
                        <span class="avatar" [class.is-bad]="!tenant.isActive">{{ getInitials(tenant.name) }}</span>
                        <div class="stk tight min-0">
                          <span class="t-name" dir="auto">{{ tenant.name }}</span>
                          <span class="t-id ltr mono tab">#{{ tenant.id.substring(0, 8) }}</span>
                        </div>
                      </div>
                    </td>
                    <td><span class="slug-pill ltr mono iso">{{ tenant.slug }}</span></td>
                    <td><span class="tab count-num">{{ tenant.usersCount }}</span></td>
                    <td><span class="tab count-num">{{ tenant.propertiesCount }}</span></td>
                    <td>
                      <span class="tag" [class.is-ok]="tenant.isActive" [class.is-bad]="!tenant.isActive">
                        <span class="st-dot" aria-hidden="true"></span>
                        <span>{{ tenant.isActive ? i18n.t('tenants.active') : i18n.t('tenants.suspended') }}</span>
                      </span>
                    </td>
                    <td><span class="muted sm tab">{{ tenant.createdAt | date:'mediumDate' }}</span></td>
                    <td>
                      <div class="fx acts">
                        <button
                          type="button"
                          class="tn-btn bt sm"
                          data-testid="provision-admin-btn"
                          (click)="openCreateAdminModal(tenant)"
                        >
                          <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm10-3v6m-3-3h6" /></svg>
                          <span>{{ i18n.t('tenants.createAdmin') }}</span>
                        </button>
                        <button
                          type="button"
                          class="tn-btn bt sm"
                          data-testid="toggle-tenant-btn"
                          [class.is-danger]="tenant.isActive"
                          [class.is-enable]="!tenant.isActive"
                          [disabled]="togglingTenantId() === tenant.id"
                          [title]="tenant.isActive
                            ? (i18n.isRtl() ? 'إيقاف المكتب وإلغاء جلسات الدخول فوراً' : 'Suspend tenant and revoke active sessions')
                            : (i18n.isRtl() ? 'إعادة تفعيل المكتب' : 'Reactivate tenant')"
                          (click)="toggleTenantActive(tenant)"
                        >
                          <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true">
                            @if (tenant.isActive) { <path d="M18.36 6.64a9 9 0 1 1-12.73 0M12 2v10" /> } @else { <path d="M20 6 9 17l-5-5" /> }
                          </svg>
                          <span>{{ tenant.isActive ? i18n.t('tenants.suspend') : i18n.t('tenants.activate') }}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <!-- Mobile Stacked Cards -->
          <div class="tn-cards stk">
            @for (tenant of tenants(); track tenant.id) {
              <article class="m-card stk">
                <div class="fx m-head">
                  <div class="fx t-cell min-0">
                    <span class="avatar" [class.is-bad]="!tenant.isActive">{{ getInitials(tenant.name) }}</span>
                    <div class="stk tight min-0">
                      <strong class="t-name" dir="auto">{{ tenant.name }}</strong>
                      <span class="slug-pill ltr mono iso">{{ tenant.slug }}</span>
                    </div>
                  </div>
                  <span class="tag" [class.is-ok]="tenant.isActive" [class.is-bad]="!tenant.isActive">
                    <span class="st-dot" aria-hidden="true"></span>
                    <span>{{ tenant.isActive ? i18n.t('tenants.active') : i18n.t('tenants.suspended') }}</span>
                  </span>
                </div>

                <div class="m-stats">
                  <div class="st-cell">
                    <span class="muted xs">{{ i18n.isRtl() ? 'المستخدمون' : 'Users' }}</span>
                    <strong class="tab">{{ tenant.usersCount }}</strong>
                  </div>
                  <div class="st-cell">
                    <span class="muted xs">{{ i18n.isRtl() ? 'العقارات' : 'Properties' }}</span>
                    <strong class="tab">{{ tenant.propertiesCount }}</strong>
                  </div>
                  <div class="st-cell">
                    <span class="muted xs">{{ i18n.isRtl() ? 'الإنشاء' : 'Created' }}</span>
                    <strong class="tab sm">{{ tenant.createdAt | date:'mediumDate' }}</strong>
                  </div>
                </div>

                <div class="fx m-acts">
                  <button type="button" class="tn-btn bt sm flex-1" (click)="openCreateAdminModal(tenant)">
                    <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm10-3v6m-3-3h6" /></svg>
                    <span>{{ i18n.t('tenants.createAdmin') }}</span>
                  </button>
                  <button
                    type="button"
                    class="tn-btn bt sm flex-1"
                    [class.is-danger]="tenant.isActive"
                    [class.is-enable]="!tenant.isActive"
                    [disabled]="togglingTenantId() === tenant.id"
                    (click)="toggleTenantActive(tenant)"
                  >
                    <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true">
                      @if (tenant.isActive) { <path d="M18.36 6.64a9 9 0 1 1-12.73 0M12 2v10" /> } @else { <path d="M20 6 9 17l-5-5" /> }
                    </svg>
                    <span>{{ tenant.isActive ? i18n.t('tenants.suspend') : i18n.t('tenants.activate') }}</span>
                  </button>
                </div>
              </article>
            }
          </div>
        }

        <!-- Pagination Bar -->
        <footer class="pg-bar fx">
          <span class="muted sm tab">
            {{ i18n.isRtl()
              ? 'عرض ' + tenants().length + ' من ' + totalCount() + ' مكتب · صفحة ' + currentPage + ' من ' + (totalPages() || 1)
              : 'Showing ' + tenants().length + ' of ' + totalCount() + ' tenants · Page ' + currentPage + ' of ' + (totalPages() || 1) }}
          </span>
          <div class="fx pg-nav">
            <button type="button" class="tn-btn bt sm" [disabled]="currentPage <= 1 || isLoading()" (click)="onPageChange(currentPage - 1)">
              {{ i18n.isRtl() ? 'السابق' : 'Previous' }}
            </button>
            <span class="pg-num tab">{{ currentPage }}</span>
            <button type="button" class="tn-btn bt sm" [disabled]="currentPage >= totalPages() || isLoading()" (click)="onPageChange(currentPage + 1)">
              {{ i18n.isRtl() ? 'التالي' : 'Next' }}
            </button>
          </div>
        </footer>
      </section>

      <!-- Create Tenant Modal -->
      @if (showCreateTenantModal()) {
        <div class="tn-mask" (click)="!isSubmittingTenant() && closeCreateTenantModal()">
          <div class="tn-modal" data-testid="create-tenant-modal" (click)="$event.stopPropagation()">
            <div class="m-head-bar fx">
              <div class="stk tight">
                <h2>{{ i18n.t('tenants.createTenant') }}</h2>
                <p class="muted sm">{{ i18n.isRtl() ? 'إنشاء مكتب جديد مع إعدادات افتراضية وحساب المدير الأول.' : 'Provision a new office tenant and its initial administrator account.' }}</p>
              </div>
              <button type="button" class="close-sm" [disabled]="isSubmittingTenant()" (click)="closeCreateTenantModal()" [attr.aria-label]="i18n.isRtl() ? 'إغلاق' : 'Close'">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>

            <form (ngSubmit)="submitCreateTenant()" class="modal-form stk">
              <div class="modal-body stk">
                @if (createTenantError()) {
                  <div class="err-box fx" data-testid="create-tenant-error" role="alert">
                    <svg class="ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" /></svg>
                    <span>{{ createTenantError() }}</span>
                  </div>
                }

                <div class="field stk tight">
                  <label>{{ i18n.isRtl() ? 'اسم المكتب *' : 'Office Name *' }}</label>
                  <input type="text" dir="auto" [(ngModel)]="newTenant.name" name="name" class="tn-in" maxlength="200" required [placeholder]="i18n.isRtl() ? 'مثال: شركة النيل العقارية' : 'e.g. Nile Developments'" />
                </div>

                <div class="field stk tight">
                  <label>{{ i18n.isRtl() ? 'المعرّف الفريد (Slug) *' : 'Unique URL Slug *' }}</label>
                  <input type="text" dir="ltr" [(ngModel)]="newTenant.slug" name="slug" class="tn-in ltr mono" maxlength="80" required placeholder="nile-realty" />
                  <small class="hint">{{ i18n.isRtl() ? 'أحرف إنجليزية صغيرة وأرقام وشرطات فقط (3-80 حرفاً)' : 'Lowercase letters, numbers, and hyphens only (3–80 chars)' }}</small>
                </div>

                <hr class="divider" />
                <span class="sec-kicker">{{ i18n.isRtl() ? 'بيانات مدير المكتب الأول' : 'FIRST OFFICE ADMINISTRATOR' }}</span>

                <div class="field stk tight">
                  <label>{{ i18n.isRtl() ? 'اسم مدير المكتب *' : 'Admin Full Name *' }}</label>
                  <input type="text" dir="auto" [(ngModel)]="newTenant.adminFullName" name="adminFullName" class="tn-in" maxlength="200" required />
                </div>

                <div class="grid-2">
                  <div class="field stk tight">
                    <label>{{ i18n.isRtl() ? 'البريد الإلكتروني *' : 'Admin Email *' }}</label>
                    <input type="email" dir="ltr" [(ngModel)]="newTenant.adminEmail" name="adminEmail" class="tn-in ltr mono" maxlength="256" required placeholder="admin@office.eg" />
                  </div>
                  <div class="field stk tight">
                    <label>{{ i18n.isRtl() ? 'هاتف المكتب *' : 'Office Phone *' }}</label>
                    <input type="tel" dir="ltr" [(ngModel)]="newTenant.adminOfficePhone" name="adminOfficePhone" class="tn-in ltr mono tab" placeholder="+201000000000" required />
                  </div>
                </div>

                <div class="field stk tight">
                  <label>{{ i18n.isRtl() ? 'كلمة المرور *' : 'Password *' }}</label>
                  <input type="password" dir="ltr" [(ngModel)]="newTenant.adminPassword" name="adminPassword" class="tn-in ltr mono" minlength="8" required />
                  <small class="hint">{{ i18n.isRtl() ? '8 أحرف على الأقل' : 'Minimum 8 characters' }}</small>
                </div>
              </div>

              <div class="m-foot-bar fx">
                <button type="button" class="tn-btn bt" [disabled]="isSubmittingTenant()" (click)="closeCreateTenantModal()">{{ i18n.isRtl() ? 'إلغاء' : 'Cancel' }}</button>
                <button type="submit" class="tn-cta bt sm" data-testid="submit-create-tenant-btn" [disabled]="isSubmittingTenant()">
                  {{ isSubmittingTenant()
                    ? (i18n.isRtl() ? 'جاري الإنشاء...' : 'Creating...')
                    : (i18n.isRtl() ? 'إنشاء المكتب والمدير' : 'Create Tenant & Admin') }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      <!-- Provision Tenant Admin Modal -->
      @if (adminTargetTenant(); as target) {
        <div class="tn-mask" (click)="!isSubmittingAdmin() && closeCreateAdminModal()">
          <div class="tn-modal sm-modal" data-testid="create-admin-modal" (click)="$event.stopPropagation()">
            <div class="m-head-bar fx">
              <h2>{{ i18n.t('tenants.createAdmin') }}</h2>
              <button type="button" class="close-sm" [disabled]="isSubmittingAdmin()" (click)="closeCreateAdminModal()" [attr.aria-label]="i18n.isRtl() ? 'إغلاق' : 'Close'">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>

            <form (ngSubmit)="submitCreateAdmin()" class="modal-form stk">
              <div class="modal-body stk">
                <div class="target-card fx">
                  <span class="avatar">{{ getInitials(target.name) }}</span>
                  <div class="stk tight min-0">
                    <strong class="t-name" dir="auto">{{ target.name }}</strong>
                    <span class="slug-pill ltr mono iso">{{ target.slug }}</span>
                  </div>
                </div>

                @if (createAdminError()) {
                  <div class="err-box fx" data-testid="create-admin-error" role="alert">
                    <svg class="ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" /></svg>
                    <span>{{ createAdminError() }}</span>
                  </div>
                }

                <div class="field stk tight">
                  <label>{{ i18n.isRtl() ? 'الاسم الكامل *' : 'Full Name *' }}</label>
                  <input type="text" dir="auto" [(ngModel)]="newAdmin.fullName" name="fullName" class="tn-in" maxlength="200" required />
                </div>

                <div class="field stk tight">
                  <label>{{ i18n.isRtl() ? 'البريد الإلكتروني *' : 'Email Address *' }}</label>
                  <input type="email" dir="ltr" [(ngModel)]="newAdmin.email" name="email" class="tn-in ltr mono" maxlength="256" required placeholder="admin@office.eg" />
                </div>

                <div class="field stk tight">
                  <label>{{ i18n.isRtl() ? 'هاتف المكتب *' : 'Office Phone *' }}</label>
                  <input type="tel" dir="ltr" [(ngModel)]="newAdmin.officePhone" name="officePhone" class="tn-in ltr mono tab" placeholder="+201000000000" required />
                </div>

                <div class="field stk tight">
                  <label>{{ i18n.isRtl() ? 'كلمة المرور *' : 'Password *' }}</label>
                  <input type="password" dir="ltr" [(ngModel)]="newAdmin.password" name="password" class="tn-in ltr mono" minlength="8" required />
                  <small class="hint">{{ i18n.isRtl() ? '8 أحرف على الأقل' : 'Minimum 8 characters' }}</small>
                </div>
              </div>

              <div class="m-foot-bar fx">
                <button type="button" class="tn-btn bt" [disabled]="isSubmittingAdmin()" (click)="closeCreateAdminModal()">{{ i18n.isRtl() ? 'إلغاء' : 'Cancel' }}</button>
                <button type="submit" class="tn-cta bt sm" data-testid="submit-create-admin-btn" [disabled]="isSubmittingAdmin()">
                  {{ isSubmittingAdmin()
                    ? (i18n.isRtl() ? 'جاري الإضافة...' : 'Provisioning...')
                    : (i18n.isRtl() ? 'إنشاء مدير المكتب' : 'Create Office Admin') }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      @if (toastMessage()) {
        <div class="tn-toast fx" data-testid="tenants-toast" [class.is-error]="toastType() === 'error'" role="status">
          <span class="dot" aria-hidden="true"></span>
          <span>{{ toastMessage() }}</span>
          <button type="button" class="close-sm" (click)="toastMessage.set(null)" [attr.aria-label]="i18n.isRtl() ? 'إغلاق' : 'Dismiss'">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { --l:#ffffff14; --lm:#ffffff1f; --o:#141312; --i:#1c1b19; --t:#eeeae3; --m:#a49d92; --g:#eeeae30f; --b:#eeeae329; --p:var(--ref-brand-primary); --a:var(--ref-brand-accent); display:block; font-family:var(--font-ref-stack); color:var(--t); }
    .stk { display:flex; flex-direction:column; gap:.9rem; &.tight { gap:.22rem; } }
    .fx { display:flex; align-items:center; gap:.55rem; flex-wrap:wrap; }
    .tn-page { gap:1.15rem; padding-bottom:1.25rem; }
    svg { fill:none; stroke:currentColor; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; flex-shrink:0; }
    .ico-sm { width:15px; height:15px; } .ico-xs { width:13px; height:13px; } .ico-lg { width:24px; height:24px; }
    .muted { color:var(--m); } .sm { font-size:.79rem; margin:0; } .xs { font-size:.7rem; } .hint { font-size:.72rem; color:var(--m); }
    .tab { font-variant-numeric:tabular-nums; } .mono { font-family:'JetBrains Mono',monospace; } .ltr { direction:ltr; text-align:left; } .iso { display:inline-block; unicode-bidi:isolate; } .min-0 { min-width:0; } .flex-1 { flex:1; }
    .dot { width:6px; height:6px; border-radius:50%; background:var(--p); flex-shrink:0; &.is-super { background:#f2a33a; } } .sep { opacity:.5; }
    .tn-hero { display:flex; align-items:flex-end; justify-content:space-between; flex-wrap:wrap; gap:1rem; padding-bottom:1.05rem; border-bottom:1px solid var(--l); }
    .tn-eyebrow { color:var(--m); }
    .tn-title { margin:0; font:300 clamp(1.8rem,1.3rem + 1.8vw,2.5rem)/1.2 var(--font-ref-stack); }
    .tn-sub { margin:0; font-size:.86rem; max-width:90ch; line-height:1.5; }
    .tn-card { background:var(--i); border:1px solid var(--l); border-radius:10px; }
    .kpis-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.85rem; }
    .kpi { padding:.95rem 1.15rem; display:flex; flex-direction:column; gap:.3rem; }
    .kpi-lbl { font-size:.72rem; font-weight:500; color:var(--m); }
    .kpi-val { font-size:1.75rem; font-weight:300; line-height:1.1; align-self:flex-start; }
    .txt-ok { color:#6ee7b7; } .txt-bad { color:#fca5a5; }
    .tag { display:inline-flex; align-items:center; gap:.35rem; padding:.22rem .62rem; border-radius:999px; font-size:.72rem; font-weight:500; white-space:nowrap; border:1px solid var(--lm); background:var(--g); color:#d8d1c5; &.is-super { background:#f2a33a1f; border-color:#f2a33a59; color:#fcd34d; } &.is-count { color:var(--t); } &.is-ok { background:#10b9811f; border-color:#10b98152; color:#6ee7b7; .st-dot { background:#10b981; } } &.is-bad { background:#ef44441f; border-color:#ef444452; color:#fca5a5; .st-dot { background:#ef4444; } } }
    .st-dot { width:6px; height:6px; border-radius:50%; }
    .bt { display:inline-flex; align-items:center; justify-content:center; gap:.42rem; border-radius:999px; font-weight:500; white-space:nowrap; cursor:pointer; transition:.4s ease,transform .45s var(--ease-tactile); &:disabled { opacity:.45; cursor:not-allowed; } }
    .tn-cta { padding:.66rem 1.25rem; background:var(--t); color:var(--i); font-size:.86rem; &:hover:not(:disabled) { background:#f7f4ef; transform:translateY(-1px); } &:hover .ico-sm { transform:translateX(3px); } &.sm { padding:.48rem 1rem; font-size:.8rem; } }
    :host-context([dir='rtl']) .tn-cta:hover .ico-sm { transform:scaleX(-1) translateX(3px); }
    .cta-dot { width:7px; height:7px; border-radius:50%; background:var(--p); }
    .tn-btn { padding:.54rem .98rem; background:var(--g); border:1px solid var(--lm); color:var(--t); font-size:.82rem; &:hover:not(:disabled) { background:#eeeae324; border-color:#eeeae347; transform:translateY(-1px); } &.sm { padding:.38rem .76rem; font-size:.75rem; } &.is-danger { border-color:#ef444459; color:#fca5a5; &:hover:not(:disabled) { background:#ef444424; border-color:#ef444480; } } &.is-enable { border-color:#10b98159; color:#6ee7b7; &:hover:not(:disabled) { background:#10b98124; border-color:#10b98180; } } }
    .toolbar { padding:.85rem 1rem; }
    .tn-in { width:100%; height:40px; padding:0 .85rem; border-radius:6px; border:1px solid var(--lm); background:var(--o); color:var(--t); font:inherit; font-size:.84rem; outline:none; transition:.4s ease; &:focus { border-color:#f2a33a; box-shadow:0 0 0 3px #f2a33a29; } option { background:var(--i); color:var(--t); } }
    .tn-sel { appearance:none; width:auto; min-width:155px; padding-inline-end:2rem; background:var(--o) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23a49d92' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right .65rem center / 12px; }
    :host-context([dir='rtl']) .tn-sel { background-position:left .65rem center; }
    .sz-sel { min-width:118px; }
    .data-shell { overflow:hidden; }
    .tn-table-wrap { overflow-x:auto; }
    table { width:100%; border-collapse:collapse; font-size:.84rem; }
    th { text-align:start; padding:.78rem 1rem; font-size:.72rem; font-weight:500; color:var(--m); border-bottom:1px solid var(--l); white-space:nowrap; }
    td { padding:.82rem 1rem; border-bottom:1px solid var(--l); vertical-align:middle; white-space:nowrap; }
    .tn-row { transition:background .4s ease; &:hover { background:#24221f; } &:last-child td { border-bottom:none; } }
    .t-cell { flex-wrap:nowrap; gap:.65rem; }
    .avatar { width:34px; height:34px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; font-size:.75rem; font-weight:600; flex-shrink:0; background:#10b9811f; border:1px solid #10b9814d; color:#6ee7b7; &.is-bad { background:#ef44441f; border-color:#ef44444d; color:#fca5a5; } }
    .t-name { font-weight:500; color:var(--t); font-size:.88rem; align-self:flex-start; } .t-id { font-size:.7rem; color:var(--m); align-self:flex-start; }
    .slug-pill { font-size:.74rem; color:#7dd3fc; background:#38bdf817; border:1px solid #38bdf838; padding:.14rem .5rem; border-radius:6px; align-self:flex-start; }
    .count-num { font-weight:500; color:var(--t); }
    .acts { flex-wrap:nowrap; gap:.4rem; }
    .tn-cards { display:none; padding:.9rem; }
    .m-card { padding:.95rem; border-radius:10px; background:var(--o); border:1px solid var(--l); gap:.75rem; }
    .m-head { justify-content:space-between; flex-wrap:nowrap; align-items:flex-start; }
    .m-stats { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.5rem; padding:.6rem .75rem; border-radius:8px; background:var(--i); border:1px solid var(--l); }
    .st-cell { display:flex; flex-direction:column; gap:.15rem; min-width:0; }
    .m-acts { gap:.45rem; }
    .empty { align-items:center; text-align:center; padding:3rem 1.5rem; h3 { margin:0; font-size:1.1rem; font-weight:500; } p { margin:0; max-width:44ch; } }
    .ico-frame { width:48px; height:48px; border-radius:12px; background:var(--o); border:1px solid var(--lm); color:var(--m); display:inline-flex; align-items:center; justify-content:center; }
    .pg-bar { justify-content:space-between; padding:.8rem 1rem; border-top:1px solid var(--l); background:var(--o); }
    .pg-num { min-width:28px; text-align:center; font-size:.8rem; color:var(--t); }
    .skel-list { padding:1rem; } .skel-row { height:46px; border-radius:8px; background:#eeeae312; }
    .tn-mask { position:fixed; inset:0; background:#0e0d0cc7; backdrop-filter:blur(8px); z-index:1000; display:flex; align-items:center; justify-content:center; padding:1rem; }
    .tn-modal { width:100%; max-width:520px; max-height:92vh; background:var(--i); border:1px solid var(--b); border-radius:12px; display:flex; flex-direction:column; overflow:hidden; &.sm-modal { max-width:460px; } }
    .modal-form { flex:1; min-height:0; gap:0; }
    .m-head-bar,.m-foot-bar { padding:.95rem 1.2rem; justify-content:space-between; h2 { margin:0; font-size:1.05rem; font-weight:500; } }
    .m-head-bar { border-bottom:1px solid var(--l); } .m-foot-bar { border-top:1px solid var(--l); justify-content:flex-end; }
    .modal-body { flex:1; overflow-y:auto; padding:1.1rem 1.2rem; }
    .field label { font-size:.78rem; font-weight:500; color:#d8d1c5; }
    .grid-2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.65rem; }
    .divider { border:none; border-top:1px solid var(--l); margin:.2rem 0; }
    .sec-kicker { font-size:.69rem; letter-spacing:.08em; color:var(--m); font-weight:500; }
    .target-card { padding:.75rem .9rem; border-radius:8px; background:var(--o); border:1px solid var(--l); flex-wrap:nowrap; }
    .err-box { padding:.7rem .9rem; border-radius:8px; background:#ef44441a; border:1px solid #ef444452; color:#fca5a5; font-size:.8rem; flex-wrap:nowrap; }
    .close-sm { width:30px; height:30px; border-radius:50%; border:1px solid var(--b); color:var(--t); display:inline-flex; align-items:center; justify-content:center; cursor:pointer; flex-shrink:0; svg { width:13px; height:13px; } &:hover { background:var(--g); } }
    .tn-toast { position:fixed; bottom:1.4rem; inset-inline-end:1.5rem; z-index:2000; padding:.68rem 1.05rem; border-radius:999px; background:var(--i); border:1px solid #10b98166; box-shadow:0 12px 32px #00000080; font-size:.82rem; font-weight:500; max-width:calc(100vw - 2rem); &.is-error { border-color:#ef444473; .dot { background:#ef4444; } } }
    @media (max-width:860px) { .tn-table-wrap { display:none; } .tn-cards { display:flex; } }
    @media (max-width:640px) { .tn-hero { align-items:stretch; } .tn-cta { width:100%; } .kpis-grid { grid-template-columns:1fr; } .tn-sel { flex:1 1 130px; } .grid-2 { grid-template-columns:1fr; } .tn-toast { inset-inline-end:auto; left:50%; transform:translateX(-50%); } }
  `]
})
export class AdminTenantsComponent implements OnInit, OnDestroy {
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

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  onEscapeKey(): void {
    if (this.adminTargetTenant() && !this.isSubmittingAdmin()) {
      this.closeCreateAdminModal();
    } else if (this.showCreateTenantModal() && !this.isSubmittingTenant()) {
      this.closeCreateTenantModal();
    }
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
          this.showToast(
            extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر تحميل قائمة المكاتب' : 'Failed to load tenants'),
            'error'
          );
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
            ? (this.i18n.isRtl()
                ? `تم تفعيل مكتب "${tenant.name}" بنجاح.`
                : `Tenant "${tenant.name}" activated.`)
            : (this.i18n.isRtl()
                ? `تم إيقاف مكتب "${tenant.name}" وإبطال جميع الجلسات النشطة.`
                : `Tenant "${tenant.name}" suspended and active sessions revoked.`),
          'success'
        );
      },
      error: (err) => {
        this.togglingTenantId.set(null);
        this.showToast(
          extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر تحديث حالة المكتب' : 'Failed to update tenant status'),
          'error'
        );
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
      this.createTenantError.set(this.i18n.isRtl() ? 'يرجى ملء جميع الحقول المطلوبة.' : 'Please fill in all required fields.');
      return;
    }

    if (!SLUG_REGEX.test(slug)) {
      this.createTenantError.set(
        this.i18n.isRtl()
          ? 'المعرّف (Slug) يجب أن يحتوي على 3-80 حرفاً إنجليزياً صغيراً أو أرقاماً أو شرطات.'
          : 'Slug must be 3–80 lowercase letters, numbers, or hyphens.'
      );
      return;
    }

    if (adminPassword.length < 8) {
      this.createTenantError.set(
        this.i18n.isRtl() ? 'كلمة مرور المدير يجب أن لا تقل عن 8 أحرف.' : 'Password must be at least 8 characters.'
      );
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
          this.showToast(
            this.i18n.isRtl() ? 'تم إنشاء المكتب وحساب المدير بنجاح!' : 'Tenant and office admin created!',
            'success'
          );
          this.loadTenants();
        },
        error: (err) => {
          this.isSubmittingTenant.set(false);
          if (err?.status === 409) {
            this.createTenantError.set(
              extractApiErrorMessage(err, this.i18n.isRtl() ? 'المعرّف (Slug) أو البريد الإلكتروني مسجل مسبقاً.' : 'Slug or email already exists.')
            );
          } else {
            this.createTenantError.set(
              extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر إنشاء المكتب' : 'Failed to create tenant')
            );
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
      this.createAdminError.set(this.i18n.isRtl() ? 'يرجى ملء جميع الحقول المطلوبة.' : 'Please fill in all required fields.');
      return;
    }

    if (password.length < 8) {
      this.createAdminError.set(
        this.i18n.isRtl() ? 'كلمة المرور يجب أن لا تقل عن 8 أحرف.' : 'Password must be at least 8 characters.'
      );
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
          this.showToast(
            this.i18n.isRtl() ? 'تم إضافة مدير المكتب بنجاح!' : 'Office admin provisioned!',
            'success'
          );
          this.loadTenants();
        },
        error: (err) => {
          this.isSubmittingAdmin.set(false);
          if (err?.status === 409) {
            this.createAdminError.set(
              extractApiErrorMessage(err, this.i18n.isRtl() ? 'البريد الإلكتروني مستخدم بالفعل.' : 'Email is already in use.')
            );
          } else {
            this.createAdminError.set(
              extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر إضافة مدير المكتب' : 'Failed to create office admin')
            );
          }
        }
      });
  }

  getInitials(name: string): string {
    if (!name) return 'T';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return parts[0].substring(0, 2).toUpperCase();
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
