import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { PropertiesService, PropertyFilterParams } from '../../core/services/properties.service';
import { ScansService } from '../../core/services/scans.service';
import { AuthService } from '../../core/services/auth.service';
import { I18nService } from '../../core/services/i18n.service';
import { BrandingThemeService } from '../../core/services/branding-theme.service';
import { API_CONFIG } from '../../core/config/api.config';
import { extractApiErrorMessage } from '../../core/utils/api-error.util';
import { RevealOnScrollDirective, TextLineRevealDirective } from '../../shared/motion';
import {
  PropertyDto,
  PropertyInternalDto,
  CreatePropertyRequestDto,
  ShareLinkDto
} from '../../core/models/property.model';
import {
  ScanJobDto,
  isGlbOutputKey,
  normalizeScanJobStatus,
  normalizeScanRoomStatus
} from '../../core/models/scan.model';

@Component({
  selector: 'app-properties-crm',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, RevealOnScrollDirective, TextLineRevealDirective],
  host: {
    '(document:keydown.escape)': 'onEscapeKey()'
  },
  template: `
    <div class="crm-page stk" [attr.dir]="i18n.dir()">
      <!-- Editorial Header -->
      <header class="crm-hero">
        <div class="crm-hero-copy">
          <div class="crm-eyebrow type-eyebrow fx" appRevealOnScroll [revealStaggerIndex]="0">
            <span class="dot" aria-hidden="true"></span>
            <span dir="auto">{{ brandingTheme.branding()?.displayName || i18n.t('app.title') }}</span>
            <span class="sep" aria-hidden="true">·</span>
            <span>CRM</span>
          </div>

          <div class="title-row fx">
            <h1 class="crm-title type-h2" appTextLineReveal [revealStaggerIndex]="1">
              <span class="re-text-reveal__line">
                {{ isAr() ? 'إدارة العقارات والعملاء' : 'Properties CRM' }}
              </span>
            </h1>
            <span class="count-pill tag ref-latin">{{ totalCount() }}</span>
            <span class="role-pill tag" [class.is-admin]="authService.isAdmin()">
              {{ authService.isAdmin() ? (isAr() ? 'مدير النظام' : 'ADMIN') : (isAr() ? 'وكيل عقاري' : 'AGENT') }}
            </span>
          </div>

          <p class="crm-subtitle">
            {{
              isAr()
                ? 'سجل العقارات وتفاصيل الملاك المحمية وروابط المعاينة ثلاثية الأبعاد'
                : 'Property inventory, isolated owner details, and 3D tour share links'
            }}
          </p>
        </div>

        <button type="button" class="crm-cta-primary bt" (click)="openCreateModal()" appRevealOnScroll [revealStaggerIndex]="1">
          <span class="cta-dot" aria-hidden="true"></span>
          <span>{{ isAr() ? '+ إضافة عقار جديد' : '+ New Property' }}</span>
          <svg class="ico-sm ref-dir-flip" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12h14m-6-6 6 6-6 6" />
          </svg>
        </button>
      </header>

      <!-- Obsidian Filter & Search Toolbar -->
      <section class="crm-toolbar stk" appRevealOnScroll [revealStaggerIndex]="1">
        <div class="search-wrap">
          <svg class="search-ico" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M21 21l-4.35-4.35M17 11a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z" />
          </svg>
          <input
            type="text"
            [(ngModel)]="searchQuery"
            (ngModelChange)="onFilterChange()"
            class="crm-input search-input"
            [placeholder]="isAr() ? 'بحث بالعنوان، الحي، المدينة...' : 'Search title, district, city...'"
          />
          @if (searchQuery) {
            <button type="button" class="clear-x" (click)="searchQuery = ''; onFilterChange()" [attr.aria-label]="isAr() ? 'مسح البحث' : 'Clear search'">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>
          }
        </div>

        <div class="filters-row fx">
          <input
            type="text"
            [(ngModel)]="selectedDistrict"
            (ngModelChange)="onFilterChange()"
            class="crm-input filter-ctrl"
            [placeholder]="isAr() ? 'تصفية بالحي...' : 'Filter district...'"
          />

          <select [(ngModel)]="selectedStatus" (ngModelChange)="onFilterChange()" class="crm-input filter-ctrl" data-testid="filter-status-select" [attr.aria-label]="isAr() ? 'الحالة' : 'Status'">
            <option value="">{{ isAr() ? 'جميع الحالات' : 'All Statuses' }}</option>
            <option value="Active">{{ isAr() ? 'نشط (Active)' : 'Active' }}</option>
            <option value="Draft">{{ isAr() ? 'مسودة (Draft)' : 'Draft' }}</option>
            <option value="Reserved">{{ isAr() ? 'محجوز (Reserved)' : 'Reserved' }}</option>
            <option value="Sold">{{ isAr() ? 'تم البيع (Sold)' : 'Sold' }}</option>
            <option value="Rented">{{ isAr() ? 'تم التأجير (Rented)' : 'Rented' }}</option>
            <option value="Archived">{{ isAr() ? 'مؤرشف (Archived)' : 'Archived' }}</option>
          </select>

          <select [(ngModel)]="selectedListingType" (ngModelChange)="onFilterChange()" class="crm-input filter-ctrl" data-testid="filter-type-select" [attr.aria-label]="isAr() ? 'نوع العرض' : 'Listing Type'">
            <option value="">{{ isAr() ? 'الكل (بيع وإيجار)' : 'Sale & Rent' }}</option>
            <option value="Sale">{{ isAr() ? 'للبيع (Sale)' : 'For Sale' }}</option>
            <option value="Rent">{{ isAr() ? 'للإيجار (Rent)' : 'For Rent' }}</option>
          </select>

          <select [(ngModel)]="pageSize" (ngModelChange)="onPageSizeChange()" class="crm-input filter-ctrl size-ctrl" [attr.aria-label]="isAr() ? 'عدد العناصر' : 'Page Size'">
            <option [ngValue]="10">{{ isAr() ? '10 / صفحة' : '10 / page' }}</option>
            <option [ngValue]="25">{{ isAr() ? '25 / صفحة' : '25 / page' }}</option>
            <option [ngValue]="50">{{ isAr() ? '50 / صفحة' : '50 / page' }}</option>
          </select>

          @if (hasActiveFilters()) {
            <button type="button" class="crm-btn-ghost bt reset-btn" data-testid="reset-filters-btn" (click)="resetFilters()">
              <svg class="ico-sm" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8m0 0V3m0 5h5" />
              </svg>
              <span>{{ isAr() ? 'إعادة ضبط' : 'Reset' }}</span>
            </button>
          }
        </div>
      </section>

      <!-- Desktop Table + Mobile Stacked Cards -->
      <section class="crm-list-shell">
        <div class="table-wrap">
          <table class="crm-table">
            <thead>
              <tr>
                <th>{{ isAr() ? 'العقار' : 'Property' }}</th>
                <th>{{ isAr() ? 'الحي' : 'District' }}</th>
                <th>{{ isAr() ? 'النوع' : 'Type' }}</th>
                <th>{{ isAr() ? 'السعر' : 'Price' }}</th>
                <th>{{ isAr() ? 'المواصفات' : 'Specs' }}</th>
                <th>{{ isAr() ? 'التشطيب' : 'Finishing' }}</th>
                <th>{{ isAr() ? 'الحالة' : 'Status' }}</th>
                <th>{{ isAr() ? 'المالك' : 'Owner PII' }}</th>
                <th>{{ isAr() ? 'الإجراءات' : 'Actions' }}</th>
              </tr>
            </thead>
            <tbody>
              @if (isLoading()) {
                @for (n of [1, 2, 3, 4, 5]; track n) {
                  <tr class="skel-row"><td colspan="9"><div class="skel-bar"></div></td></tr>
                }
              } @else if (properties().length === 0) {
                <tr>
                  <td colspan="9" class="empty-cell">
                    <div class="empty-state">
                      <svg class="empty-ico" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9 21v-6h6v6" />
                      </svg>
                      <p>{{ isAr() ? 'لا توجد عقارات مطابقة لمعايير البحث' : 'No properties match your filters' }}</p>
                      @if (hasActiveFilters()) {
                        <button type="button" class="crm-btn-ghost bt" (click)="resetFilters()">
                          {{ isAr() ? 'إعادة ضبط الفلاتر' : 'Reset Filters' }}
                        </button>
                      }
                    </div>
                  </td>
                </tr>
              } @else {
                @for (prop of properties(); track prop.id) {
                  <tr class="prop-row" (click)="openDetailDrawer(prop)">
                    <td>
                      <div class="prop-name" dir="auto">{{ prop.title }}</div>
                      <div class="prop-city" dir="auto">{{ prop.city }}</div>
                    </td>
                    <td dir="auto">{{ prop.district }}</td>
                    <td>
                      <span class="pill tag" [class.is-sale]="prop.listingType === 'Sale'" [class.is-rent]="prop.listingType === 'Rent'">
                        {{ getListingTypeLabel(prop.listingType) }}
                      </span>
                    </td>
                    <td class="price-val ref-latin">{{ prop.price.toLocaleString() }} {{ prop.currency }}</td>
                    <td class="specs-val tabular">
                      {{ prop.areaSqm }} {{ isAr() ? 'م²' : 'm²' }} · {{ prop.roomsCount }} {{ isAr() ? 'غ' : 'bd' }} · {{ prop.bathroomsCount }} {{ isAr() ? 'ح' : 'ba' }}
                    </td>
                    <td class="muted">{{ getFinishingLabel(prop.finishingType) }}</td>
                    <td>
                      <span class="status-pill tag" [ngClass]="getStatusBadgeClass(prop.status)">
                        {{ getStatusLabel(prop.status) }}
                      </span>
                    </td>
                    <td>
                      @if (canViewPii(prop)) {
                        <span class="pii-pill tag is-open">
                          <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V7a5 5 0 0 1 9.9-1M5 11h14v10H5z" /></svg>
                          {{ isAr() ? 'متاح' : 'Open' }}
                        </span>
                      } @else {
                        <span class="pii-pill tag is-locked">
                          <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z" /></svg>
                          {{ isAr() ? 'محجوب' : 'Locked' }}
                        </span>
                      }
                    </td>
                    <td (click)="$event.stopPropagation()">
                      <div class="actions-cell fx">
                        <button type="button" class="crm-action-btn bt" (click)="openDetailDrawer(prop)">
                          <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" /></svg>
                          <span>{{ isAr() ? 'التفاصيل' : 'Details' }}</span>
                        </button>
                        <button type="button" class="crm-action-btn bt is-accent" (click)="generateShareLink(prop.id)">
                          <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l2.5-2.5a5 5 0 0 0-7-7l-1.5 1.5M14 11a5 5 0 0 0-7.5-.5L4 13a5 5 0 0 0 7 7l1.5-1.5" /></svg>
                          <span>{{ isAr() ? 'مشاركة' : 'Share' }}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>

        <!-- Mobile Stacked Editorial Cards -->
        <div class="mobile-cards stk">
          @if (isLoading()) {
            @for (n of [1, 2, 3]; track n) {
              <div class="m-card skel-card"><div class="skel-bar"></div></div>
            }
          } @else if (properties().length === 0) {
            <div class="empty-state m-empty">
              <p>{{ isAr() ? 'لا توجد عقارات مطابقة لمعايير البحث' : 'No properties match your filters' }}</p>
              @if (hasActiveFilters()) {
                <button type="button" class="crm-btn-ghost" (click)="resetFilters()">
                  {{ isAr() ? 'إعادة ضبط الفلاتر' : 'Reset Filters' }}
                </button>
              }
            </div>
          } @else {
            @for (prop of properties(); track prop.id) {
              <article class="m-card stk" (click)="openDetailDrawer(prop)">
                <div class="m-head">
                  <div class="m-title-wrap">
                    <h3 dir="auto">{{ prop.title }}</h3>
                    <span class="prop-city" dir="auto">{{ prop.city }} · {{ prop.district }}</span>
                  </div>
                  <span class="status-pill tag" [ngClass]="getStatusBadgeClass(prop.status)">
                    {{ getStatusLabel(prop.status) }}
                  </span>
                </div>

                <div class="m-mid">
                  <strong class="price-val ref-latin">{{ prop.price.toLocaleString() }} {{ prop.currency }}</strong>
                  <div class="m-tags fx">
                    <span class="pill tag" [class.is-sale]="prop.listingType === 'Sale'" [class.is-rent]="prop.listingType === 'Rent'">
                      {{ getListingTypeLabel(prop.listingType) }}
                    </span>
                    <span class="pii-pill tag" [class.is-open]="canViewPii(prop)" [class.is-locked]="!canViewPii(prop)">
                      {{ canViewPii(prop) ? (isAr() ? 'متاح' : 'Open') : (isAr() ? 'محجوب' : 'Locked') }}
                    </span>
                  </div>
                </div>

                <div class="m-specs tabular">
                  {{ prop.areaSqm }} {{ isAr() ? 'م²' : 'm²' }} · {{ prop.roomsCount }} {{ isAr() ? 'غرف' : 'beds' }} · {{ prop.bathroomsCount }} {{ isAr() ? 'حمام' : 'baths' }} · {{ getFinishingLabel(prop.finishingType) }}
                </div>

                <div class="m-actions fx" (click)="$event.stopPropagation()">
                  <button type="button" class="crm-action-btn bt" (click)="openDetailDrawer(prop)">
                    {{ isAr() ? 'التفاصيل' : 'Details' }}
                  </button>
                  <button type="button" class="crm-action-btn bt is-accent" (click)="generateShareLink(prop.id)">
                    {{ isAr() ? 'مشاركة' : 'Share' }}
                  </button>
                </div>
              </article>
            }
          }
        </div>

        <!-- Pagination -->
        <div class="pagination-bar">
          <div class="page-info tabular">
            @if (isAr()) {
              إظهار {{ properties().length }} من إجمالي {{ totalCount() }} عقار (صفحة {{ currentPage }} من {{ totalPages() || 1 }})
            } @else {
              Showing {{ properties().length }} of {{ totalCount() }} properties (Page {{ currentPage }} of {{ totalPages() || 1 }})
            }
          </div>
          <div class="page-nav fx">
            <button type="button" class="crm-btn-ghost bt sm" [disabled]="currentPage <= 1 || isLoading()" (click)="onPageChange(currentPage - 1)">
              {{ isAr() ? 'السابق' : 'Prev' }}
            </button>
            <span class="page-num ref-latin">{{ currentPage }}</span>
            <button type="button" class="crm-btn-ghost bt sm" [disabled]="currentPage >= totalPages() || isLoading()" (click)="onPageChange(currentPage + 1)">
              {{ isAr() ? 'التالي' : 'Next' }}
            </button>
          </div>
        </div>
      </section>

      <!-- DETAIL DRAWER -->
      @if (selectedProperty()) {
        <div class="crm-mask" (click)="closeDetailDrawer()">
          <aside class="crm-drawer" (click)="$event.stopPropagation()" [attr.data-dir]="i18n.dir()">
            <div class="box-head">
              <div class="head-copy">
                <h2 dir="auto">{{ detailedProperty()?.title || selectedProperty()!.title }}</h2>
                <div class="sub-head">
                  <span class="status-pill tag" [ngClass]="getStatusBadgeClass(selectedProperty()!.status)">
                    {{ getStatusLabel(selectedProperty()!.status) }}
                  </span>
                  <span class="ref-latin muted">ID: {{ selectedProperty()!.id.substring(0, 8) }}</span>
                </div>
              </div>
              <button type="button" class="close-circle" (click)="closeDetailDrawer()" [attr.aria-label]="isAr() ? 'إغلاق' : 'Close'">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>

            <div class="box-body stk">
              @if (isDetailLoading()) {
                <div class="skel-stack">
                  <div class="skel-bar tall"></div>
                  <div class="skel-bar tall"></div>
                </div>
              } @else {
                @let detail = detailedProperty();
                <div class="sec-card">
                  <div class="sec-head fx">
                    <h3>{{ isAr() ? 'المواصفات العامة للعقار' : 'General Specifications' }}</h3>
                    @if (canViewPii(selectedProperty()!) && detail) {
                      <div class="sec-actions fx">
                        <select
                          class="crm-input status-sel"
                          data-testid="drawer-status-select"
                          [ngModel]="detail.status"
                          [disabled]="isUpdatingStatus()"
                          (ngModelChange)="updatePropertyStatus(detail, $event)"
                          [attr.aria-label]="isAr() ? 'تحديث حالة العقار' : 'Update property status'"
                        >
                          @if (detail.status === 'Draft') {
                            <option value="Draft">{{ isAr() ? 'مسودة (Draft)' : 'Draft' }}</option>
                          }
                          <option value="Active">{{ isAr() ? 'نشط (Active)' : 'Active' }}</option>
                          <option value="Reserved">{{ isAr() ? 'محجوز (Reserved)' : 'Reserved' }}</option>
                          <option value="Sold">{{ isAr() ? 'تم البيع (Sold)' : 'Sold' }}</option>
                          <option value="Rented">{{ isAr() ? 'تم التأجير (Rented)' : 'Rented' }}</option>
                          <option value="Archived">{{ isAr() ? 'مؤرشف (Archived)' : 'Archived' }}</option>
                        </select>
                        <button type="button" class="crm-action-btn bt" (click)="openEditModal(detail)">
                          <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" /></svg>
                          <span>{{ isAr() ? 'تعديل' : 'Edit' }}</span>
                        </button>
                      </div>
                    }
                  </div>

                  <div class="grid-2">
                    <div class="spec-tile">
                      <span class="lbl">{{ isAr() ? 'السعر' : 'Price' }}</span>
                      <strong class="val price ref-latin">{{ (detail?.price ?? selectedProperty()!.price).toLocaleString() }} {{ detail?.currency || selectedProperty()!.currency }}</strong>
                    </div>
                    <div class="spec-tile">
                      <span class="lbl">{{ isAr() ? 'المساحة' : 'Area' }}</span>
                      <strong class="val tabular ref-latin">{{ detail?.areaSqm ?? selectedProperty()!.areaSqm }} m²</strong>
                    </div>
                    <div class="spec-tile">
                      <span class="lbl">{{ isAr() ? 'نوع العرض' : 'Listing Type' }}</span>
                      <span class="val">{{ getListingTypeLabel(detail?.listingType || selectedProperty()!.listingType) }}</span>
                    </div>
                    <div class="spec-tile">
                      <span class="lbl">{{ isAr() ? 'المدينة والحي' : 'City & District' }}</span>
                      <span class="val" dir="auto">{{ detail?.city || selectedProperty()!.city }} - {{ detail?.district || selectedProperty()!.district }}</span>
                    </div>
                    <div class="spec-tile">
                      <span class="lbl">{{ isAr() ? 'الغرف والحمامات والدور' : 'Rooms / Baths / Floor' }}</span>
                      <span class="val tabular">
                        {{ detail?.roomsCount ?? selectedProperty()!.roomsCount }} · {{ detail?.bathroomsCount ?? selectedProperty()!.bathroomsCount }} · {{ isAr() ? 'دور' : 'F' }} {{ detail?.floorNumber ?? selectedProperty()!.floorNumber }}
                      </span>
                    </div>
                    <div class="spec-tile">
                      <span class="lbl">{{ isAr() ? 'التشطيب' : 'Finishing' }}</span>
                      <span class="val">{{ getFinishingLabel(detail?.finishingType || selectedProperty()!.finishingType) }}</span>
                    </div>
                  </div>

                  @if (detail?.publicDescription || selectedProperty()!.publicDescription) {
                    <div class="desc-tile" dir="auto">
                      <span class="lbl">{{ isAr() ? 'الوصف العام' : 'Description' }}</span>
                      <p>{{ detail?.publicDescription || selectedProperty()!.publicDescription }}</p>
                    </div>
                  }

                  <div class="tour-strip">
                    <div class="tour-meta">
                      <div class="tour-heading">
                        <svg class="ico-sm brand-ico" viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 10L3 7m9 5 9-5m-9 5v10" />
                        </svg>
                        <strong>{{ isAr() ? 'الجولة الافتراضية 3D' : '3D Virtual Tour' }}</strong>
                      </div>
                      <p class="tour-sub">
                        @if (verifiedPublishedScan()) {
                          {{ isAr() ? 'حالة المسح:' : 'Scan status:' }} {{ getScanStatusLabel(verifiedPublishedScan()!.status) }}
                        } @else if (hasPublishedScan()) {
                          {{ isAr() ? 'توجد جولة 3D منشورة لهذا العقار' : 'Published 3D tour available' }}
                        } @else if (latestScan()) {
                          {{ isAr() ? 'حالة المسح:' : 'Scan status:' }} {{ getScanStatusLabel(latestScan()!.status) }}
                        } @else {
                          {{ isAr() ? 'لم يتم تسجيل جلسة مسح 3D بعد' : 'No 3D scan session recorded yet' }}
                        }
                      </p>
                    </div>
                    <div class="tour-btns fx">
                      @if (hasGlbRooms()) {
                        <a [routerLink]="['/studio/property', selectedProperty()!.id]" class="crm-action-btn bt">
                          {{ isAr() ? 'الاستوديو 3D' : '3D Studio' }}
                        </a>
                      } @else if (latestScan()) {
                        <a [routerLink]="['/studio', latestScan()!.id]" class="crm-action-btn bt">
                          {{ isAr() ? 'الاستوديو 3D' : '3D Studio' }}
                        </a>
                      }
                      @if (verifiedPublishedScan()) {
                        <a [routerLink]="['/scans']" [queryParams]="{ propertyId: selectedProperty()!.id, scanId: verifiedPublishedScan()!.id }" class="crm-action-btn bt">
                          {{ isAr() ? 'مراقبة المسح' : 'Scan Monitor' }}
                        </a>
                      } @else if (hasPublishedScan() || hasGlbRooms()) {
                        <a [routerLink]="['/scans']" [queryParams]="{ propertyId: selectedProperty()!.id }" class="crm-action-btn bt">
                          {{ isAr() ? 'مراقبة المسح' : 'Scan Monitor' }}
                        </a>
                      } @else if (latestScan()) {
                        <a [routerLink]="['/scans']" [queryParams]="{ propertyId: selectedProperty()!.id, scanId: latestScan()!.id }" class="crm-action-btn bt">
                          {{ isAr() ? 'مراقبة المسح' : 'Scan Monitor' }}
                        </a>
                      }
                      @if (scansHasMore()) {
                        <button type="button" class="crm-action-btn bt" [disabled]="isLoadingOlderScans()" (click)="loadOlderPropertyScans()">
                          {{ isLoadingOlderScans() ? (isAr() ? 'جاري التحميل...' : 'Loading...') : (isAr() ? 'جلسات أقدم' : 'Older scans') }}
                        </button>
                      }
                      <button type="button" class="crm-cta-primary bt sm" (click)="generateShareLink(selectedProperty()!.id)">
                        {{ isAr() ? 'رابط مشاركة' : 'Share Link' }}
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Private Owner Details (PII) -->
                <div class="sec-card pii-card">
                  <div class="sec-head fx">
                    <h3 class="pii-title">
                      <svg class="ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /></svg>
                      <span>{{ isAr() ? 'بيانات المالك والموقع (معزولة)' : 'Private Owner Details (PII)' }}</span>
                    </h3>
                    <span class="pii-pill tag" [class.is-open]="canViewPii(selectedProperty()!)" [class.is-locked]="!canViewPii(selectedProperty()!)">
                      {{ canViewPii(selectedProperty()!) ? (isAr() ? 'مصرح' : 'Authorized') : (isAr() ? 'محجوب' : 'Restricted') }}
                    </span>
                  </div>

                  @if (canViewPii(selectedProperty()!) && detail) {
                    <div class="grid-2">
                      <div class="spec-tile">
                        <span class="lbl">{{ isAr() ? 'اسم المالك' : 'Owner Name' }}</span>
                        <strong class="val" dir="auto">{{ detail.ownerName || '—' }}</strong>
                      </div>
                      <div class="spec-tile">
                        <span class="lbl">{{ isAr() ? 'هاتف المالك' : 'Owner Phone' }}</span>
                        <div class="phone-row fx">
                          <a [href]="'tel:' + detail.ownerPhone" class="phone-link ltr">{{ detail.ownerPhone }}</a>
                          @if (detail.ownerPhone) {
                            <button type="button" class="crm-action-btn bt" (click)="copyText(detail.ownerPhone, isAr() ? 'تم نسخ رقم الهاتف' : 'Phone copied')">
                              {{ isAr() ? 'نسخ' : 'Copy' }}
                            </button>
                          }
                        </div>
                      </div>
                      <div class="spec-tile col-span-2">
                        <span class="lbl">{{ isAr() ? 'العنوان الدقيق' : 'Exact Street Address' }}</span>
                        <strong class="val" dir="auto">{{ detail.exactStreetAddress || '—' }}</strong>
                      </div>
                      @if (hasLocation(detail)) {
                        <div class="spec-tile col-span-2">
                          <span class="lbl">{{ isAr() ? 'الموقع الجغرافي' : 'Geolocation' }}</span>
                          <div class="loc-row fx">
                            <span class="loc-ok">
                              <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Zm0-9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" /></svg>
                              <span class="ltr">{{ detail.latitude ?? '—' }}, {{ detail.longitude ?? '—' }}</span>
                            </span>
                            <a [href]="getMapsHref(detail)" target="_blank" rel="noopener noreferrer" class="crm-action-btn bt is-accent">
                              {{ isAr() ? 'فتح على الخريطة' : 'Open Maps' }}
                            </a>
                          </div>
                        </div>
                      }
                      @if (detail.internalNotes) {
                        <div class="spec-tile col-span-2">
                          <span class="lbl">{{ isAr() ? 'ملاحظات داخلية' : 'Internal Notes' }}</span>
                          <p class="notes-txt" dir="auto">{{ detail.internalNotes }}</p>
                        </div>
                      }
                    </div>
                  } @else {
                    <div class="locked-box">
                      <svg class="empty-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z" /></svg>
                      <h4>{{ isAr() ? 'بيانات المالك محجوبة ومشفرة' : 'Owner details are restricted' }}</h4>
                      <p>{{ isAr() ? 'تظهر حصرياً لمدير النظام أو الوكيل المكلّف.' : 'Visible only to Admins or the assigned agent.' }}</p>
                    </div>
                  }
                </div>
              }
            </div>

            <div class="box-foot">
              <button type="button" class="crm-btn-ghost bt" (click)="closeDetailDrawer()">{{ isAr() ? 'إغلاق' : 'Close' }}</button>
            </div>
          </aside>
        </div>
      }

      <!-- CREATE / EDIT PROPERTY MODAL -->
      @if (showFormModal()) {
        <div class="crm-mask centered" (click)="closeFormModal()">
          <div class="crm-modal large" (click)="$event.stopPropagation()">
            <div class="box-head">
              <div class="head-copy">
                <h2>{{ editingPropertyId() ? (isAr() ? 'تعديل بيانات العقار' : 'Edit Property') : (isAr() ? 'إضافة عقار جديد' : 'Add New Property') }}</h2>
                <p class="sub-head muted">{{ isAr() ? 'أدخل المواصفات العامة وبيانات المالك المعزولة' : 'Public specifications and isolated owner details' }}</p>
              </div>
              <button type="button" class="close-circle" (click)="closeFormModal()" [attr.aria-label]="isAr() ? 'إغلاق' : 'Close'">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>

            @if (formErrorMessage()) {
              <div class="err-banner" role="alert">
                <svg class="ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" /></svg>
                <span>{{ formErrorMessage() }}</span>
              </div>
            }

            <form (ngSubmit)="submitPropertyForm()" class="form-body stk">
              <div class="sec-card">
                <h3>{{ isAr() ? 'المواصفات العامة (Public)' : 'Public Specifications' }}</h3>
                <div class="grid-2">
                  <div class="form-row col-span-2">
                    <label>{{ isAr() ? 'عنوان العقار *' : 'Title *' }}</label>
                    <input type="text" [(ngModel)]="propertyForm.title" name="title" class="crm-input" maxlength="300" required />
                  </div>
                  <div class="form-row">
                    <label>{{ isAr() ? 'نوع العرض *' : 'Listing Type *' }}</label>
                    <select [(ngModel)]="propertyForm.listingType" name="listingType" class="crm-input" required>
                      <option value="Sale">{{ isAr() ? 'للبيع (Sale)' : 'Sale' }}</option>
                      <option value="Rent">{{ isAr() ? 'للإيجار (Rent)' : 'Rent' }}</option>
                    </select>
                  </div>
                  <div class="form-row">
                    <label>{{ isAr() ? 'السعر المطلوب *' : 'Price *' }}</label>
                    <div class="addon-row">
                      <input type="number" [(ngModel)]="propertyForm.price" name="price" class="crm-input tabular" min="1" required />
                      <select [(ngModel)]="propertyForm.currency" name="currency" class="crm-input cur-sel">
                        <option value="EGP">EGP</option>
                        <option value="USD">USD</option>
                        <option value="SAR">SAR</option>
                      </select>
                    </div>
                  </div>
                  <div class="form-row">
                    <label>{{ isAr() ? 'المدينة *' : 'City *' }}</label>
                    <input type="text" [(ngModel)]="propertyForm.city" name="city" class="crm-input" maxlength="100" required />
                  </div>
                  <div class="form-row">
                    <label>{{ isAr() ? 'الحي / المنطقة *' : 'District *' }}</label>
                    <input type="text" [(ngModel)]="propertyForm.district" name="district" class="crm-input" maxlength="100" required />
                  </div>
                  <div class="form-row">
                    <label>{{ isAr() ? 'المساحة (م²) *' : 'Area (m²) *' }}</label>
                    <input type="number" [(ngModel)]="propertyForm.areaSqm" name="areaSqm" class="crm-input tabular" min="1" step="1" required />
                  </div>
                  <div class="form-row">
                    <label>{{ isAr() ? 'الدور' : 'Floor' }}</label>
                    <input type="number" [(ngModel)]="propertyForm.floorNumber" name="floor" class="crm-input tabular" min="-5" max="200" />
                  </div>
                  <div class="form-row">
                    <label>{{ isAr() ? 'الغرف' : 'Rooms' }}</label>
                    <input type="number" [(ngModel)]="propertyForm.roomsCount" name="rooms" class="crm-input tabular" min="0" />
                  </div>
                  <div class="form-row">
                    <label>{{ isAr() ? 'الحمامات' : 'Baths' }}</label>
                    <input type="number" [(ngModel)]="propertyForm.bathroomsCount" name="baths" class="crm-input tabular" min="0" />
                  </div>
                  <div class="form-row col-span-2">
                    <label>{{ isAr() ? 'التشطيب' : 'Finishing' }}</label>
                    <select [(ngModel)]="propertyForm.finishingType" name="finishing" class="crm-input">
                      <option value="UltraSuperLux">{{ isAr() ? 'ألترا سوبر لوكس' : 'Ultra Super Lux' }}</option>
                      <option value="Deluxe">{{ isAr() ? 'ديلوكس فاخر' : 'Deluxe' }}</option>
                      <option value="FullyFinished">{{ isAr() ? 'تشطيب كامل' : 'Fully Finished' }}</option>
                      <option value="SemiFinished">{{ isAr() ? 'نصف تشطيب' : 'Semi Finished' }}</option>
                      <option value="CoreAndShell">{{ isAr() ? 'طوب أحمر / عظم' : 'Core & Shell' }}</option>
                    </select>
                  </div>
                  @if (editingPropertyId()) {
                    <div class="form-row col-span-2">
                      <label>{{ isAr() ? 'حالة العقار' : 'Property Status' }}</label>
                      <select [(ngModel)]="propertyForm.status" name="status" class="crm-input" data-testid="edit-status-select">
                        <option value="Draft">Draft</option>
                        <option value="Active">Active</option>
                        <option value="Reserved">Reserved</option>
                        <option value="Sold">Sold</option>
                        <option value="Rented">Rented</option>
                        <option value="Archived">Archived</option>
                      </select>
                    </div>
                  }
                  <div class="form-row col-span-2">
                    <label>{{ isAr() ? 'الوصف العام' : 'Public Description' }}</label>
                    <textarea [(ngModel)]="propertyForm.publicDescription" name="desc" class="crm-input" rows="2"></textarea>
                  </div>
                </div>
              </div>

              <div class="sec-card pii-card">
                <h3 class="pii-title">
                  <svg class="ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /></svg>
                  <span>{{ isAr() ? 'بيانات المالك والموقع الدقيق (PII)' : 'Private Owner Details & GPS (PII)' }}</span>
                </h3>
                <div class="grid-2">
                  <div class="form-row">
                    <label>{{ isAr() ? 'اسم المالك *' : 'Owner Name *' }}</label>
                    <input type="text" [(ngModel)]="propertyForm.ownerName" name="ownerName" class="crm-input" maxlength="200" required />
                  </div>
                  <div class="form-row">
                    <label>{{ isAr() ? 'رقم هاتف المالك *' : 'Owner Phone *' }}</label>
                    <input type="tel" [(ngModel)]="propertyForm.ownerPhone" name="ownerPhone" class="crm-input ltr" maxlength="50" required />
                  </div>
                  <div class="form-row col-span-2">
                    <label>{{ isAr() ? 'العنوان التفصيلي الدقيق *' : 'Exact Street Address *' }}</label>
                    <input type="text" [(ngModel)]="propertyForm.exactStreetAddress" name="address" class="crm-input" maxlength="500" required />
                  </div>
                  <div class="form-row col-span-2">
                    <label>{{ isAr() ? 'الموقع الجغرافي (GPS)' : 'Geolocation (GPS)' }}</label>
                    <div class="addon-row">
                      <button type="button" class="gps-btn" [class.captured]="hasCapturedLocation()" [disabled]="isCapturingLocation()" (click)="captureCurrentLocation()">
                        <svg class="ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Zm0-9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" /></svg>
                        <span>
                          @if (isCapturingLocation()) {
                            {{ isAr() ? 'جاري تحديد موقعك...' : 'Capturing location...' }}
                          } @else if (hasCapturedLocation()) {
                            {{ isAr() ? 'تم التقاط الموقع (تحديث)' : 'Location captured (Update)' }}
                          } @else {
                            {{ isAr() ? 'التقاط الموقع تلقائياً' : 'Capture Current Location' }}
                          }
                        </span>
                      </button>
                      @if (hasCapturedLocation()) {
                        <button type="button" class="crm-btn-ghost bt sm" (click)="clearCapturedLocation()">{{ isAr() ? 'مسح' : 'Clear' }}</button>
                      }
                    </div>
                    @if (locationError()) {
                      <small class="err-txt">{{ locationError() }}</small>
                    }
                  </div>
                  <div class="form-row col-span-2">
                    <label>{{ isAr() ? 'رابط خرائط جوجل (اختياري)' : 'Google Maps URL (optional)' }}</label>
                    <input type="url" [(ngModel)]="propertyForm.googleMapsUrl" name="mapsUrl" class="crm-input ltr" placeholder="https://maps.google.com/..." />
                  </div>
                  <div class="form-row col-span-2">
                    <label>{{ isAr() ? 'ملاحظات داخلية خاصة' : 'Internal Notes' }}</label>
                    <textarea [(ngModel)]="propertyForm.internalNotes" name="notes" class="crm-input" rows="2"></textarea>
                  </div>
                </div>
              </div>

              <div class="box-foot flush">
                <button type="button" class="crm-btn-ghost bt" (click)="closeFormModal()">{{ isAr() ? 'إلغاء' : 'Cancel' }}</button>
                <button type="submit" class="crm-cta-primary bt sm" [disabled]="isSubmitting()">
                  {{ isSubmitting() ? (isAr() ? 'جاري الحفظ...' : 'Saving...') : (editingPropertyId() ? (isAr() ? 'حفظ التعديلات' : 'Save Changes') : (isAr() ? 'حفظ العقار' : 'Save Property')) }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      <!-- SHARE LINK MODAL -->
      @if (activeShareModal()) {
        <div class="crm-mask centered" (click)="closeShareModal()">
          <div class="crm-modal" (click)="$event.stopPropagation()">
            <div class="box-head">
              <div class="head-copy">
                <h2>{{ isAr() ? 'رابط الجولة ثلاثية الأبعاد' : '3D Tour Share Link' }}</h2>
                <p class="sub-head muted">{{ isAr() ? 'رابط محمي بدون إظهار بيانات المالك' : 'Public link without exposing owner PII' }}</p>
              </div>
              <button type="button" class="close-circle" (click)="closeShareModal()" [attr.aria-label]="isAr() ? 'إغلاق' : 'Close'">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>

            <div class="share-body stk">
              <div class="addon-row">
                <input type="text" [value]="getShareUrl(activeShareModal()!)" readonly class="crm-input ltr" />
                <button type="button" class="crm-cta-primary bt sm" data-testid="copy-share-btn" (click)="copyShareUrl()">
                  @if (isShareCopied()) {
                    <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                    <span>{{ isAr() ? 'تم النسخ' : 'Copied' }}</span>
                  } @else {
                    <span>{{ isAr() ? 'نسخ' : 'Copy' }}</span>
                  }
                </button>
              </div>
              <div class="share-meta">
                <span class="tabular">{{ isAr() ? 'المشاهدات:' : 'Views:' }} <strong>{{ activeShareModal()!.viewCount }}</strong></span>
                <span class="ltr muted">Token: {{ activeShareModal()!.token.substring(0, 12) }}...</span>
              </div>
            </div>

            <div class="box-foot">
              <a [href]="getShareUrl(activeShareModal()!)" target="_blank" rel="noopener noreferrer" class="crm-action-btn bt is-accent">
                {{ isAr() ? 'فتح الجولة' : 'Open Tour' }}
              </a>
              <button type="button" class="crm-btn-ghost bt sm" (click)="closeShareModal()">{{ isAr() ? 'إغلاق' : 'Close' }}</button>
            </div>
          </div>
        </div>
      }

      @if (toastMessage()) {
        <div class="crm-toast" [class.is-error]="toastType() === 'error'" role="status">
          <span class="dot" aria-hidden="true"></span>
          <span>{{ toastMessage() }}</span>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { --l:rgba(255,255,255,.08); --lm:rgba(255,255,255,.12); --o:#141312; --i:#1c1b19; --t:#eeeae3; --m:#a49d92; --g:rgba(238,234,227,.06); --b:rgba(238,234,227,.16); --p:var(--ref-brand-primary); --a:var(--ref-brand-accent); }
    .stk,.form-row { display:flex; flex-direction:column; gap:.7rem; }
    .fx,.sub-head { display:flex; align-items:center; gap:.5rem; flex-wrap:wrap; }
    .tag { display:inline-flex; align-items:center; gap:.3rem; padding:.2rem .6rem; border-radius:999px; font-size:.72rem; font-weight:500; white-space:nowrap; border:1px solid transparent; }
    .bt { display:inline-flex; align-items:center; justify-content:center; gap:.4rem; border-radius:999px; font-weight:500; white-space:nowrap; transition:.4s ease,transform .45s var(--ease-tactile); &:disabled { opacity:.45; cursor:not-allowed; } }
    .crm-page { gap:1.35rem; font-family:var(--font-ref-stack); color:var(--t); }
    .crm-hero { display:flex; align-items:flex-end; justify-content:space-between; flex-wrap:wrap; gap:1rem; padding-bottom:1.1rem; border-bottom:1px solid var(--l); }
    .crm-hero-copy,.empty-state,.locked-box,.spec-tile,.desc-tile,.skel-stack { display:flex; flex-direction:column; }
    .crm-hero-copy { gap:.4rem; min-width:0; }
    .addon-row { display:flex; align-items:center; gap:.5rem; .cur-sel { width:88px; flex-shrink:0; } }
    .crm-eyebrow { color:var(--m); .sep { opacity:.5; } }
    .dot { width:6px; height:6px; border-radius:50%; background:var(--p); box-shadow:0 0 8px 1px color-mix(in srgb,var(--p) 55%,transparent); flex-shrink:0; }
    .crm-title { margin:0; font:300 clamp(1.85rem,1.3rem + 2vw,2.7rem)/1.2 var(--font-ref-stack); }
    .crm-subtitle,.prop-city,.m-specs,.tour-sub,.share-meta,.muted { color:var(--m); }
    .crm-subtitle { margin:0; font-size:.88rem; }
    .count-pill { font-size:.78rem; font-variant-numeric:tabular-nums; background:var(--g); border-color:var(--lm); color:var(--t); }
    .role-pill,.is-sale,.is-active,.is-open { background:#10b98121; border-color:#10b98152; color:#6ee7b7; }
    .is-admin,.is-reserved { background:#f2a33a26; border-color:#f2a33a61; color:#fcd34d; }
    .is-rent,.is-rented { background:#38bdf821; border-color:#38bdf857; color:#7dd3fc; }
    .is-sold { background:#ef444424; border-color:#ef444459; color:#fca5a5; }
    .is-archived { background:#94a3b81a; border-color:#94a3b838; color:var(--m); }
    .is-draft { background:#eeeae314; border-color:#eeeae32e; color:#d8d1c5; }
    .is-locked { background:var(--g); color:var(--m); }
    svg { fill:none; stroke:currentColor; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; flex-shrink:0; }
    .ico-sm,.search-ico,.close-circle svg { width:15px; height:15px; } .ico-xs { width:13px; height:13px; } .brand-ico { color:var(--p); } .empty-ico { width:28px; height:28px; opacity:.7; }
    .crm-cta-primary { padding:.68rem 1.25rem; background:var(--t); color:var(--i); font-size:.875rem; .cta-dot { width:7px; height:7px; border-radius:50%; background:var(--p); } &:hover:not(:disabled) { background:#f7f4ef; transform:translateY(-1px); .ico-sm { transform:translateX(3px); } } &.sm { padding:.48rem 1rem; font-size:.81rem; } }
    :host-context([dir='rtl']) .crm-cta-primary:hover:not(:disabled) .ico-sm { transform:scaleX(-1) translateX(3px); }
    .crm-btn-ghost { padding:.55rem 1rem; background:var(--g); border:1px solid var(--b); color:var(--t); font-size:.81rem; &:hover:not(:disabled) { background:var(--t); color:var(--i); border-color:var(--t); } &.sm { padding:.36rem .82rem; } }
    .crm-action-btn { padding:.36rem .68rem; border:1px solid var(--lm); background:var(--g); color:var(--t); font-size:.75rem; &:hover:not(:disabled) { background:#eeeae324; border-color:#eeeae347; transform:translateY(-1px); } &.is-accent { border-color:color-mix(in srgb,var(--p) 42%,transparent); color:var(--p); &:hover:not(:disabled) { background:var(--p); color:var(--ref-brand-contrast); } } }
    .crm-toolbar,.crm-list-shell { background:var(--i); border:1px solid var(--l); border-radius:10px; } .crm-toolbar { padding:.85rem 1rem; }
    .search-wrap { position:relative; display:flex; align-items:center; .search-ico { position:absolute; inset-inline-start:.85rem; stroke:var(--m); pointer-events:none; } }
    .crm-input { width:100%; height:42px; padding:0 .85rem; border-radius:6px; border:1px solid var(--lm); background:var(--o); color:var(--t); font:400 .875rem/1.4 var(--font-ref-stack); outline:none; transition:.4s ease; &::placeholder { color:#8a847a; } &:focus { border-color:#f2a33a; box-shadow:0 0 0 3px #f2a33a29; } option { background:var(--i); color:var(--t); } }
    select.crm-input { appearance:none; padding-inline-end:2rem; background:var(--o) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23a49d92' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right .7rem center; }
    :host-context([dir='rtl']) select.crm-input { background-position:left .7rem center; }
    textarea.crm-input { height:auto; padding:.6rem .85rem; } .search-input { padding-inline:2.4rem 2.2rem; }
    .clear-x { position:absolute; inset-inline-end:.6rem; width:26px; height:26px; border-radius:50%; color:var(--m); display:inline-flex; align-items:center; justify-content:center; svg { width:14px; height:14px; } &:hover { background:var(--l); color:var(--t); } }
    .filters-row { gap:.6rem; .filter-ctrl { flex:1 1 150px; min-width:130px; } .size-ctrl { flex:0 0 120px; min-width:110px; } .reset-btn { height:42px; border-radius:6px; } }
    .crm-list-shell { overflow:hidden; } .table-wrap { overflow-x:auto; }
    .crm-table { width:100%; border-collapse:collapse; text-align:start; th,td { padding:.78rem .72rem; } th { font-size:.72rem; font-weight:500; color:var(--m); border-bottom:1px solid var(--l); background:#14131299; white-space:nowrap; } th:first-child,td:first-child { min-width:205px; } td { font-size:.83rem; border-bottom:1px solid #ffffff0f; } .prop-row { cursor:pointer; transition:.4s ease; &:hover { background:#24221f; } &:last-child td { border-bottom:none; } } }
    .prop-name { font-weight:500; } .prop-city,.m-specs { font-size:.76rem; } .price-val { font-weight:500; color:var(--p); font-variant-numeric:tabular-nums; white-space:nowrap; text-align:start; } .specs-val { white-space:nowrap; } .tabular { font-variant-numeric:tabular-nums; }
    .mobile-cards { display:none; padding:.85rem; } .m-card { background:var(--o); border:1px solid var(--l); border-radius:10px; padding:1rem; gap:.65rem; cursor:pointer; }
    .m-head,.m-mid,.box-head,.pagination-bar,.tour-strip,.share-meta { display:flex; justify-content:space-between; align-items:center; gap:.55rem; flex-wrap:wrap; }
    .m-head,.m-mid { align-items:flex-start; } .m-title-wrap { min-width:0; h3 { margin:0; font-size:.95rem; font-weight:500; } } .m-actions .crm-action-btn { flex:1 1 0; }
    .skel-bar { height:22px; border-radius:6px; background:#eeeae314; animation:p 1.4s infinite; &.tall { height:130px; } } .skel-stack { gap:1rem; } @keyframes p { 0%,100%{opacity:.45} 50%{opacity:.9} }
    .empty-cell { padding:2.5rem 1rem !important; } .empty-state { align-items:center; gap:.75rem; color:var(--m); p { margin:0; } } .m-empty { padding:2rem 1rem; text-align:center; }
    .pagination-bar { padding:.8rem 1rem; border-top:1px solid var(--l); background:#141312a6; font-size:.8rem; color:var(--m); .page-num { min-width:28px; text-align:center; font-weight:500; color:var(--t); } }
    .crm-mask { position:fixed; inset:0; background:#0e0d0cc7; backdrop-filter:blur(8px); z-index:1000; display:flex; &.centered { align-items:center; justify-content:center; padding:1rem; } }
    .crm-drawer { position:fixed; inset:0 auto 0 0; width:100%; max-width:580px; background:var(--i); border-inline-end:1px solid var(--b); display:flex; flex-direction:column; z-index:1001; animation:inL .42s var(--ease-tactile); &[data-dir='rtl'] { inset:0 0 0 auto; animation-name:inR; } }
    @keyframes inR { from{transform:translateX(100%)} to{transform:none} } @keyframes inL { from{transform:translateX(-100%)} to{transform:none} }
    .crm-modal { width:100%; max-width:490px; max-height:92vh; background:var(--i); border:1px solid var(--b); border-radius:12px; display:flex; flex-direction:column; overflow:hidden; animation:up .35s var(--ease-editorial); &.large { max-width:740px; } }
    @keyframes up { from{opacity:0;transform:translateY(14px)} to{opacity:1;transform:none} }
    .box-head { padding:1rem 1.25rem; border-bottom:1px solid var(--l); .head-copy { min-width:0; } h2 { margin:0; font-size:1.12rem; font-weight:500; } }
    .sub-head { margin-top:.2rem; font-size:.78rem; } .close-circle { width:34px; height:34px; border-radius:50%; border:1px solid var(--b); color:var(--t); display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; &:hover { background:var(--g); } }
    .box-body,.form-body { flex:1; overflow-y:auto; padding:1.1rem 1.25rem; gap:1rem; }
    .box-foot { padding:.85rem 1.25rem; border-top:1px solid var(--l); display:flex; justify-content:flex-end; align-items:center; gap:.55rem; &.flush { position:sticky; bottom:-1.1rem; background:var(--i); margin:0 -1.25rem -1.1rem; z-index:2; } }
    .sec-card { display:flex; flex-direction:column; gap:.7rem; background:var(--o); border:1px solid var(--l); border-radius:10px; padding:1rem; h3 { margin:0; font-size:.92rem; font-weight:500; } &.pii-card { border-color:color-mix(in srgb,var(--a) 42%,var(--lm)); } }
    .pii-title { display:inline-flex; align-items:center; gap:.45rem; color:var(--a); } .sec-head { justify-content:space-between; } .status-sel { height:34px; width:auto; min-width:142px; font-size:.78rem; }
    .grid-2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.7rem; } .col-span-2 { grid-column:span 2; }
    .spec-tile,.desc-tile { background:var(--i); border:1px solid #ffffff0f; border-radius:6px; padding:.62rem .75rem; gap:.2rem; .lbl { font-size:.72rem; color:var(--m); } .val { font-size:.86rem; &.price,&.ref-latin { align-self:flex-start; } &.price { color:var(--p); font-variant-numeric:tabular-nums; } } p { margin:.15rem 0 0; font-size:.84rem; line-height:1.5; } }
    .tour-strip { background:var(--i); border:1px solid color-mix(in srgb,var(--p) 35%,transparent); border-radius:8px; padding:.78rem; }
    .tour-heading { display:inline-flex; align-items:center; gap:.45rem; font-size:.88rem; } .tour-sub { margin:.2rem 0 0; font-size:.78rem; }
    .phone-link { color:var(--a); font-weight:500; font-size:.88rem; } .loc-ok { display:inline-flex; align-items:center; gap:.35rem; font-size:.8rem; color:#6ee7b7; }
    .notes-txt { margin:0; font-size:.84rem; line-height:1.5; white-space:pre-wrap; } .locked-box { text-align:center; padding:1.3rem 1rem; align-items:center; gap:.35rem; h4 { margin:0; color:#fca5a5; } p { margin:0; font-size:.8rem; color:var(--m); } }
    .form-row { gap:.3rem; label { font-size:.75rem; color:var(--m); font-weight:500; } }
    .gps-btn { flex:1; height:42px; display:inline-flex; align-items:center; justify-content:center; gap:.45rem; border-radius:6px; background:#38bdf81f; border:1px solid #38bdf859; color:#7dd3fc; font-size:.82rem; font-weight:500; &.captured { background:#10b98124; border-color:#10b98166; color:#6ee7b7; } }
    .err-banner { margin:.85rem 1.25rem 0; padding:.65rem .9rem; border-radius:6px; background:#ef44441f; border:1px solid #ef444459; color:#fca5a5; display:flex; align-items:center; gap:.5rem; font-size:.82rem; } .err-txt { font-size:.75rem; color:#fca5a5; }
    .share-body { padding:1.25rem; } .share-meta { font-size:.8rem; }
    .crm-toast { position:fixed; bottom:1.5rem; left:50%; transform:translateX(-50%); background:var(--i); border:1px solid var(--b); color:var(--t); padding:.62rem 1.15rem; border-radius:999px; display:inline-flex; align-items:center; gap:.5rem; font-size:.84rem; font-weight:500; z-index:2000; &.is-error .dot { background:#ef4444; } }
    .ltr { direction:ltr; text-align:left; }
    @media (max-width:900px) { .table-wrap { display:none; } .mobile-cards { display:flex; } }
    @media (max-width:640px) { .crm-hero { align-items:stretch; } .crm-cta-primary { width:100%; } .filters-row .filter-ctrl,.filters-row .size-ctrl { flex:1 1 100%; } .grid-2 { grid-template-columns:1fr; } .col-span-2 { grid-column:span 1; } .addon-row { flex-wrap:wrap; } }
  `]
})
export class PropertiesCrmComponent implements OnInit {
  private readonly propertiesService = inject(PropertiesService);
  private readonly scansService = inject(ScansService);
  readonly authService = inject(AuthService);
  readonly i18n = inject(I18nService);
  readonly brandingTheme = inject(BrandingThemeService);

