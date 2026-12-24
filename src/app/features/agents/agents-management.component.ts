import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { UsersService, UserFilterParams } from '../../core/services/users.service';
import { AuthService } from '../../core/services/auth.service';
import { BrandingThemeService } from '../../core/services/branding-theme.service';
import { I18nService } from '../../core/services/i18n.service';
import { UserDto, CreateUserRequest } from '../../core/models/auth.model';
import { extractApiErrorMessage } from '../../core/utils/api-error.util';
import { RevealOnScrollDirective, TextLineRevealDirective } from '../../shared/motion';

@Component({
  selector: 'app-agents-management',
  standalone: true,
  imports: [CommonModule, FormsModule, RevealOnScrollDirective, TextLineRevealDirective],
  host: { '(document:keydown.escape)': 'onEscapeKey()' },
  template: `
    <div class="ag-page stk" [attr.dir]="i18n.dir()">
      @if (!authService.isAdmin()) {
        <section class="ag-card unauth stk">
          <span class="ico-frame lg" aria-hidden="true">
            <svg class="ico-lg" viewBox="0 0 24 24"><path d="M7 11V7a5 5 0 0 1 10 0v4M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Z" /></svg>
          </span>
          <h2>{{ i18n.isRtl() ? 'صلاحية مقيدة: مدير النظام فقط' : 'Restricted Access: Admin Only' }}</h2>
          <p class="muted">{{ i18n.isRtl() ? 'صفحة إدارة فريق الوكلاء والمستخدمين متاحة حصرياً لمدير النظام.' : 'Team and agent management is restricted to office administrators.' }}</p>
        </section>
      } @else {
        <!-- Editorial Header -->
        <header class="ag-hero">
          <div class="stk tight min-0">
            <div class="ag-eyebrow type-eyebrow fx" appRevealOnScroll [revealStaggerIndex]="0">
              <span class="dot" aria-hidden="true"></span>
              <span dir="auto">{{ brandingTheme.branding()?.displayName || i18n.t('app.title') }}</span>
              <span class="sep" aria-hidden="true">·</span>
              <span>{{ i18n.isRtl() ? 'إدارة الفريق' : 'TEAM ACCESS' }}</span>
            </div>

            <div class="fx title-row">
              <h1 class="ag-title type-h2" appTextLineReveal [revealStaggerIndex]="1">
                <span class="re-text-reveal__line">
                  {{ i18n.isRtl() ? 'إدارة فريق الوكلاء والمستخدمين' : 'Team & Agents Management' }}
                </span>
              </h1>
              <span class="tag tab is-count">{{ totalCount() }}</span>
              <span class="tag is-info">{{ i18n.isRtl() ? 'مدير المكتب' : 'Tenant Admin' }}</span>
            </div>

            <p class="muted ag-sub">
              {{ i18n.isRtl()
                ? 'إدارة الحسابات وتعيين الصلاحيات وتعطيل الحسابات مع إبطال فوري للجلسات النشطة.'
                : 'Manage staff accounts, assign roles, and suspend access with immediate session revocation.' }}
            </p>
          </div>

          <button type="button" class="ag-cta bt" data-testid="add-agent-btn" (click)="openCreateModal()">
            <span class="cta-dot" aria-hidden="true"></span>
            <span>{{ i18n.isRtl() ? '+ إضافة وكيل جديد' : '+ Add Staff / Agent' }}</span>
            <svg class="ico-sm ref-dir-flip" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
          </button>
        </header>

        <!-- Filter & Search Toolbar -->
        <section class="ag-card toolbar fx" appRevealOnScroll [revealStaggerIndex]="1">
          <div class="search-wrap">
            <svg class="ico-sm s-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m21 21-4.35-4.35M17 11a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z" /></svg>
            <input
              type="text"
              data-testid="agent-search-input"
              [(ngModel)]="searchQuery"
              (ngModelChange)="searchTerm.set($event)"
              class="ag-in search-in"
              [placeholder]="i18n.isRtl() ? 'بحث بالاسم أو البريد الإلكتروني...' : 'Search by name or email...'"
            />
            @if (searchQuery) {
              <button type="button" class="clr-btn" data-testid="clear-search-btn" (click)="searchQuery = ''; searchTerm.set('')" [attr.aria-label]="i18n.isRtl() ? 'مسح البحث' : 'Clear search'">
                <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            }
          </div>

          <div class="filters fx">
            <select data-testid="role-filter-select" [(ngModel)]="selectedRole" (ngModelChange)="roleFilter.set($event)" class="ag-in ag-sel">
              <option value="">{{ i18n.isRtl() ? 'جميع الصلاحيات' : 'All Roles' }}</option>
              <option value="Agent">{{ i18n.isRtl() ? 'وكيل عقاري (Agent)' : 'Agent' }}</option>
              <option value="Admin">{{ i18n.isRtl() ? 'مدير نظام (Admin)' : 'Admin' }}</option>
            </select>

            <select data-testid="status-filter-select" [(ngModel)]="selectedActiveStatus" (ngModelChange)="onActiveFilterChange()" class="ag-in ag-sel">
              <option value="">{{ i18n.isRtl() ? 'جميع الحالات' : 'All Statuses' }}</option>
              <option value="true">{{ i18n.isRtl() ? 'نشط فقط' : 'Active Only' }}</option>
              <option value="false">{{ i18n.isRtl() ? 'معطل فقط' : 'Inactive Only' }}</option>
            </select>

            <select data-testid="page-size-select" [(ngModel)]="pageSize" (ngModelChange)="onPageSizeChange()" class="ag-in ag-sel sz-sel">
              <option [ngValue]="10">{{ i18n.isRtl() ? '10 / صفحة' : '10 / page' }}</option>
              <option [ngValue]="25">{{ i18n.isRtl() ? '25 / صفحة' : '25 / page' }}</option>
              <option [ngValue]="50">{{ i18n.isRtl() ? '50 / صفحة' : '50 / page' }}</option>
            </select>

            @if (hasActiveFilters()) {
              <button type="button" class="ag-btn bt sm" data-testid="reset-filters-btn" (click)="resetFilters()">
                <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8m0 0V3m0 5h5" /></svg>
                <span>{{ i18n.isRtl() ? 'إعادة ضبط' : 'Reset' }}</span>
              </button>
            }
          </div>
        </section>

        <!-- Data Container: Desktop Table + Mobile Cards -->
        <section class="ag-card data-shell">
          @if (isLoading()) {
            <div class="skel-list stk" aria-busy="true">
              <div class="skel-row"></div><div class="skel-row"></div><div class="skel-row"></div><div class="skel-row"></div>
            </div>
          } @else if (filteredUsers().length === 0) {
            <div class="empty stk">
              <span class="ico-frame lg" aria-hidden="true">
                <svg class="ico-lg" viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
              </span>
              <h3>{{ hasActiveFilters()
                ? (i18n.isRtl() ? 'لا يوجد أعضاء يطابقون معايير البحث' : 'No matching team members')
                : (i18n.isRtl() ? 'لا يوجد وكلاء مسجلون بعد' : 'No staff members yet') }}</h3>
              <p class="muted sm">{{ hasActiveFilters()
                ? (i18n.isRtl() ? 'جرّب تعديل البحث أو إعادة ضبط الفلاتر لعرض جميع الأعضاء.' : 'Adjust your search or reset filters to view all members.')
                : (i18n.isRtl() ? 'ابدأ بإضافة أول وكيل عقاري أو مدير لمكتبك.' : 'Add your first agent or office administrator to begin.') }}</p>
              @if (hasActiveFilters()) {
                <button type="button" class="ag-btn bt sm" (click)="resetFilters()">{{ i18n.isRtl() ? 'إعادة ضبط الفلاتر' : 'Reset Filters' }}</button>
              } @else {
                <button type="button" class="ag-cta bt sm" (click)="openCreateModal()">{{ i18n.isRtl() ? '+ إضافة وكيل جديد' : '+ Add Staff / Agent' }}</button>
              }
            </div>
          } @else {
            <!-- Desktop Table -->
            <div class="ag-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{{ i18n.isRtl() ? 'العضو' : 'Member' }}</th>
                    <th>{{ i18n.isRtl() ? 'البريد الإلكتروني' : 'Email' }}</th>
                    <th>{{ i18n.isRtl() ? 'الهاتف' : 'Phone' }}</th>
                    <th>{{ i18n.isRtl() ? 'الصلاحية' : 'Role' }}</th>
                    <th>{{ i18n.isRtl() ? 'الحالة' : 'Status' }}</th>
                    <th>{{ i18n.isRtl() ? 'تاريخ الإنشاء' : 'Joined' }}</th>
                    <th>{{ i18n.isRtl() ? 'الإجراءات' : 'Actions' }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (user of filteredUsers(); track user.id) {
                    <tr class="ag-row">
                      <td>
                        <div class="fx u-cell">
                          <span class="avatar" [class.is-admin]="user.role === 'Admin'">{{ getInitials(user.fullName) }}</span>
                          <div class="stk tight min-0">
                            <span class="u-name" dir="auto">{{ user.fullName }}</span>
                            <span class="u-id ltr mono tab">#{{ user.id.substring(0, 8) }}</span>
                          </div>
                        </div>
                      </td>
                      <td><span class="ltr mono u-email iso">{{ user.email }}</span></td>
                      <td><span class="ltr mono tab muted sm iso">{{ user.officePhone || '—' }}</span></td>
                      <td>
                        <span class="tag" [class.is-info]="user.role === 'Admin'">
                          {{ user.role === 'Admin' ? (i18n.isRtl() ? 'مدير نظام' : 'Admin') : (i18n.isRtl() ? 'وكيل عقاري' : 'Agent') }}
                        </span>
                      </td>
                      <td>
                        <span class="tag" [class.is-ok]="user.isActive" [class.is-bad]="!user.isActive">
                          <span class="st-dot" aria-hidden="true"></span>
                          <span>{{ user.isActive ? (i18n.isRtl() ? 'نشط' : 'Active') : (i18n.isRtl() ? 'معطل' : 'Inactive') }}</span>
                        </span>
                      </td>
                      <td><span class="muted sm tab">{{ user.createdAt | date:'mediumDate' }}</span></td>
                      <td>
                        <button
                          type="button"
                          class="ag-btn bt sm"
                          data-testid="toggle-user-btn"
                          [class.is-danger]="user.isActive"
                          [class.is-enable]="!user.isActive"
                          (click)="promptToggleActive(user)"
                        >
                          <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true">
                            @if (user.isActive) { <path d="M18.36 6.64a9 9 0 1 1-12.73 0M12 2v10" /> } @else { <path d="M20 6 9 17l-5-5" /> }
                          </svg>
                          <span>{{ user.isActive ? (i18n.isRtl() ? 'تعطيل' : 'Deactivate') : (i18n.isRtl() ? 'تفعيل' : 'Activate') }}</span>
                        </button>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            <!-- Mobile Stacked Cards -->
            <div class="ag-cards stk">
              @for (user of filteredUsers(); track user.id) {
                <article class="m-card stk">
                  <div class="fx m-head">
                    <div class="fx u-cell min-0">
                      <span class="avatar" [class.is-admin]="user.role === 'Admin'">{{ getInitials(user.fullName) }}</span>
                      <div class="stk tight min-0">
                        <strong class="u-name" dir="auto">{{ user.fullName }}</strong>
                        <span class="u-id ltr mono tab">#{{ user.id.substring(0, 8) }}</span>
                      </div>
                    </div>
                    <span class="tag" [class.is-ok]="user.isActive" [class.is-bad]="!user.isActive">
                      <span class="st-dot" aria-hidden="true"></span>
                      <span>{{ user.isActive ? (i18n.isRtl() ? 'نشط' : 'Active') : (i18n.isRtl() ? 'معطل' : 'Inactive') }}</span>
                    </span>
                  </div>

                  <div class="m-meta stk tight">
                    <div class="fx m-line"><span class="muted sm">{{ i18n.isRtl() ? 'البريد' : 'Email' }}</span><span class="ltr mono sm iso">{{ user.email }}</span></div>
                    <div class="fx m-line"><span class="muted sm">{{ i18n.isRtl() ? 'الهاتف' : 'Phone' }}</span><span class="ltr mono tab sm iso">{{ user.officePhone || '—' }}</span></div>
                    <div class="fx m-line">
                      <span class="tag" [class.is-info]="user.role === 'Admin'">{{ user.role === 'Admin' ? (i18n.isRtl() ? 'مدير نظام' : 'Admin') : (i18n.isRtl() ? 'وكيل عقاري' : 'Agent') }}</span>
                      <span class="muted sm tab">{{ user.createdAt | date:'mediumDate' }}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    class="ag-btn bt sm w-full"
                    [class.is-danger]="user.isActive"
                    [class.is-enable]="!user.isActive"
                    (click)="promptToggleActive(user)"
                  >
                    <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true">
                      @if (user.isActive) { <path d="M18.36 6.64a9 9 0 1 1-12.73 0M12 2v10" /> } @else { <path d="M20 6 9 17l-5-5" /> }
                    </svg>
                    <span>{{ user.isActive ? (i18n.isRtl() ? 'تعطيل الحساب' : 'Deactivate Account') : (i18n.isRtl() ? 'تفعيل الحساب' : 'Activate Account') }}</span>
                  </button>
                </article>
              }
            </div>
          }

          <!-- Pagination Footer -->
          <footer class="pg-bar fx">
            <span class="muted sm tab">
              {{ i18n.isRtl()
                ? 'عرض ' + filteredUsers().length + ' من ' + totalCount() + ' عضو · صفحة ' + currentPage + ' من ' + (totalPages() || 1)
                : 'Showing ' + filteredUsers().length + ' of ' + totalCount() + ' members · Page ' + currentPage + ' of ' + (totalPages() || 1) }}
            </span>
            <div class="fx pg-nav">
              <button type="button" class="ag-btn bt sm" data-testid="prev-page-btn" [disabled]="currentPage <= 1 || isLoading()" (click)="onPageChange(currentPage - 1)">
                {{ i18n.isRtl() ? 'السابق' : 'Previous' }}
              </button>
              <span class="pg-num tab">{{ currentPage }}</span>
              <button type="button" class="ag-btn bt sm" data-testid="next-page-btn" [disabled]="currentPage >= totalPages() || isLoading()" (click)="onPageChange(currentPage + 1)">
                {{ i18n.isRtl() ? 'التالي' : 'Next' }}
              </button>
            </div>
          </footer>
        </section>

        <!-- Create Staff Modal -->
        @if (showCreateModal()) {
          <div class="ag-mask" (click)="!isSubmitting() && closeCreateModal()">
            <div class="ag-modal" data-testid="create-user-modal" (click)="$event.stopPropagation()">
              <div class="m-head-bar fx">
                <div class="stk tight">
                  <h2>{{ i18n.isRtl() ? 'إضافة وكيل / مستخدم جديد' : 'Add Staff / Agent' }}</h2>
                  <p class="muted sm">{{ i18n.isRtl() ? 'سيتم تفعيل الحساب فوراً بعد الإنشاء.' : 'The account becomes active immediately.' }}</p>
                </div>
                <button type="button" class="close-sm" [disabled]="isSubmitting()" (click)="closeCreateModal()" [attr.aria-label]="i18n.isRtl() ? 'إغلاق' : 'Close'">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
                </button>
              </div>

              <form (ngSubmit)="submitCreateUser()" class="modal-form stk">
                <div class="modal-body stk">
                  @if (createErrorMessage()) {
                    <div class="err-box fx" data-testid="create-user-error" role="alert">
                      <svg class="ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" /></svg>
                      <span>{{ createErrorMessage() }}</span>
                    </div>
                  }

                  <div class="field stk tight">
                    <label>{{ i18n.isRtl() ? 'الاسم الكامل *' : 'Full Name *' }}</label>
                    <input type="text" dir="auto" [(ngModel)]="newUser.fullName" name="fullName" class="ag-in" maxlength="200" [placeholder]="i18n.isRtl() ? 'مثال: سارة محمود' : 'e.g. Sara Mahmoud'" required />
                  </div>

                  <div class="field stk tight">
                    <label>{{ i18n.isRtl() ? 'البريد الإلكتروني *' : 'Email Address *' }}</label>
                    <input type="email" dir="ltr" [(ngModel)]="newUser.email" name="email" class="ag-in ltr mono" maxlength="256" placeholder="agent@office.eg" required />
                  </div>

                  <div class="field stk tight">
                    <label>{{ i18n.isRtl() ? 'رقم الهاتف المكتبي (اختياري)' : 'Office Phone (Optional)' }}</label>
                    <input type="tel" dir="ltr" [(ngModel)]="newUser.officePhone" name="officePhone" class="ag-in ltr mono tab" placeholder="+201000000000" />
                  </div>

                  <div class="field stk tight">
                    <label>{{ i18n.isRtl() ? 'كلمة المرور المؤقتة *' : 'Temporary Password *' }}</label>
                    <input type="password" dir="ltr" [(ngModel)]="newUser.password" name="password" class="ag-in ltr mono" minlength="8" required />
                    <small class="hint">{{ i18n.isRtl() ? '8 أحرف على الأقل' : 'Minimum 8 characters' }}</small>
                  </div>

                  <div class="field stk tight">
                    <label>{{ i18n.isRtl() ? 'الصلاحية *' : 'Role *' }}</label>
                    <select [(ngModel)]="newUser.role" name="role" class="ag-in ag-sel" required>
                      <option value="Agent">{{ i18n.isRtl() ? 'وكيل عقاري (Agent)' : 'Agent' }}</option>
                      <option value="Admin">{{ i18n.isRtl() ? 'مدير نظام (Admin)' : 'Admin' }}</option>
                    </select>
                  </div>
                </div>

                <div class="m-foot-bar fx">
                  <button type="button" class="ag-btn bt" [disabled]="isSubmitting()" (click)="closeCreateModal()">{{ i18n.isRtl() ? 'إلغاء' : 'Cancel' }}</button>
                  <button type="submit" class="ag-cta bt sm" data-testid="submit-create-user-btn" [disabled]="isSubmitting()">
                    {{ isSubmitting() ? (i18n.isRtl() ? 'جاري الإنشاء...' : 'Creating...') : (i18n.isRtl() ? 'إنشاء الحساب' : 'Create Account') }}
                  </button>
                </div>
              </form>
            </div>
          </div>
        }

        <!-- Toggle Active Confirmation Modal -->
        @if (userToToggle(); as target) {
          <div class="ag-mask" (click)="!isToggling() && cancelToggleActive()">
            <div class="ag-modal sm-modal" data-testid="toggle-user-modal" (click)="$event.stopPropagation()">
              <div class="m-head-bar fx">
                <h2 [class.txt-bad]="target.isActive" [class.txt-ok]="!target.isActive">
                  {{ target.isActive
                    ? (i18n.isRtl() ? 'تأكيد تعطيل الحساب' : 'Confirm Deactivation')
                    : (i18n.isRtl() ? 'تأكيد إعادة التفعيل' : 'Confirm Reactivation') }}
                </h2>
                <button type="button" class="close-sm" [disabled]="isToggling()" (click)="cancelToggleActive()" [attr.aria-label]="i18n.isRtl() ? 'إغلاق' : 'Close'">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
                </button>
              </div>

              <div class="modal-body stk">
                <div class="target-card fx">
                  <span class="avatar" [class.is-admin]="target.role === 'Admin'">{{ getInitials(target.fullName) }}</span>
                  <div class="stk tight min-0">
                    <strong class="u-name" dir="auto">{{ target.fullName }}</strong>
                    <span class="muted sm ltr mono iso">{{ target.email }}</span>
                  </div>
                </div>

                @if (target.isActive) {
                  <div class="err-box stk tight">
                    <div class="fx">
                      <svg class="ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10ZM12 8v4m0 4h.01" /></svg>
                      <strong>{{ i18n.isRtl() ? 'إبطال فوري للجلسات النشطة' : 'Immediate Session Revocation' }}</strong>
                    </div>
                    <p class="sm">{{ i18n.isRtl()
                      ? 'سيتم تعطيل هذا الحساب وإلغاء كافة جلسات الدخول وتوكنات التحديث النشطة فوراً.'
                      : 'Deactivating this account immediately revokes all active login sessions and refresh tokens.' }}</p>
                  </div>
                } @else {
                  <div class="ok-box">
                    <p class="sm">{{ i18n.isRtl()
                      ? 'سيستعيد العضو صلاحية تسجيل الدخول والوصول الفوري إلى حسابه وعقاراته.'
                      : 'This member will immediately regain access to sign in and manage their assigned properties.' }}</p>
                  </div>
                }
              </div>

              <div class="m-foot-bar fx">
                <button type="button" class="ag-btn bt" [disabled]="isToggling()" (click)="cancelToggleActive()">{{ i18n.isRtl() ? 'إلغاء' : 'Cancel' }}</button>
                <button
                  type="button"
                  data-testid="confirm-toggle-btn"
                  class="bt sm"
                  [class.btn-del-solid]="target.isActive"
                  [class.ag-cta]="!target.isActive"
                  [disabled]="isToggling()"
                  (click)="confirmToggleActive()"
                >
                  {{ isToggling()
                    ? (i18n.isRtl() ? 'جاري التحديث...' : 'Updating...')
                    : (target.isActive
                        ? (i18n.isRtl() ? 'تعطيل وإلغاء الجلسات' : 'Deactivate & Revoke')
                        : (i18n.isRtl() ? 'تأكيد التفعيل' : 'Confirm Reactivation')) }}
                </button>
              </div>
            </div>
          </div>
        }

        <!-- Floating Toast -->
        @if (toastMessage()) {
          <div class="ag-toast fx" data-testid="agents-toast" [class.is-error]="toastType() === 'error'" role="status">
            <span class="dot" aria-hidden="true"></span>
            <span>{{ toastMessage() }}</span>
            <button type="button" class="close-sm" (click)="toastMessage.set(null)" [attr.aria-label]="i18n.isRtl() ? 'إغلاق' : 'Dismiss'">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>
          </div>
        }
      }
    </div>
  `,
  styles: [`
    :host { --l:#ffffff14; --lm:#ffffff1f; --o:#141312; --i:#1c1b19; --t:#eeeae3; --m:#a49d92; --g:#eeeae30f; --b:#eeeae329; --p:var(--ref-brand-primary); --a:var(--ref-brand-accent); display:block; font-family:var(--font-ref-stack); color:var(--t); }
    .stk { display:flex; flex-direction:column; gap:.9rem; &.tight { gap:.22rem; } }
    .fx { display:flex; align-items:center; gap:.55rem; flex-wrap:wrap; }
    .ag-page { gap:1.15rem; padding-bottom:1.25rem; }
    svg { fill:none; stroke:currentColor; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; flex-shrink:0; }
    .ico-sm { width:15px; height:15px; } .ico-xs { width:13px; height:13px; } .ico-lg { width:24px; height:24px; }
    .muted { color:var(--m); } .sm { font-size:.79rem; margin:0; } .hint { font-size:.72rem; color:var(--m); }
    .tab { font-variant-numeric:tabular-nums; } .mono { font-family:'JetBrains Mono',monospace; } .ltr { direction:ltr; text-align:left; } .iso { display:inline-block; unicode-bidi:isolate; } .min-0 { min-width:0; } .w-full { width:100%; }
    .dot { width:6px; height:6px; border-radius:50%; background:var(--p); flex-shrink:0; } .sep { opacity:.5; }
    .ag-hero { display:flex; align-items:flex-end; justify-content:space-between; flex-wrap:wrap; gap:1rem; padding-bottom:1.05rem; border-bottom:1px solid var(--l); }
    .ag-eyebrow { color:var(--m); }
    .ag-title { margin:0; font:300 clamp(1.8rem,1.3rem + 1.8vw,2.5rem)/1.2 var(--font-ref-stack); }
    .ag-sub { margin:0; font-size:.86rem; max-width:90ch; line-height:1.5; }
    .ag-card { background:var(--i); border:1px solid var(--l); border-radius:10px; }
    .unauth,.empty { align-items:center; text-align:center; padding:3rem 1.5rem; h2,h3 { margin:0; font-size:1.15rem; font-weight:500; } p { margin:0; max-width:44ch; } }
    .ico-frame { width:48px; height:48px; border-radius:12px; background:var(--o); border:1px solid var(--lm); color:var(--m); display:inline-flex; align-items:center; justify-content:center; }
    .tag { display:inline-flex; align-items:center; gap:.35rem; padding:.22rem .6rem; border-radius:999px; font-size:.72rem; font-weight:500; white-space:nowrap; border:1px solid var(--lm); background:var(--g); color:#d8d1c5; &.is-info { background:#38bdf81f; border-color:#38bdf852; color:#7dd3fc; } &.is-count { color:var(--t); } &.is-ok { background:#10b9811f; border-color:#10b98152; color:#6ee7b7; .st-dot { background:#10b981; } } &.is-bad { background:#ef44441f; border-color:#ef444452; color:#fca5a5; .st-dot { background:#ef4444; } } }
    .st-dot { width:6px; height:6px; border-radius:50%; }
    .bt { display:inline-flex; align-items:center; justify-content:center; gap:.45rem; border-radius:999px; font-weight:500; white-space:nowrap; cursor:pointer; transition:.4s ease,transform .45s var(--ease-tactile); &:disabled { opacity:.45; cursor:not-allowed; } }
    .ag-cta { padding:.66rem 1.25rem; background:var(--t); color:var(--i); font-size:.86rem; &:hover:not(:disabled) { background:#f7f4ef; transform:translateY(-1px); } &:hover .ico-sm { transform:translateX(3px); } &.sm { padding:.48rem 1rem; font-size:.8rem; } }
    :host-context([dir='rtl']) .ag-cta:hover .ico-sm { transform:scaleX(-1) translateX(3px); }
    .cta-dot { width:7px; height:7px; border-radius:50%; background:var(--p); }
    .ag-btn { padding:.56rem 1rem; background:var(--g); border:1px solid var(--lm); color:var(--t); font-size:.82rem; &:hover:not(:disabled) { background:#eeeae324; border-color:#eeeae347; transform:translateY(-1px); } &.sm { padding:.38rem .78rem; font-size:.76rem; } &.is-danger { border-color:#ef444459; color:#fca5a5; &:hover:not(:disabled) { background:#ef444424; border-color:#ef444480; } } &.is-enable { border-color:#10b98159; color:#6ee7b7; &:hover:not(:disabled) { background:#10b98124; border-color:#10b98180; } } }
    .btn-del-solid { padding:.48rem 1rem; background:#ef444429; border:1px solid #ef444480; color:#fecaca; font-size:.8rem; &:hover:not(:disabled) { background:#ef444447; transform:translateY(-1px); } }
    .toolbar { padding:.85rem 1rem; justify-content:space-between; }
    .search-wrap { position:relative; flex:1 1 260px; min-width:200px; }
    .s-ico { position:absolute; inset-inline-start:.8rem; top:50%; transform:translateY(-50%); color:var(--m); pointer-events:none; }
    .clr-btn { position:absolute; inset-inline-end:.5rem; top:50%; transform:translateY(-50%); width:26px; height:26px; border-radius:50%; color:var(--m); display:inline-flex; align-items:center; justify-content:center; cursor:pointer; &:hover { background:var(--g); color:var(--t); } }
    .ag-in { width:100%; height:40px; padding:0 .85rem; border-radius:6px; border:1px solid var(--lm); background:var(--o); color:var(--t); font:inherit; font-size:.84rem; outline:none; transition:.4s ease; &:focus { border-color:#f2a33a; box-shadow:0 0 0 3px #f2a33a29; } option { background:var(--i); color:var(--t); } }
    .search-in { padding-inline:2.25rem 2.1rem; }
    .ag-sel { appearance:none; width:auto; min-width:142px; padding-inline-end:2rem; background:var(--o) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23a49d92' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right .65rem center / 12px; }
    :host-context([dir='rtl']) .ag-sel { background-position:left .65rem center; }
    .sz-sel { min-width:112px; }
    .data-shell { overflow:hidden; }
    .ag-table-wrap { overflow-x:auto; }
    table { width:100%; border-collapse:collapse; font-size:.84rem; }
    th { text-align:start; padding:.78rem 1rem; font-size:.72rem; font-weight:500; color:var(--m); border-bottom:1px solid var(--l); white-space:nowrap; }
    td { padding:.82rem 1rem; border-bottom:1px solid var(--l); vertical-align:middle; white-space:nowrap; }
    .ag-row { transition:background .4s ease; &:hover { background:#24221f; } &:last-child td { border-bottom:none; } }
    .u-cell { flex-wrap:nowrap; gap:.65rem; }
    .avatar { width:34px; height:34px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; font-size:.76rem; font-weight:600; flex-shrink:0; background:#10b9811f; border:1px solid #10b9814d; color:#6ee7b7; &.is-admin { background:#38bdf81f; border-color:#38bdf84d; color:#7dd3fc; } }
    .u-name { font-weight:500; color:var(--t); font-size:.88rem; align-self:flex-start; } .u-id { font-size:.7rem; color:var(--m); align-self:flex-start; } .u-email { font-size:.81rem; color:#d8d1c5; }
    .ag-cards { display:none; padding:.9rem; }
    .m-card { padding:.95rem; border-radius:10px; background:var(--o); border:1px solid var(--l); gap:.75rem; }
    .m-head,.m-line { justify-content:space-between; flex-wrap:nowrap; }
    .pg-bar { justify-content:space-between; padding:.8rem 1rem; border-top:1px solid var(--l); background:var(--o); }
    .pg-num { min-width:28px; text-align:center; font-size:.8rem; color:var(--t); }
    .skel-list { padding:1rem; } .skel-row { height:46px; border-radius:8px; background:#eeeae312; }
    .ag-mask { position:fixed; inset:0; background:#0e0d0cc7; backdrop-filter:blur(8px); z-index:1000; display:flex; align-items:center; justify-content:center; padding:1rem; }
    .ag-modal { width:100%; max-width:480px; max-height:92vh; background:var(--i); border:1px solid var(--b); border-radius:12px; display:flex; flex-direction:column; overflow:hidden; &.sm-modal { max-width:440px; } }
    .modal-form { flex:1; min-height:0; gap:0; }
    .m-head-bar,.m-foot-bar { padding:.95rem 1.2rem; justify-content:space-between; h2 { margin:0; font-size:1.05rem; font-weight:500; } }
    .m-head-bar { border-bottom:1px solid var(--l); } .m-foot-bar { border-top:1px solid var(--l); justify-content:flex-end; }
    .modal-body { flex:1; overflow-y:auto; padding:1.1rem 1.2rem; }
    .field label { font-size:.78rem; font-weight:500; color:#d8d1c5; }
    .field .ag-sel { width:100%; }
    .target-card { padding:.75rem .9rem; border-radius:8px; background:var(--o); border:1px solid var(--l); flex-wrap:nowrap; }
    .err-box,.ok-box { padding:.72rem .9rem; border-radius:8px; font-size:.8rem; line-height:1.45; }
    .err-box { background:#ef44441a; border:1px solid #ef444452; color:#fca5a5; }
    .ok-box { background:#10b9811a; border:1px solid #10b9814d; color:#a7f3d0; }
    .txt-bad { color:#fca5a5; } .txt-ok { color:#6ee7b7; }
    .close-sm { width:30px; height:30px; border-radius:50%; border:1px solid var(--b); color:var(--t); display:inline-flex; align-items:center; justify-content:center; cursor:pointer; flex-shrink:0; svg { width:13px; height:13px; } &:hover { background:var(--g); } }
    .ag-toast { position:fixed; bottom:1.4rem; inset-inline-end:1.5rem; z-index:2000; padding:.68rem 1.05rem; border-radius:999px; background:var(--i); border:1px solid #10b98166; box-shadow:0 12px 32px #00000080; font-size:.82rem; font-weight:500; max-width:calc(100vw - 2rem); &.is-error { border-color:#ef444473; .dot { background:#ef4444; } } }
    @media (max-width:860px) { .ag-table-wrap { display:none; } .ag-cards { display:flex; } }
    @media (max-width:640px) { .ag-hero { align-items:stretch; } .ag-cta { width:100%; } .filters { width:100%; } .ag-sel { flex:1 1 130px; } .ag-toast { inset-inline-end:auto; left:50%; transform:translateX(-50%); } .m-line { flex-wrap:wrap; } }
  `]
})
export class AgentsManagementComponent implements OnInit, OnDestroy {
  private readonly usersService = inject(UsersService);
  readonly authService = inject(AuthService);
  readonly brandingTheme = inject(BrandingThemeService);
  readonly i18n = inject(I18nService);