  readonly properties = signal<PropertyDto[]>([]);
  readonly isLoading = signal(false);
  readonly totalCount = signal(0);
  readonly totalPages = signal(1);

  searchQuery = '';
  selectedDistrict = '';
  selectedStatus = '';
  selectedListingType = '';
  currentPage = 1;
  pageSize = 10;

  readonly selectedProperty = signal<PropertyDto | null>(null);
  readonly detailedProperty = signal<PropertyInternalDto | null>(null);
  readonly propertyScans = signal<ScanJobDto[]>([]);
  readonly scansNextCursor = signal<string | null>(null);
  readonly scansHasMore = signal<boolean>(false);
  readonly isLoadingOlderScans = signal<boolean>(false);
  readonly hasPublishedScan = signal<boolean>(false);
  readonly verifiedPublishedScan = signal<ScanJobDto | null>(null);
  readonly latestScan = signal<ScanJobDto | null>(null);
  readonly hasGlbRooms = signal<boolean>(false);
  readonly isDetailLoading = signal(false);
  private activeDetailRequestSeq = 0;

  readonly showFormModal = signal(false);
  readonly editingPropertyId = signal<string | null>(null);
  readonly isSubmitting = signal(false);
  readonly isUpdatingStatus = signal(false);
  readonly formErrorMessage = signal<string | null>(null);

  readonly isCapturingLocation = signal(false);
  readonly locationError = signal<string | null>(null);

  propertyForm: CreatePropertyRequestDto = this.initEmptyPropertyForm();

  readonly activeShareModal = signal<ShareLinkDto | null>(null);
  readonly isShareCopied = signal(false);

  readonly toastMessage = signal<string | null>(null);
  readonly toastType = signal<'success' | 'error'>('success');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  isAr(): boolean {
    return this.i18n.currentLang() === 'ar';
  }

  onEscapeKey(): void {
    if (this.activeShareModal()) {
      this.closeShareModal();
    } else if (this.showFormModal()) {
      this.closeFormModal();
    } else if (this.selectedProperty()) {
      this.closeDetailDrawer();
    }
  }

  ngOnInit(): void {
    this.loadProperties();
  }

  loadProperties(): void {
    this.isLoading.set(true);
    const filters: PropertyFilterParams = {
      search: this.searchQuery.trim() || undefined,
      district: this.selectedDistrict.trim() || undefined,
      status: this.selectedStatus || undefined,
      listingType: this.selectedListingType || undefined,
      page: this.currentPage,
      pageSize: this.pageSize
    };

    this.propertiesService.getProperties(filters).subscribe({
      next: (res) => {
        this.properties.set(res.items || []);
        this.totalCount.set(res.totalCount || 0);
        this.totalPages.set(res.totalPages || 1);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.showToast(extractApiErrorMessage(err, 'تعذر تحميل قائمة العقارات'), 'error');
      }
    });
  }