  readonly users = signal<UserDto[]>([]);
  readonly isLoading = signal(false);
  readonly totalCount = signal(0);
  readonly totalPages = signal(1);

  searchQuery = '';
  selectedRole = '';
  selectedActiveStatus = '';
  currentPage = 1;
  pageSize = 25;

  readonly searchTerm = signal('');
  readonly roleFilter = signal('');

  readonly filteredUsers = computed(() => {
    const q = this.searchTerm().trim().toLowerCase();
    const role = this.roleFilter();
    return this.users().filter((u) => {
      if (role && u.role !== role) return false;
      if (q && !u.fullName.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  });

  readonly showCreateModal = signal(false);
  readonly isSubmitting = signal(false);
  readonly createErrorMessage = signal<string | null>(null);

  newUser: CreateUserRequest = {
    email: '',
    password: '',
    fullName: '',
    role: 'Agent',
    officePhone: ''
  };

  readonly userToToggle = signal<UserDto | null>(null);
  readonly isToggling = signal(false);

  readonly toastMessage = signal<string | null>(null);
  readonly toastType = signal<'success' | 'error'>('success');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    if (this.authService.isAdmin()) {
      this.loadUsers();
    }
  }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  onEscapeKey(): void {
    if (this.userToToggle() && !this.isToggling()) {
      this.cancelToggleActive();
    } else if (this.showCreateModal() && !this.isSubmitting()) {
      this.closeCreateModal();
    }
  }

  loadUsers(): void {
    this.isLoading.set(true);
    const filters: UserFilterParams = {
      isActive: this.selectedActiveStatus !== '' ? this.selectedActiveStatus === 'true' : undefined,
      page: this.currentPage,
      pageSize: this.pageSize
    };

    this.usersService.getUsers(filters).subscribe({
      next: (res) => {
        this.users.set(res.items || []);
        this.totalCount.set(res.totalCount || 0);
        this.totalPages.set(res.totalPages || 1);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.showToast(
          extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر تحميل قائمة الوكلاء' : 'Failed to load staff list'),
          'error'
        );
      }
    });
  }

  onActiveFilterChange(): void {
    this.currentPage = 1;
    this.loadUsers();
  }

  onPageSizeChange(): void {
    this.currentPage = 1;
    this.loadUsers();
  }

  onPageChange(newPage: number): void {
    if (newPage < 1 || newPage > this.totalPages()) return;
    this.currentPage = newPage;
    this.loadUsers();
  }

  hasActiveFilters(): boolean {
    return !!(this.searchQuery || this.selectedRole || this.selectedActiveStatus !== '');
  }

  resetFilters(): void {
    this.searchQuery = '';
    this.selectedRole = '';
    this.searchTerm.set('');
    this.roleFilter.set('');
    this.selectedActiveStatus = '';
    this.currentPage = 1;
    this.loadUsers();
  }

  openCreateModal(): void {
    this.newUser = {
      email: '',
      password: '',
      fullName: '',
      role: 'Agent',
      officePhone: ''
    };
    this.createErrorMessage.set(null);
    this.showCreateModal.set(true);
  }

  closeCreateModal(): void {
    this.showCreateModal.set(false);
    this.createErrorMessage.set(null);
  }

  submitCreateUser(): void {
    const fullName = this.newUser.fullName?.trim();
    const email = this.newUser.email?.trim();
    const password = this.newUser.password || '';

    if (!fullName || !email || !password) {
      this.createErrorMessage.set(this.i18n.isRtl() ? 'يرجى ملء جميع الحقول المطلوبة' : 'Please fill in all required fields.');
      return;
    }

    if (password.length < 8) {
      this.createErrorMessage.set(this.i18n.isRtl() ? 'كلمة المرور يجب أن لا تقل عن 8 أحرف' : 'Password must be at least 8 characters.');
      return;
    }

    this.isSubmitting.set(true);
    this.createErrorMessage.set(null);

    this.usersService.createUser({
      fullName,
      email,
      password,
      role: this.newUser.role,
      officePhone: this.newUser.officePhone?.trim() || undefined
    }).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.closeCreateModal();
        this.showToast(this.i18n.isRtl() ? 'تم إنشاء حساب الوكيل بنجاح!' : 'Staff account created!', 'success');
        this.loadUsers();
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.createErrorMessage.set(
          extractApiErrorMessage(err, this.i18n.isRtl() ? 'حدث خطأ أثناء إنشاء الحساب' : 'Failed to create account')
        );
      }
    });
  }

  promptToggleActive(user: UserDto): void {
    this.userToToggle.set(user);
  }

  cancelToggleActive(): void {
    this.userToToggle.set(null);
    this.isToggling.set(false);
  }

  confirmToggleActive(): void {
    const user = this.userToToggle();
    if (!user) return;

    this.isToggling.set(true);
    const nextState = !user.isActive;

    this.usersService.patchUser(user.id, { isActive: nextState }).subscribe({
      next: () => {
        this.isToggling.set(false);
        const msg = nextState
          ? (this.i18n.isRtl()
              ? `تم تفعيل حساب الوكيل (${user.fullName}) بنجاح.`
              : `Account (${user.fullName}) reactivated.`)
          : (this.i18n.isRtl()
              ? `تم تعطيل حساب الوكيل (${user.fullName}) وإلغاء كافة الجلسات النشطة فورياً.`
              : `Account (${user.fullName}) deactivated and active sessions revoked.`);
        this.userToToggle.set(null);
        this.showToast(msg, 'success');
        this.loadUsers();
      },
      error: (err) => {
        this.isToggling.set(false);
        this.showToast(
          extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر تحديث حالة الحساب' : 'Failed to update account status'),
          'error'
        );
      }
    });
  }

  getInitials(name: string): string {
    if (!name) return 'U';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return parts[0].substring(0, 2).toUpperCase();
  }

  showToast(message: string, type: 'success' | 'error' = 'success'): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastMessage.set(message);
    this.toastType.set(type);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set(null);
    }, 4000);
  }
}