  onFilterChange(): void {
    this.currentPage = 1;
    this.loadProperties();
  }

  onPageSizeChange(): void {
    this.currentPage = 1;
    this.loadProperties();
  }

  onPageChange(newPage: number): void {
    if (newPage < 1 || newPage > this.totalPages()) return;
    this.currentPage = newPage;
    this.loadProperties();
  }

  hasActiveFilters(): boolean {
    return !!(this.searchQuery || this.selectedDistrict || this.selectedStatus || this.selectedListingType);
  }

  resetFilters(): void {
    this.searchQuery = '';
    this.selectedDistrict = '';
    this.selectedStatus = '';
    this.selectedListingType = '';
    this.currentPage = 1;
    this.loadProperties();
  }

  canViewPii(prop: PropertyDto | PropertyInternalDto | null): boolean {
    if (!prop) return false;
    const currentUser = this.authService.currentUser();
    if (!currentUser) return false;
    return this.authService.isAdmin() || prop.assignedAgentId === currentUser.id;
  }

  openDetailDrawer(prop: PropertyDto, knownScanId?: string): void {
    const reqSeq = ++this.activeDetailRequestSeq;
    this.selectedProperty.set(prop);
    this.detailedProperty.set(null);
    this.propertyScans.set([]);
    this.scansNextCursor.set(null);
    this.scansHasMore.set(false);
    this.isLoadingOlderScans.set(false);
    this.hasPublishedScan.set(false);
    this.verifiedPublishedScan.set(null);
    this.latestScan.set(null);
    this.hasGlbRooms.set(false);
    this.isDetailLoading.set(true);

    this.propertiesService.getPropertyById(prop.id).subscribe({
      next: (full) => {
        if (reqSeq !== this.activeDetailRequestSeq || this.selectedProperty()?.id !== prop.id) return;
        this.detailedProperty.set(full);
        this.isDetailLoading.set(false);
      },
      error: () => {
        if (reqSeq !== this.activeDetailRequestSeq || this.selectedProperty()?.id !== prop.id) return;
        this.isDetailLoading.set(false);
      }
    });

    this.propertiesService.getPropertyScans(prop.id, { limit: 20 }).subscribe({
      next: (page) => {
        if (reqSeq !== this.activeDetailRequestSeq || this.selectedProperty()?.id !== prop.id) return;
        const activeScans = (page.items || []).filter(
          (s) => normalizeScanJobStatus(s.status) !== 'Archived'
        );
        this.propertyScans.set(activeScans);
        this.scansNextCursor.set(page.nextCursor);
        this.scansHasMore.set(page.hasMore);
        this.hasPublishedScan.set(page.hasPublishedScan);

        const publishedOnPage =
          activeScans.find(
            (s) => s.propertyId === prop.id && normalizeScanJobStatus(s.status) === 'Published'
          ) ?? null;

        if (publishedOnPage) {
          this.verifiedPublishedScan.set(publishedOnPage);
          this.latestScan.set(publishedOnPage);
          this.hasPublishedScan.set(true);
        } else if (!this.verifiedPublishedScan()) {
          this.latestScan.set(activeScans[0] ?? null);
        }

        const hasGlbOnPage = activeScans.some((s) =>
          (s.rooms || []).some(
            (r) => normalizeScanRoomStatus(r.status) === 'Completed' && isGlbOutputKey(r.outputR2Key)
          )
        );
        if (page.hasCompletedGlb || hasGlbOnPage) {
          this.hasGlbRooms.set(true);
        }
      },
      error: () => {}
    });

    if (knownScanId) {
      this.verifyKnownScan(knownScanId, prop.id, reqSeq);
    }
  }

  verifyKnownScan(
    scanId: string,
    expectedPropertyId?: string,
    reqSeq = this.activeDetailRequestSeq
  ): void {
    const targetPropertyId = expectedPropertyId ?? this.selectedProperty()?.id;
    if (!scanId || !targetPropertyId) return;

    this.scansService.getScan(scanId).subscribe({
      next: (scan) => {
        if (reqSeq !== this.activeDetailRequestSeq || this.selectedProperty()?.id !== targetPropertyId) return;
        if (scan.propertyId !== targetPropertyId) return;

        const status = normalizeScanJobStatus(scan.status);
        if (status === 'Archived') return;

        if (status === 'Published') {
          this.verifiedPublishedScan.set(scan);
          this.latestScan.set(scan);
          this.hasPublishedScan.set(true);
        } else if (!this.verifiedPublishedScan()) {
          this.latestScan.set(scan);
        }

        if (
          (scan.rooms || []).some(
            (r) => normalizeScanRoomStatus(r.status) === 'Completed' && isGlbOutputKey(r.outputR2Key)
          )
        ) {
          this.hasGlbRooms.set(true);
        }
      },
      error: () => {}
    });
  }

  loadOlderPropertyScans(): void {
    const prop = this.selectedProperty();
    const cursor = this.scansNextCursor();
    if (!prop || !cursor || !this.scansHasMore() || this.isLoadingOlderScans()) return;

    const reqSeq = this.activeDetailRequestSeq;
    this.isLoadingOlderScans.set(true);

    this.propertiesService.getPropertyScans(prop.id, { cursor, limit: 20 }).subscribe({
      next: (page) => {
        if (reqSeq !== this.activeDetailRequestSeq || this.selectedProperty()?.id !== prop.id) return;
        this.isLoadingOlderScans.set(false);
        const existingIds = new Set(this.propertyScans().map((s) => s.id));
        const appended = (page.items || []).filter(
          (s) => normalizeScanJobStatus(s.status) !== 'Archived' && !existingIds.has(s.id)
        );
        this.propertyScans.update((prev) => [...prev, ...appended]);
        this.scansNextCursor.set(page.nextCursor);
        this.scansHasMore.set(page.hasMore);
        if (page.hasPublishedScan) this.hasPublishedScan.set(true);
        if (page.hasCompletedGlb) this.hasGlbRooms.set(true);

        if (!this.verifiedPublishedScan()) {
          const pub = appended.find(
            (s) => s.propertyId === prop.id && normalizeScanJobStatus(s.status) === 'Published'
          );
          if (pub) {
            this.verifiedPublishedScan.set(pub);
            this.latestScan.set(pub);
            this.hasPublishedScan.set(true);
          }
        }
      },
      error: () => {
        if (reqSeq !== this.activeDetailRequestSeq || this.selectedProperty()?.id !== prop.id) return;
        this.isLoadingOlderScans.set(false);
      }
    });
  }

  closeDetailDrawer(): void {
    this.activeDetailRequestSeq++;
    this.selectedProperty.set(null);
    this.detailedProperty.set(null);
    this.propertyScans.set([]);
    this.scansNextCursor.set(null);
    this.scansHasMore.set(false);
    this.isLoadingOlderScans.set(false);
    this.hasPublishedScan.set(false);
    this.verifiedPublishedScan.set(null);
    this.latestScan.set(null);
    this.hasGlbRooms.set(false);
  }

  openCreateModal(): void {
    this.editingPropertyId.set(null);
    this.propertyForm = this.initEmptyPropertyForm();
    this.formErrorMessage.set(null);
    this.locationError.set(null);
    this.showFormModal.set(true);
  }

  openEditModal(detail: PropertyInternalDto): void {
    this.editingPropertyId.set(detail.id);
    this.propertyForm = {
      title: detail.title,
      district: detail.district,
      city: detail.city,
      listingType: detail.listingType,
      price: detail.price,
      currency: detail.currency || 'EGP',
      areaSqm: detail.areaSqm,
      floorNumber: detail.floorNumber,
      roomsCount: detail.roomsCount,
      bathroomsCount: detail.bathroomsCount,
      finishingType: detail.finishingType,
      publicDescription: detail.publicDescription || '',
      ownerName: detail.ownerName || '',
      ownerPhone: detail.ownerPhone || '',
      exactStreetAddress: detail.exactStreetAddress || '',
      latitude: detail.latitude ?? undefined,
      longitude: detail.longitude ?? undefined,
      googleMapsUrl: detail.googleMapsUrl || '',
      internalNotes: detail.internalNotes || '',
      status: detail.status
    };
    this.formErrorMessage.set(null);
    this.locationError.set(null);
    this.showFormModal.set(true);
  }

  closeFormModal(): void {
    this.showFormModal.set(false);
    this.editingPropertyId.set(null);
    this.formErrorMessage.set(null);
    this.locationError.set(null);
  }

  hasCapturedLocation(): boolean {
    return typeof this.propertyForm.latitude === 'number' && typeof this.propertyForm.longitude === 'number';
  }

  captureCurrentLocation(): void {
    this.locationError.set(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.locationError.set('المتصفح لا يدعم تحديد الموقع الجغرافي (Geolocation).');
      return;
    }

    this.isCapturingLocation.set(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.isCapturingLocation.set(false);
        this.propertyForm.latitude = Number(pos.coords.latitude.toFixed(6));
        this.propertyForm.longitude = Number(pos.coords.longitude.toFixed(6));
        if (!this.propertyForm.googleMapsUrl) {
          this.propertyForm.googleMapsUrl = `https://www.google.com/maps?q=${this.propertyForm.latitude},${this.propertyForm.longitude}`;
        }
        this.showToast('تم التقاط الموقع الجغرافي بنجاح!', 'success');
      },
      (err) => {
        this.isCapturingLocation.set(false);
        switch (err.code) {
          case err.PERMISSION_DENIED:
            this.locationError.set('تم رفض إذن الوصول للموقع. يرجى السماح بالوصول للموقع من إعدادات المتصفح.');
            break;
          case err.POSITION_UNAVAILABLE:
            this.locationError.set('تعذر تحديد موقعك الحالي. تأكد من تفعيل خدمة الموقع (GPS).');
            break;
          case err.TIMEOUT:
            this.locationError.set('انتهت مهلة تحديد الموقع. يرجى المحاولة مرة أخرى.');
            break;
          default:
            this.locationError.set('تعذر الحصول على الموقع الجغرافي.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  clearCapturedLocation(): void {
    this.propertyForm.latitude = undefined;
    this.propertyForm.longitude = undefined;
    this.locationError.set(null);
  }

  hasLocation(detail: PropertyInternalDto): boolean {
    return !!(detail.googleMapsUrl || (detail.latitude != null && detail.longitude != null));
  }

  getMapsHref(detail: PropertyInternalDto): string {
    if (detail.googleMapsUrl) return detail.googleMapsUrl;
    return `https://www.google.com/maps?q=${detail.latitude},${detail.longitude}`;
  }

  submitPropertyForm(): void {
    const title = this.propertyForm.title?.trim();
    const city = this.propertyForm.city?.trim();
    const district = this.propertyForm.district?.trim();
    const ownerName = this.propertyForm.ownerName?.trim();
    const ownerPhone = this.propertyForm.ownerPhone?.trim();
    const exactStreetAddress = this.propertyForm.exactStreetAddress?.trim();

    if (!title || !city || !district) {
      this.formErrorMessage.set('يرجى إدخال عنوان العقار، المدينة، والحي.');
      return;
    }

    if (!this.propertyForm.price || Number(this.propertyForm.price) <= 0) {
      this.formErrorMessage.set('يجب أن يكون السعر أكبر من 0.');
      return;
    }

    const areaInt = Math.round(Number(this.propertyForm.areaSqm));
    if (!areaInt || areaInt <= 0) {
      this.formErrorMessage.set('يجب أن تكون المساحة (م²) أكبر من 0.');
      return;
    }

    const floorInt = Math.round(Number(this.propertyForm.floorNumber ?? 0));
    if (floorInt < -5 || floorInt > 200) {
      this.formErrorMessage.set('رقم الدور يجب أن يكون بين -5 و 200.');
      return;
    }

    if (!ownerName || !ownerPhone || !exactStreetAddress) {
      this.formErrorMessage.set('يرجى ملء بيانات المالك المطلوبة (الاسم، رقم الهاتف، والعنوان التفصيلي).');
      return;
    }

    const payload: CreatePropertyRequestDto = {
      title,
      district,
      city,
      listingType: this.propertyForm.listingType || 'Sale',
      price: Number(this.propertyForm.price),
      currency: this.propertyForm.currency || 'EGP',
      areaSqm: areaInt,
      floorNumber: floorInt,
      roomsCount: Math.max(0, Math.round(Number(this.propertyForm.roomsCount ?? 0))),
      bathroomsCount: Math.max(0, Math.round(Number(this.propertyForm.bathroomsCount ?? 0))),
      finishingType: this.propertyForm.finishingType || 'FullyFinished',
      publicDescription: this.propertyForm.publicDescription?.trim() || undefined,
      ownerName,
      ownerPhone,
      exactStreetAddress,
      latitude: this.propertyForm.latitude ?? null,
      longitude: this.propertyForm.longitude ?? null,
      googleMapsUrl: this.propertyForm.googleMapsUrl?.trim() || undefined,
      internalNotes: this.propertyForm.internalNotes?.trim() || undefined,
      ...(this.editingPropertyId() && this.propertyForm.status
        ? { status: this.propertyForm.status }
        : {})
    };

    this.isSubmitting.set(true);
    this.formErrorMessage.set(null);

    const editId = this.editingPropertyId();
    const request$ = editId
      ? this.propertiesService.updateProperty(editId, payload)
      : this.propertiesService.createProperty(payload);

    request$.subscribe({
      next: (saved) => {
        this.isSubmitting.set(false);
        this.closeFormModal();
        if (editId && this.selectedProperty()?.id === editId) {
          this.detailedProperty.set(saved);
          this.selectedProperty.set(saved);
        }
        this.showToast(
          editId ? 'تم تحديث بيانات العقار بنجاح!' : 'تمت إضافة العقار وحفظ بيانات المالك بنجاح!',
          'success'
        );
        this.loadProperties();
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.formErrorMessage.set(extractApiErrorMessage(err, 'حدث خطأ أثناء حفظ العقار'));
      }
    });
  }

  updatePropertyStatus(detail: PropertyInternalDto, newStatus: string): void {
    if (!newStatus || newStatus === detail.status || this.isUpdatingStatus()) return;
    this.isUpdatingStatus.set(true);

    this.propertiesService
      .updateProperty(detail.id, {
        title: detail.title,
        district: detail.district,
        city: detail.city,
        listingType: detail.listingType,
        price: detail.price,
        currency: detail.currency || 'EGP',
        areaSqm: detail.areaSqm,
        floorNumber: detail.floorNumber,
        roomsCount: detail.roomsCount,
        bathroomsCount: detail.bathroomsCount,
        finishingType: detail.finishingType,
        publicDescription: detail.publicDescription || undefined,
        ownerName: detail.ownerName,
        ownerPhone: detail.ownerPhone,
        exactStreetAddress: detail.exactStreetAddress,
        latitude: detail.latitude ?? null,
        longitude: detail.longitude ?? null,
        googleMapsUrl: detail.googleMapsUrl || undefined,
        internalNotes: detail.internalNotes || undefined,
        status: newStatus
      })
      .subscribe({
        next: (saved) => {
          this.isUpdatingStatus.set(false);
          this.detailedProperty.set(saved);
          this.selectedProperty.set(saved);
          this.properties.update((list) =>
            list.map((p) => (p.id === saved.id ? { ...p, status: saved.status } : p))
          );
          this.showToast('تم تحديث حالة العقار بنجاح!', 'success');
        },
        error: (err) => {
          this.isUpdatingStatus.set(false);
          this.showToast(extractApiErrorMessage(err, 'تعذر تحديث حالة العقار'), 'error');
        }
      });
  }

  generateShareLink(propertyId: string): void {
    this.propertiesService.createShareLink(propertyId).subscribe({
      next: (shareLink) => {
        this.activeShareModal.set(shareLink);
        this.isShareCopied.set(false);
      },
      error: (err) => {
        const msg = extractApiErrorMessage(err, 'يرجى المحاولة لاحقاً');
        if (err.status === 422 || msg.toLowerCase().includes('publish')) {
          this.showToast('تعذر إنشاء الرابط: يجب أن يحتوي العقار على مسح ثلاثي الأبعاد منشور (Published) أولاً', 'error');
        } else {
          this.showToast('تعذر إنشاء رابط المشاركة: ' + msg, 'error');
        }
      }
    });
  }

  getShareUrl(link: ShareLinkDto): string {
    const shareBase = (API_CONFIG.publicShareBaseUrl || 'https://orcaz.runasp.net').replace(/\/+$/, '');
    return `${shareBase}/v/${link.token}`;
  }

  closeShareModal(): void {
    this.activeShareModal.set(null);
    this.isShareCopied.set(false);
  }

  copyShareUrl(): void {
    const link = this.activeShareModal();
    if (!link) return;
    this.copyText(this.getShareUrl(link), 'تم نسخ رابط الجولة بنجاح!');
    this.isShareCopied.set(true);
  }

  copyText(text: string, msg: string): void {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        this.showToast(msg, 'success');
      }).catch(() => this.showToast(msg, 'success'));
    } else {
      this.showToast(msg, 'success');
    }
  }

  showToast(message: string, type: 'success' | 'error' = 'success'): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastMessage.set(message);
    this.toastType.set(type);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set(null);
    }, 4000);
  }

  private initEmptyPropertyForm(): CreatePropertyRequestDto {
    return {
      title: '',
      district: '',
      city: 'القاهرة',
      price: 1000000,
      currency: 'EGP',
      areaSqm: 120,
      floorNumber: 1,
      roomsCount: 3,
      bathroomsCount: 2,
      finishingType: 'FullyFinished',
      listingType: 'Sale',
      publicDescription: '',
      ownerName: '',
      ownerPhone: '',
      exactStreetAddress: '',
      latitude: undefined,
      longitude: undefined,
      googleMapsUrl: '',
      internalNotes: ''
    };
  }

  getScanStatusLabel(status: string | number): string {
    const s = normalizeScanJobStatus(status);
    if (this.isAr()) {
      switch (s) {
        case 'Published': return 'منشور 3D';
        case 'ReadyForReview': return 'جاهز للمراجعة';
        case 'Processing': return 'قيد المعالجة';
        case 'PendingProcessing': return 'بانتظار المعالجة';
        case 'Uploading': return 'جاري الرفع';
        case 'Failed': return 'فشل';
        default: return s;
      }
    }
    return s;
  }

  getStatusBadgeClass(status: string): string {
    switch (status) {
      case 'Active': return 'is-active';
      case 'Reserved': return 'is-reserved';
      case 'Sold': return 'is-sold';
      case 'Rented': return 'is-rented';
      case 'Archived': return 'is-archived';
      default: return 'is-draft';
    }
  }

  getStatusLabel(status: string): string {
    if (!this.isAr()) return status;
    switch (status) {
      case 'Draft': return 'مسودة';
      case 'Active': return 'نشط';
      case 'Reserved': return 'محجوز';
      case 'Sold': return 'تم البيع';
      case 'Rented': return 'تم التأجير';
      case 'Archived': return 'مؤرشف';
      default: return status;
    }
  }

  getListingTypeLabel(type: string): string {
    if (!this.isAr()) return type === 'Sale' ? 'For Sale' : type === 'Rent' ? 'For Rent' : type;
    switch (type) {
      case 'Sale': return 'للبيع';
      case 'Rent': return 'للإيجار';
      default: return type;
    }
  }

  getFinishingLabel(finishing: string): string {
    if (!this.isAr()) {
      switch (finishing) {
        case 'CoreAndShell': return 'Core & Shell';
        case 'SemiFinished': return 'Semi Finished';
        case 'FullyFinished': return 'Fully Finished';
        case 'UltraSuperLux': return 'Ultra Super Lux';
        case 'Deluxe': return 'Deluxe';
        default: return finishing;
      }
    }
    switch (finishing) {
      case 'CoreAndShell': return 'طوب أحمر / عظم';
      case 'SemiFinished': return 'نصف تشطيب';
      case 'FullyFinished': return 'تشطيب كامل';
      case 'UltraSuperLux': return 'ألترا سوبر لوكس';
      case 'Deluxe': return 'ديلوكس فاخر';
      default: return finishing;
    }
  }
}
