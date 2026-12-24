import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { BrandingThemeService } from '../../core/services/branding-theme.service';
import { I18nService } from '../../core/services/i18n.service';
import {
  FurnitureService,
  MULTI_VIEW_KEYS,
  isLargeGlbForMobile,
  validateAiFurnitureImage,
  validateFurnitureThumbnail,
  validateGlbFile
} from '../../core/services/furniture.service';
import {
  FURNITURE_CATEGORIES,
  FurnitureAssetDto,
  FurnitureCategory,
  FurnitureGenerationJobDto,
  FurnitureJobViewKey,
  FurnitureJobViewMode,
  FurnitureScope
} from '../../core/models/furniture.model';
import { extractApiErrorMessage } from '../../core/utils/api-error.util';
import { RevealOnScrollDirective, TextLineRevealDirective } from '../../shared/motion';

const CATEGORY_SVG_PATHS: Record<FurnitureCategory, string> = {
  Sofa: 'M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M2 14a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v4H2v-4Zm4 4v2m12-2v2',
  Bed: 'M3 18v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5M3 15h18M5 11V8a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v3M3 18v2m18-2v2',
  Dining: 'M3 10h18M6 10v9m12-9v9M4 7h16v3H4z',
  Table: 'M3 8h18M5 8v11m14-11v11M3 12h18',
  Chair: 'M6 4h12v7H6zM5 11h14v3H5zM7 14v6m10-6v6',
  Storage: 'M4 4h16v16H4zM4 10h16M4 15h16M10 7h4m-4 5.5h4m-4 5h4',
  Decor: 'M4 5h16v14H4zM4 15l4-4 4 4 4-5 4 5',
  Lighting: 'M9 18h6m-5 3h4M12 2a6 6 0 0 0-3.5 10.9c.7.5 1.1 1.3 1.2 2.1h4.6c.1-.8.5-1.6 1.2-2.1A6 6 0 0 0 12 2Z'
};

@Component({
  selector: 'app-furniture-catalog',
  standalone: true,
  imports: [CommonModule, FormsModule, RevealOnScrollDirective, TextLineRevealDirective],
  host: { '(document:keydown.escape)': 'onEscapeKey()' },
  template: `
    <div class="fc-page stk" [attr.dir]="i18n.dir()">
      <!-- Editorial Header -->
      <header class="fc-hero">
        <div class="stk tight min-0">
          <div class="fc-eyebrow type-eyebrow fx" appRevealOnScroll [revealStaggerIndex]="0">
            <span class="dot" [class.is-amber]="isAdminMode()" aria-hidden="true"></span>
            @if (isAdminMode()) {
              <span>{{ i18n.isRtl() ? 'المكتبة المشتركة للمنصة' : 'PLATFORM SHARED LIBRARY' }}</span>
            } @else {
              <span dir="auto">{{ brandingTheme.branding()?.displayName || i18n.t('app.title') }}</span>
              <span class="sep" aria-hidden="true">·</span>
              <span>{{ i18n.isRtl() ? 'كتالوج التأثيث' : 'STAGING CATALOG' }}</span>
            }
          </div>

          <div class="fx title-row">
            <h1 class="fc-title type-h2" appTextLineReveal [revealStaggerIndex]="1">
              <span class="re-text-reveal__line">{{ isAdminMode() ? i18n.t('furniture.sharedTitle') : i18n.t('furniture.title') }}</span>
            </h1>
            <span class="tag tab is-count">{{ totalCount() }}</span>
            <span class="tag" [class.is-amber]="isAdminMode()" [class.is-info]="!isAdminMode()">
              {{ isAdminMode() ? 'SuperAdmin' : (i18n.isRtl() ? 'كتالوج 3D' : '3D Catalog') }}
            </span>
            @if (hasActiveAiJobs()) {
              <span class="tag is-live fx"><span class="p-dot" aria-hidden="true"></span><span>{{ i18n.isRtl() ? 'تحديث تلقائي' : 'Auto-Polling' }}</span></span>
            }
          </div>

          <p class="muted fc-sub">
            {{ i18n.isRtl()
              ? 'نماذج الأثاث ثلاثية الأبعاد (.glb) الجاهزة للتأثيث الافتراضي وتوليد القطع بالذكاء الاصطناعي.'
              : 'Curated 3D furniture (.glb) models for virtual staging, plus automated Hunyuan3D AI image-to-3D generation.' }}
          </p>
        </div>

        @if (canMutateCatalog()) {
          <div class="fx h-acts">
            <button type="button" class="fc-cta bt" data-testid="open-upload-furniture-btn" (click)="openUploadModal('glb')">
              <span class="cta-dot" aria-hidden="true"></span>
              <span>+ {{ i18n.t('furniture.modeGlb') }}</span>
              <svg class="ico-sm ref-dir-flip" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
            </button>
            <button type="button" class="fc-btn bt is-ai" data-testid="open-ai-furniture-btn" (click)="openUploadModal('ai')">
              <svg class="ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3Z" /></svg>
              <span>{{ i18n.t('furniture.modeAi') }}</span>
            </button>
          </div>
        }
      </header>

      <!-- Live AI Generation Queue -->
      @if (aiJobs().length > 0 || isLoadingJobs()) {
        <section class="fc-card q-panel stk" data-testid="ai-generation-queue" appRevealOnScroll [revealStaggerIndex]="0">
          <div class="fx q-head">
            <div class="fx q-title-g">
              <span class="ico-chip" aria-hidden="true">
                <svg class="ico-sm" viewBox="0 0 24 24"><path d="m12 3 1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3Z" /></svg>
              </span>
              <h2>{{ i18n.t('furniture.aiQueueTitle') }}</h2>
            </div>
            <div class="fx">
              @if (hasActiveAiJobs()) {
                <span class="tag is-info tab">{{ i18n.isRtl() ? 'كل 10 ثوانٍ' : 'Every 10s' }}</span>
              }
              <button type="button" class="fc-btn bt sm" [disabled]="isLoadingJobs()" (click)="loadAiJobs()">
                <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8m0 0V3m0 5h5" /></svg>
                <span>{{ i18n.isRtl() ? 'تحديث' : 'Refresh' }}</span>
              </button>
            </div>
          </div>

          <div class="stk q-list">
            @for (job of aiJobs(); track job.id) {
              <div class="q-row fx" [attr.data-job-id]="job.id">
                <div class="stk tight q-main min-0">
                  <div class="fx q-line">
                    <strong class="job-name" dir="auto">{{ job.name }}</strong>
                    <span class="tag">{{ i18n.t('furniture.categories.' + job.category) }}</span>
                    <span class="tag is-info">{{ job.viewMode }}</span>
                    <span class="dims ltr mono tab">{{ job.defaultWidthMeters | number:'1.2-2' }} × {{ job.defaultDepthMeters | number:'1.2-2' }} × {{ job.defaultHeightMeters | number:'1.2-2' }} m</span>
                    <span class="muted xs tab">#{{ job.attemptCount }}</span>
                  </div>
                  @if (job.errorMessage) {
                    <div class="q-err fx" data-testid="ai-job-error">
                      <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" /></svg>
                      <span dir="auto" class="iso">{{ job.errorMessage }}</span>
                    </div>
                  }
                </div>

                <div class="fx q-acts">
                  <span class="tag" [ngClass]="getJobStatusBadgeClass(job.status)">
                    <span class="st-dot" [class.is-pulse]="job.status === 'Processing'" aria-hidden="true"></span>
                    <span>{{ i18n.t('furniture.jobStatus.' + job.status) }}</span>
                  </span>
                  @if (job.status === 'Failed' && canMutateCatalog()) {
                    <button type="button" class="fc-btn bt sm is-danger" data-testid="retry-ai-job-btn" [disabled]="retryingJobId() === job.id" (click)="retryAiJob(job.id)">
                      <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8m0 0V3m0 5h5" /></svg>
                      <span>{{ retryingJobId() === job.id ? '...' : i18n.t('furniture.aiRetry') }}</span>
                    </button>
                  }
                </div>
              </div>
            }
          </div>
        </section>
      }

      <!-- Category Chips & Scope Filter -->
      <section class="fc-card toolbar fx" appRevealOnScroll [revealStaggerIndex]="1">
        <div class="chips-scroll fx">
          <button type="button" class="chip bt sm" data-testid="category-chip" [class.active]="selectedCategory() === ''" (click)="selectCategory('')">
            {{ i18n.t('furniture.allCategories') }}
          </button>
          @for (cat of categories; track cat) {
            <button type="button" class="chip bt sm" data-testid="category-chip" [class.active]="selectedCategory() === cat" (click)="selectCategory(cat)">
              <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="getCategoryPath(cat)" /></svg>
              <span>{{ i18n.t('furniture.categories.' + cat) }}</span>
            </button>
          }
        </div>

        @if (!isAdminMode()) {
          <select class="fc-in fc-sel" data-testid="scope-filter-select" [ngModel]="selectedScope()" (ngModelChange)="onScopeChange($event)" [attr.aria-label]="i18n.isRtl() ? 'نطاق الأثاث' : 'Scope filter'">
            <option value="all">{{ i18n.t('furniture.scope.all') }}</option>
            <option value="tenant">{{ i18n.t('furniture.scope.tenant') }}</option>
            <option value="shared">{{ i18n.t('furniture.scope.shared') }}</option>
          </select>
        }
      </section>

      <!-- Gallery Grid -->
      @if (isLoading()) {
        <div class="cat-grid" aria-busy="true">
          <div class="fc-card skel-card"></div><div class="fc-card skel-card"></div><div class="fc-card skel-card"></div><div class="fc-card skel-card"></div>
        </div>
      } @else if (assets().length === 0) {
        <section class="fc-card empty stk">
          <span class="ico-chip lg" aria-hidden="true"><svg class="ico-lg" viewBox="0 0 24 24"><path [attr.d]="getCategoryPath('Sofa')" /></svg></span>
          <h3>{{ i18n.isRtl() ? 'لا توجد قطع أثاث في هذا التصنيف حالياً' : 'No furniture assets in this view yet' }}</h3>
          <p class="muted sm">{{ i18n.isRtl() ? 'جرّب تصنيفاً آخر أو ارفع قطعة .glb جديدة أو ولّدها بالذكاء الاصطناعي.' : 'Switch categories or upload a .glb model or generate one from photos.' }}</p>
        </section>
      } @else {
        <section class="cat-grid">
          @for (asset of assets(); track asset.id) {
            <article class="fc-card asset-card stk" data-testid="asset-card">
              <div class="thumb-stage" [class.has-img]="!!asset.signedThumbnailUrl">
                @if (asset.signedThumbnailUrl) {
                  <img [src]="asset.signedThumbnailUrl" [alt]="asset.name" loading="lazy" />
                } @else {
                  <svg class="fallback-ico" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="getCategoryPath(asset.category)" /></svg>
                }
                <span class="tag scope-badge" [class.is-info]="asset.isShared || !asset.tenantId">
                  {{ (asset.isShared || !asset.tenantId) ? (i18n.isRtl() ? 'مشترك' : 'Shared') : (i18n.isRtl() ? 'المكتب' : 'Office') }}
                </span>
              </div>

              <div class="stk tight asset-body">
                <div class="fx a-head">
                  <strong class="a-name" dir="auto">{{ asset.name }}</strong>
                  <span class="tag">{{ i18n.t('furniture.categories.' + asset.category) }}</span>
                </div>

                <div class="fx a-meta">
                  <span class="dims ltr mono tab">{{ asset.defaultWidthMeters | number:'1.2-2' }} × {{ asset.defaultDepthMeters | number:'1.2-2' }} × {{ asset.defaultHeightMeters | number:'1.2-2' }} m</span>
                  <span class="muted xs ltr mono tab">{{ formatSizeMb(asset.fileSizeBytes) }}</span>
                </div>

                @if (isLargeGlb(asset.fileSizeBytes)) {
                  <div class="adv-pill fx" data-testid="card-large-glb-advisory">
                    <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" /></svg>
                    <span>&gt; 5 MB · {{ i18n.isRtl() ? 'يوصى بضغط Draco' : 'Draco advised' }}</span>
                  </div>
                }

                @if (canEditAsset(asset)) {
                  <div class="fx a-acts">
                    <button type="button" class="fc-btn bt sm flex-1" (click)="openEditModal(asset)">
                      <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                      <span>{{ i18n.t('common.edit') }}</span>
                    </button>
                    <button type="button" class="fc-btn bt sm is-danger flex-1" [disabled]="archivingId() === asset.id" (click)="archiveAsset(asset)">
                      <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16v13H4zM2 4h20v3H2zm8 7h4" /></svg>
                      <span>{{ i18n.t('furniture.archive') }}</span>
                    </button>
                  </div>
                }
              </div>
            </article>
          }
        </section>
      }

      <!-- Pagination -->
      <footer class="fc-card pg-bar fx">
        <span class="muted sm tab">
          {{ i18n.isRtl()
            ? 'عرض ' + assets().length + ' من ' + totalCount() + ' قطعة · صفحة ' + currentPage + ' من ' + (totalPages() || 1)
            : 'Showing ' + assets().length + ' of ' + totalCount() + ' items · Page ' + currentPage + ' of ' + (totalPages() || 1) }}
        </span>
        <div class="fx pg-nav">
          <button type="button" class="fc-btn bt sm" [disabled]="currentPage <= 1 || isLoading()" (click)="onPageChange(currentPage - 1)">{{ i18n.isRtl() ? 'السابق' : 'Previous' }}</button>
          <span class="pg-num tab">{{ currentPage }}</span>
          <button type="button" class="fc-btn bt sm" [disabled]="currentPage >= totalPages() || isLoading()" (click)="onPageChange(currentPage + 1)">{{ i18n.isRtl() ? 'التالي' : 'Next' }}</button>
        </div>
      </footer>

      <!-- Upload / AI Generation Modal -->
      @if (showUploadModal()) {
        <div class="fc-mask" (click)="!isUploading() && closeUploadModal()">
          <div class="fc-modal" data-testid="furniture-upload-modal" (click)="$event.stopPropagation()">
            <div class="m-head fx">
              <div class="stk tight">
                <h2>{{ uploadMode() === 'glb' ? i18n.t('furniture.modeGlb') : i18n.t('furniture.modeAi') }}</h2>
                <p class="muted xs">
                  @if (uploadMode() === 'glb') {
                    @if (i18n.isRtl()) { رفع ملف <span class="iso ltr">.glb</span> (<span class="iso ltr">&le; 25 MB</span>) وصورة مصغرة اختيارية. } @else { Upload a .glb model (&le; 25 MB) and optional raster thumbnail. }
                  } @else {
                    @if (i18n.isRtl()) { توليد <span class="iso ltr">.glb</span> من صورة واحدة أو <span class="iso ltr">2–4</span> زوايا (<span class="iso ltr">&le; 10 MB</span> لكل صورة). } @else { Generate a .glb from 1 photo or 2–4 angles (&le; 10 MB each). }
                  }
                </p>
              </div>
              <button type="button" class="close-sm" [disabled]="isUploading()" (click)="closeUploadModal()" [attr.aria-label]="i18n.isRtl() ? 'إغلاق' : 'Close'">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>

            <div class="mode-seg">
              <button type="button" class="seg-btn fx" data-testid="tab-mode-glb" [class.active]="uploadMode() === 'glb'" [disabled]="isUploading()" (click)="switchUploadMode('glb')">
                <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 10L3 7m9 5 9-5m-9 5v10" /></svg>
                <span>{{ i18n.t('furniture.modeGlb') }}</span>
              </button>
              <button type="button" class="seg-btn fx" data-testid="tab-mode-ai" [class.active]="uploadMode() === 'ai'" [disabled]="isUploading()" (click)="switchUploadMode('ai')">
                <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3Z" /></svg>
                <span>{{ i18n.t('furniture.modeAi') }}</span>
              </button>
            </div>

            <form (ngSubmit)="submitUpload()" class="m-form stk">
              <div class="m-body stk">
                @if (uploadError()) {
                  <div class="err-box fx" data-testid="furniture-upload-error" role="alert">
                    <svg class="ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" /></svg>
                    <span>{{ uploadError() }}</span>
                  </div>
                }

                <div class="grid-2">
                  <div class="field stk tight">
                    <label>{{ i18n.isRtl() ? 'اسم القطعة *' : 'Asset Name *' }}</label>
                    <input type="text" dir="auto" [(ngModel)]="uploadForm.name" name="name" class="fc-in" maxlength="120" required [placeholder]="i18n.isRtl() ? 'مثال: كنبة مودرن' : 'e.g. Modern Linen Sofa'" />
                  </div>
                  <div class="field stk tight">
                    <label>{{ i18n.isRtl() ? 'التصنيف *' : 'Category *' }}</label>
                    <select [(ngModel)]="uploadForm.category" name="category" class="fc-in fc-sel w-full" required>
                      @for (cat of categories; track cat) {
                        <option [value]="cat">{{ i18n.t('furniture.categories.' + cat) }} ({{ cat }})</option>
                      }
                    </select>
                  </div>
                </div>

                <div class="dims-grid" dir="ltr">
                  <div class="field stk tight"><label>Width (m) *</label><input type="number" [(ngModel)]="uploadForm.width" name="width" step="0.05" min="0.05" max="50" class="fc-in ltr mono tab" required /></div>
                  <div class="field stk tight"><label>Depth (m) *</label><input type="number" [(ngModel)]="uploadForm.depth" name="depth" step="0.05" min="0.05" max="50" class="fc-in ltr mono tab" required /></div>
                  <div class="field stk tight"><label>Height (m) *</label><input type="number" [(ngModel)]="uploadForm.height" name="height" step="0.05" min="0.05" max="50" class="fc-in ltr mono tab" required /></div>
                </div>

                @if (uploadMode() === 'glb') {
                  <div class="field stk tight">
                    <label>{{ i18n.isRtl() ? 'ملف النموذج (.glb) *' : '3D Model File (.glb) *' }}</label>
                    <input type="file" accept=".glb,model/gltf-binary" class="fc-in file-in" (change)="onGlbSelected($event)" />
                    @if (selectedGlbFile(); as glb) {
                      <small class="muted xs ltr mono tab">{{ glb.name }} ({{ formatSizeMb(glb.size) }})</small>
                      @if (isLargeGlb(glb.size)) {
                        <div class="adv-pill fx" data-testid="upload-large-glb-advisory">{{ i18n.t('furniture.mobileAdvisory') }}</div>
                      }
                    }
                  </div>
                  <div class="field stk tight">
                    <label>{{ i18n.isRtl() ? 'صورة مصغرة اختيارية (PNG / WebP / JPG ≤ 2 MB)' : 'Optional Thumbnail (PNG / WebP / JPG ≤ 2 MB)' }}</label>
                    <input type="file" data-testid="glb-thumb-input" accept=".png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg" class="fc-in file-in" (change)="onThumbnailSelected($event)" />
                    @if (selectedThumbFile(); as thumb) {
                      <small class="muted xs ltr mono tab">{{ thumb.name }} ({{ formatSizeMb(thumb.size) }})</small>
                    }
                  </div>
                } @else {
                  <div class="field stk tight">
                    <div class="fx q-head">
                      <label>{{ i18n.isRtl() ? 'نمط الإدخال بالصور *' : 'Input View Mode *' }}</label>
                      <span class="tag is-amber xs">PNG · WebP · JPG · No SVG</span>
                    </div>
                    <div class="fx view-tog">
                      <button type="button" class="chip bt sm" data-testid="ai-viewmode-single" [class.active]="aiViewMode() === 'SingleView'" [disabled]="isUploading()" (click)="setAiViewMode('SingleView')">{{ i18n.t('furniture.aiSingleView') }}</button>
                      <button type="button" class="chip bt sm" data-testid="ai-viewmode-multi" [class.active]="aiViewMode() === 'MultiView'" [disabled]="isUploading()" (click)="setAiViewMode('MultiView')">{{ i18n.t('furniture.aiMultiView') }}</button>
                    </div>
                  </div>

                  @if (aiViewMode() === 'SingleView') {
                    <div class="slot stk tight">
                      <label>{{ i18n.t('furniture.views.single') }} (≤ 10 MB) *</label>
                      @if (aiPreviewUrls()['single']; as pv) { <img [src]="pv" class="slot-img" alt="Single preview" /> }
                      <input type="file" accept=".png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg" class="fc-in file-in" data-testid="ai-file-single" [disabled]="isUploading()" (change)="onAiImageSelected('single', $event)" />
                      @if (aiImages()['single']; as f) {
                        <div class="fx q-head"><small class="muted xs ltr mono tab">{{ f.name }} ({{ formatSizeMb(f.size) }})</small><button type="button" class="close-sm" (click)="clearAiImage('single')"><svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12" /></svg></button></div>
                      }
                    </div>
                  } @else {
                    <div class="grid-2">
                      @for (viewKey of multiViewKeys; track viewKey) {
                        <div class="slot stk tight">
                          <label>{{ i18n.t('furniture.views.' + viewKey) }}</label>
                          @if (aiPreviewUrls()[viewKey]; as pv) { <img [src]="pv" class="slot-img" [alt]="viewKey" /> }
                          <input type="file" accept=".png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg" class="fc-in file-in" [attr.data-testid]="'ai-file-' + viewKey" [disabled]="isUploading()" (change)="onAiImageSelected(viewKey, $event)" />
                          @if (aiImages()[viewKey]; as f) {
                            <div class="fx q-head"><small class="muted xs ltr mono tab">{{ f.name }}</small><button type="button" class="close-sm" (click)="clearAiImage(viewKey)"><svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12" /></svg></button></div>
                          }
                        </div>
                      }
                    </div>
                    <small class="muted xs tab">{{ i18n.isRtl() ? 'اختر من 2 إلى 4 صور (المختار: ' + multiViewCount() + ')' : 'Select 2 to 4 angles (Selected: ' + multiViewCount() + ')' }}</small>
                  }

                  @if (aiUploadProgressText()) {
                    <div class="adv-pill" data-testid="ai-upload-progress">{{ aiUploadProgressText() }}</div>
                  }
                }
              </div>

              <div class="m-foot fx">
                <button type="button" class="fc-btn bt" [disabled]="isUploading()" (click)="closeUploadModal()">{{ i18n.isRtl() ? 'إلغاء' : 'Cancel' }}</button>
                <button type="submit" class="fc-cta bt sm" data-testid="submit-furniture-modal-btn" [disabled]="isUploading()">
                  {{ isUploading() ? (i18n.isRtl() ? 'جاري الرفع...' : 'Uploading...') : (uploadMode() === 'glb' ? (i18n.isRtl() ? 'رفع وحفظ' : 'Upload & Save') : i18n.t('furniture.aiGenerateBtn')) }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      <!-- Edit Modal -->
      @if (editingAsset(); as editTarget) {
        <div class="fc-mask" (click)="!isSavingEdit() && editingAsset.set(null)">
          <div class="fc-modal sm-modal" data-testid="furniture-edit-modal" (click)="$event.stopPropagation()">
            <div class="m-head fx">
              <h2>{{ i18n.isRtl() ? 'تعديل بيانات قطعة الأثاث' : 'Edit Furniture Asset' }}</h2>
              <button type="button" class="close-sm" [disabled]="isSavingEdit()" (click)="editingAsset.set(null)"><svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12" /></svg></button>
            </div>
            <form (ngSubmit)="submitEdit(editTarget.id)" class="m-form stk">
              <div class="m-body stk">
                @if (editError()) { <div class="err-box fx">{{ editError() }}</div> }
                <div class="field stk tight"><label>{{ i18n.isRtl() ? 'الاسم *' : 'Name *' }}</label><input type="text" dir="auto" [(ngModel)]="editForm.name" name="editName" class="fc-in" maxlength="120" required /></div>
                <div class="field stk tight">
                  <label>{{ i18n.isRtl() ? 'التصنيف *' : 'Category *' }}</label>
                  <select [(ngModel)]="editForm.category" name="editCat" class="fc-in fc-sel w-full" required>
                    @for (cat of categories; track cat) { <option [value]="cat">{{ i18n.t('furniture.categories.' + cat) }}</option> }
                  </select>
                </div>
                <div class="dims-grid" dir="ltr">
                  <div class="field stk tight"><label>Width (m)</label><input type="number" [(ngModel)]="editForm.width" name="editW" step="0.05" min="0.05" max="50" class="fc-in ltr mono tab" required /></div>
                  <div class="field stk tight"><label>Depth (m)</label><input type="number" [(ngModel)]="editForm.depth" name="editD" step="0.05" min="0.05" max="50" class="fc-in ltr mono tab" required /></div>
                  <div class="field stk tight"><label>Height (m)</label><input type="number" [(ngModel)]="editForm.height" name="editH" step="0.05" min="0.05" max="50" class="fc-in ltr mono tab" required /></div>
                </div>
              </div>
              <div class="m-foot fx">
                <button type="button" class="fc-btn bt" (click)="editingAsset.set(null)">{{ i18n.isRtl() ? 'إلغاء' : 'Cancel' }}</button>
                <button type="submit" class="fc-cta bt sm" [disabled]="isSavingEdit()">{{ isSavingEdit() ? (i18n.isRtl() ? 'جاري الحفظ...' : 'Saving...') : (i18n.isRtl() ? 'حفظ التعديلات' : 'Save Changes') }}</button>
              </div>
            </form>
          </div>
        </div>
      }

      @if (toastMessage()) {
        <div class="fc-toast fx" data-testid="furniture-toast" [class.is-error]="toastType() === 'error'" role="status">
          <span class="dot" aria-hidden="true"></span>
          <span>{{ toastMessage() }}</span>
          <button type="button" class="close-sm" (click)="toastMessage.set(null)"><svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12" /></svg></button>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { --l:#ffffff14; --lm:#ffffff1f; --o:#141312; --i:#1c1b19; --t:#eeeae3; --m:#a49d92; --g:#eeeae30f; --b:#eeeae329; --p:var(--ref-brand-primary); display:block; font-family:var(--font-ref-stack); color:var(--t); }
    .stk { display:flex; flex-direction:column; gap:.85rem; &.tight { gap:.25rem; } }
    .fx { display:flex; align-items:center; gap:.5rem; flex-wrap:wrap; }
    .fc-page { gap:1.1rem; padding-bottom:1.25rem; }
    svg { fill:none; stroke:currentColor; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; flex-shrink:0; }
    .ico-sm { width:15px; height:15px; } .ico-xs { width:13px; height:13px; } .ico-lg { width:24px; height:24px; }
    .muted { color:var(--m); } .sm { font-size:.79rem; margin:0; } .xs { font-size:.7rem; }
    .tab { font-variant-numeric:tabular-nums; } .mono { font-family:'JetBrains Mono',monospace; } .ltr { direction:ltr; text-align:left; } .iso { display:inline-block; unicode-bidi:isolate; } .min-0 { min-width:0; } .w-full { width:100%; } .flex-1 { flex:1; }
    .dot,.st-dot,.cta-dot { width:6px; height:6px; border-radius:50%; background:var(--p); flex-shrink:0; }
    .dot.is-amber { background:#f2a33a; } .cta-dot { width:7px; height:7px; } .sep { opacity:.5; }
    .p-dot { width:6px; height:6px; border-radius:50%; background:#38bdf8; box-shadow:0 0 0 3px #38bdf833; }
    .st-dot.is-pulse { animation:pls 1.4s ease-in-out infinite; } @keyframes pls { 50%{opacity:.35;} }
    .fc-hero { display:flex; align-items:flex-end; justify-content:space-between; flex-wrap:wrap; gap:1rem; padding-bottom:1rem; border-bottom:1px solid var(--l); }
    .fc-eyebrow { color:var(--m); } .fc-title { margin:0; font:300 clamp(1.75rem,1.25rem + 1.8vw,2.45rem)/1.2 var(--font-ref-stack); }
    .fc-sub { margin:0; font-size:.86rem; max-width:90ch; line-height:1.5; }
    .fc-card { background:var(--i); border:1px solid var(--l); border-radius:10px; }
    .tag { display:inline-flex; align-items:center; gap:.32rem; padding:.2rem .58rem; border-radius:999px; font-size:.71rem; font-weight:500; white-space:nowrap; border:1px solid var(--lm); background:var(--g); color:#d8d1c5; }
    .tag.is-info,.badge-info { background:#38bdf81f; border-color:#38bdf852; color:#7dd3fc; .st-dot { background:#38bdf8; } }
    .tag.is-amber,.badge-warning { background:#f2a33a1f; border-color:#f2a33a59; color:#fcd34d; .st-dot { background:#f2a33a; } }
    .tag.badge-success { background:#10b9811f; border-color:#10b98152; color:#6ee7b7; .st-dot { background:#10b981; } }
    .tag.badge-danger { background:#ef44441f; border-color:#ef444452; color:#fca5a5; .st-dot { background:#ef4444; } }
    .tag.is-count { color:var(--t); } .tag.is-live { background:#38bdf817; border-color:#38bdf847; color:#7dd3fc; }
    .bt { display:inline-flex; align-items:center; justify-content:center; gap:.42rem; border-radius:999px; font-weight:500; white-space:nowrap; cursor:pointer; transition:.4s ease,transform .45s var(--ease-tactile); &:disabled { opacity:.45; cursor:not-allowed; } }
    .fc-cta { padding:.64rem 1.2rem; background:var(--t); color:var(--i); font-size:.85rem; &:hover:not(:disabled) { background:#f7f4ef; transform:translateY(-1px); } &:hover .ico-sm { transform:translateX(3px); } &.sm { padding:.46rem .96rem; font-size:.79rem; } }
    :host-context([dir='rtl']) .fc-cta:hover .ico-sm { transform:scaleX(-1) translateX(3px); }
    .fc-btn { padding:.58rem 1.02rem; background:var(--g); border:1px solid var(--lm); color:var(--t); font-size:.82rem; &:hover:not(:disabled) { background:#eeeae324; border-color:#eeeae347; transform:translateY(-1px); } &.sm { padding:.38rem .74rem; font-size:.75rem; } &.is-ai { border-color:color-mix(in srgb,var(--p) 45%,transparent); color:var(--p); } &.is-danger { border-color:#ef444459; color:#fca5a5; &:hover:not(:disabled) { background:#ef444424; } } }
    .q-panel { padding:1rem 1.15rem; } .q-head { justify-content:space-between; h2 { margin:0; font-size:.96rem; font-weight:500; } } .q-title-g { flex-wrap:nowrap; min-width:0; }
    .ico-chip { width:34px; height:34px; border-radius:8px; background:var(--o); border:1px solid var(--l); color:var(--m); display:inline-flex; align-items:center; justify-content:center; &.lg { width:48px; height:48px; border-radius:12px; } }
    .q-row { justify-content:space-between; padding:.7rem .85rem; border-radius:8px; background:var(--o); border:1px solid var(--l); gap:.75rem; }
    .q-main { flex:1 1 260px; } .job-name { font-size:.88rem; font-weight:500; align-self:flex-start; }
    .q-err { font-size:.76rem; color:#fca5a5; }
    .toolbar { padding:.75rem .95rem; justify-content:space-between; flex-wrap:nowrap; gap:.75rem; }
    .chips-scroll { flex:1; overflow-x:auto; flex-wrap:nowrap; padding-bottom:2px; }
    .chip { padding:.38rem .74rem; background:var(--o); border:1px solid var(--l); color:var(--m); font-size:.77rem; &:hover { color:var(--t); border-color:var(--b); } &.active { background:var(--p); border-color:var(--p); color:var(--ref-brand-contrast); } }
    .fc-in { width:100%; height:40px; padding:0 .8rem; border-radius:6px; border:1px solid var(--lm); background:var(--o); color:var(--t); font:inherit; font-size:.84rem; outline:none; transition:.4s ease; &:focus { border-color:#f2a33a; box-shadow:0 0 0 3px #f2a33a29; } option { background:var(--i); color:var(--t); } }
    .fc-sel { appearance:none; width:auto; min-width:148px; padding-inline-end:2rem; background:var(--o) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23a49d92' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right .65rem center / 12px; }
    :host-context([dir='rtl']) .fc-sel { background-position:left .65rem center; }
    .file-in { padding:.38rem .5rem; height:auto; font-size:.76rem; &::file-selector-button { background:var(--g); border:1px solid var(--b); color:var(--t); border-radius:6px; padding:.26rem .62rem; margin-inline-end:.5rem; cursor:pointer; } }
    .cat-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(262px,1fr)); gap:1rem; }
    .asset-card { padding:.85rem; gap:.7rem; transition:.4s ease,transform .45s var(--ease-tactile); &:hover { background:#24221f; border-color:var(--b); transform:translateY(-2px); } }
    .thumb-stage { position:relative; height:164px; border-radius:8px; overflow:hidden; display:flex; align-items:center; justify-content:center; border:1px solid var(--l); background:repeating-conic-gradient(#1f1d1b 0 25%,#141312 0 50%) 0 0/16px 16px; img { width:100%; height:100%; object-fit:cover; } }
    .fallback-ico { width:44px; height:44px; color:var(--m); opacity:.65; }
    .scope-badge { position:absolute; top:.5rem; inset-inline-end:.5rem; backdrop-filter:blur(6px); background:#0e0d0ccc; }
    .asset-body { flex:1; gap:.48rem; } .a-head,.a-meta { justify-content:space-between; }
    .a-name { font-size:.94rem; font-weight:500; align-self:flex-start; }
    .dims { font-size:.73rem; color:#7dd3fc; background:#38bdf817; border:1px solid #38bdf838; padding:.14rem .46rem; border-radius:6px; }
    .adv-pill { font-size:.72rem; color:#fcd34d; background:#f2a33a17; border:1px solid #f2a33a47; padding:.28rem .55rem; border-radius:6px; }
    .a-acts { margin-top:auto; padding-top:.35rem; border-top:1px solid var(--l); }
    .skel-card { height:280px; background:#eeeae30f; }
    .empty { align-items:center; text-align:center; padding:3rem 1.5rem; h3 { margin:0; font-size:1.1rem; font-weight:500; } p { margin:0; max-width:46ch; } }
    .pg-bar { justify-content:space-between; padding:.8rem 1rem; } .pg-num { min-width:26px; text-align:center; font-size:.8rem; }
    .fc-mask { position:fixed; inset:0; background:#0e0d0cc7; backdrop-filter:blur(8px); z-index:1000; display:flex; align-items:center; justify-content:center; padding:1rem; }
    .fc-modal { width:100%; max-width:560px; max-height:92vh; background:var(--i); border:1px solid var(--b); border-radius:12px; display:flex; flex-direction:column; overflow:hidden; &.sm-modal { max-width:460px; } }
    .m-head,.m-foot { padding:.9rem 1.2rem; justify-content:space-between; h2 { margin:0; font-size:1.02rem; font-weight:500; } }
    .m-head { border-bottom:1px solid var(--l); } .m-foot { border-top:1px solid var(--l); justify-content:flex-end; }
    .mode-seg { display:grid; grid-template-columns:repeat(2,1fr); gap:.45rem; padding:.85rem 1.2rem 0; }
    .seg-btn { justify-content:center; padding:.5rem .7rem; border-radius:999px; border:1px solid var(--l); background:var(--o); color:var(--m); font-size:.79rem; font-weight:500; cursor:pointer; transition:.4s ease; &.active { background:var(--p); border-color:var(--p); color:var(--ref-brand-contrast); } }
    .m-form { flex:1; min-height:0; gap:0; } .m-body { flex:1; overflow-y:auto; padding:1rem 1.2rem; }
    .field label,.slot label { font-size:.76rem; font-weight:500; color:#d8d1c5; }
    .grid-2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.6rem; }
    .dims-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.5rem; }
    .slot { padding:.6rem; border-radius:8px; background:var(--o); border:1px solid var(--l); }
    .slot-img { width:100%; height:76px; object-fit:cover; border-radius:6px; border:1px solid var(--l); }
    .err-box { padding:.65rem .85rem; border-radius:8px; background:#ef44441a; border:1px solid #ef444452; color:#fca5a5; font-size:.79rem; flex-wrap:nowrap; }
    .close-sm { width:26px; height:26px; border-radius:50%; border:1px solid var(--b); color:var(--t); display:inline-flex; align-items:center; justify-content:center; cursor:pointer; flex-shrink:0; svg { width:12px; height:12px; } &:hover { background:var(--g); } }
    .fc-toast { position:fixed; bottom:1.4rem; inset-inline-end:1.5rem; z-index:2000; padding:.66rem 1.05rem; border-radius:999px; background:var(--i); border:1px solid #10b98166; box-shadow:0 12px 32px #00000080; font-size:.82rem; font-weight:500; max-width:calc(100vw - 2rem); &.is-error { border-color:#ef444473; .dot { background:#ef4444; } } }
    @media (max-width:760px) { .toolbar { flex-wrap:wrap; } .fc-sel { width:100%; } }
    @media (max-width:640px) { .fc-hero { align-items:stretch; } .h-acts { width:100%; > button { flex:1; } } .grid-2 { grid-template-columns:1fr; } .fc-toast { inset-inline-end:auto; left:50%; transform:translateX(-50%); } }
    @media (max-width:420px) { .dims-grid { grid-template-columns:1fr; } }
  `]
})
export class FurnitureCatalogComponent implements OnInit, OnDestroy {
  private readonly furnitureService = inject(FurnitureService);
  private readonly route = inject(ActivatedRoute);
  readonly authService = inject(AuthService);
  readonly brandingTheme = inject(BrandingThemeService);
  readonly i18n = inject(I18nService);

  readonly categories = FURNITURE_CATEGORIES;
  readonly multiViewKeys = MULTI_VIEW_KEYS;
  readonly isAdminMode = signal<boolean>(Boolean(this.route.snapshot.data['adminMode']));

  readonly assets = signal<FurnitureAssetDto[]>([]);
  readonly isLoading = signal(false);
  readonly totalCount = signal(0);
  readonly totalPages = signal(1);
  readonly selectedCategory = signal<string>('');
  readonly selectedScope = signal<FurnitureScope>('all');
  currentPage = 1;
  pageSize = 20;

  readonly canMutateCatalog = computed(() =>
    this.isAdminMode() ? this.authService.isSuperAdmin() : this.authService.isAdmin()
  );

  readonly aiJobs = signal<FurnitureGenerationJobDto[]>([]);
  readonly isLoadingJobs = signal(false);
  readonly retryingJobId = signal<string | null>(null);
  readonly hasActiveAiJobs = computed(() =>
    this.aiJobs().some(
      (j) =>
        j.status === 'Uploading' ||
        j.status === 'PendingProcessing' ||
        j.status === 'Processing'
    )
  );
  private activeJobIds = new Set<string>();
  private jobsPollTimer: ReturnType<typeof setInterval> | null = null;

  readonly showUploadModal = signal(false);
  readonly uploadMode = signal<'glb' | 'ai'>('glb');
  readonly aiViewMode = signal<FurnitureJobViewMode>('SingleView');
  readonly aiImages = signal<Partial<Record<FurnitureJobViewKey, File>>>({});
  readonly aiPreviewUrls = signal<Partial<Record<FurnitureJobViewKey, string>>>({});
  readonly aiUploadProgressText = signal<string | null>(null);
  readonly multiViewCount = computed(() =>
    MULTI_VIEW_KEYS.filter((k) => Boolean(this.aiImages()[k])).length
  );

  readonly isUploading = signal(false);
  readonly uploadError = signal<string | null>(null);
  readonly selectedGlbFile = signal<File | null>(null);
  readonly selectedThumbFile = signal<File | null>(null);

  uploadForm = {
    name: '',
    category: 'Sofa' as FurnitureCategory,
    width: 2.0,
    depth: 0.9,
    height: 0.85
  };

  readonly editingAsset = signal<FurnitureAssetDto | null>(null);
  readonly isSavingEdit = signal(false);
  readonly editError = signal<string | null>(null);
  editForm = {
    name: '',
    category: 'Sofa' as string,
    width: 1,
    depth: 1,
    height: 1
  };

  readonly archivingId = signal<string | null>(null);
  readonly toastMessage = signal<string | null>(null);
  readonly toastType = signal<'success' | 'error'>('success');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    this.loadCatalog();
    this.loadAiJobs();
  }

  ngOnDestroy(): void {
    this.stopJobsPolling();
    this.revokeAllPreviewUrls();
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  onEscapeKey(): void {
    if (this.editingAsset() && !this.isSavingEdit()) {
      this.editingAsset.set(null);
    } else if (this.showUploadModal() && !this.isUploading()) {
      this.closeUploadModal();
    }
  }

  getCategoryPath(category: string): string {
    return CATEGORY_SVG_PATHS[category as FurnitureCategory] || CATEGORY_SVG_PATHS.Sofa;
  }

  loadCatalog(): void {
    this.isLoading.set(true);
    this.furnitureService
      .getCatalog(
        {
          category: this.selectedCategory() || undefined,
          scope: this.isAdminMode() ? undefined : this.selectedScope(),
          page: this.currentPage,
          pageSize: this.pageSize
        },
        this.isAdminMode()
      )
      .subscribe({
        next: (res) => {
          this.assets.set(res.items || []);
          this.totalCount.set(res.totalCount || 0);
          this.totalPages.set(res.totalPages || 1);
          this.isLoading.set(false);
        },
        error: (err) => {
          this.isLoading.set(false);
          this.showToast(
            extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر تحميل كتالوج الأثاث' : 'Failed to load furniture catalog'),
            'error'
          );
        }
      });
  }

  selectCategory(cat: string): void {
    this.selectedCategory.set(cat);
    this.currentPage = 1;
    this.loadCatalog();
  }

  onScopeChange(scope: FurnitureScope): void {
    this.selectedScope.set(scope);
    this.currentPage = 1;
    this.loadCatalog();
  }

  onPageChange(nextPage: number): void {
    if (nextPage < 1 || nextPage > this.totalPages()) return;
    this.currentPage = nextPage;
    this.loadCatalog();
  }

  canEditAsset(asset: FurnitureAssetDto): boolean {
    if (this.isAdminMode()) return this.authService.isSuperAdmin();
    return this.authService.isAdmin() && !asset.isShared && Boolean(asset.tenantId);
  }

  isLargeGlb(sizeBytes: number): boolean {
    return isLargeGlbForMobile(sizeBytes);
  }

  formatSizeMb(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  openUploadModal(mode: 'glb' | 'ai' = 'glb'): void {
    this.revokeAllPreviewUrls();
    this.uploadForm = { name: '', category: 'Sofa', width: 2.0, depth: 0.9, height: 0.85 };
    this.uploadMode.set(mode);
    this.aiViewMode.set('SingleView');
    this.aiImages.set({});
    this.aiUploadProgressText.set(null);
    this.selectedGlbFile.set(null);
    this.selectedThumbFile.set(null);
    this.uploadError.set(null);
    this.showUploadModal.set(true);
  }

  switchUploadMode(mode: 'glb' | 'ai'): void {
    this.uploadMode.set(mode);
    this.uploadError.set(null);
    this.aiUploadProgressText.set(null);
  }

  setAiViewMode(mode: FurnitureJobViewMode): void {
    this.aiViewMode.set(mode);
    this.uploadError.set(null);
  }

  onAiImageSelected(view: FurnitureJobViewKey, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.uploadError.set(null);
    if (!file) {
      this.clearAiImage(view);
      return;
    }
    const err = validateAiFurnitureImage(file);
    if (err) {
      this.uploadError.set(err);
      this.clearAiImage(view);
      input.value = '';
      return;
    }
    this.revokePreviewUrl(view);
    this.aiImages.update((map) => ({ ...map, [view]: file }));
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try {
        const url = URL.createObjectURL(file);
        this.aiPreviewUrls.update((map) => ({ ...map, [view]: url }));
      } catch {
        // Ignore in headless environments without object URL support
      }
    }
  }

  clearAiImage(view: FurnitureJobViewKey): void {
    this.revokePreviewUrl(view);
    this.aiImages.update((map) => {
      const next = { ...map };
      delete next[view];
      return next;
    });
  }

  private revokePreviewUrl(view: FurnitureJobViewKey): void {
    const existing = this.aiPreviewUrls()[view];
    if (existing && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(existing);
    }
    if (existing) {
      this.aiPreviewUrls.update((map) => {
        const next = { ...map };
        delete next[view];
        return next;
      });
    }
  }

  private revokeAllPreviewUrls(): void {
    const map = this.aiPreviewUrls();
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const key of Object.keys(map) as FurnitureJobViewKey[]) {
        const u = map[key];
        if (u) URL.revokeObjectURL(u);
      }
    }
    this.aiPreviewUrls.set({});
  }

  loadAiJobs(silent = false): void {
    if (!silent) this.isLoadingJobs.set(true);
    this.furnitureService
      .getJobs({ page: 1, pageSize: 20 }, this.isAdminMode())
      .subscribe({
        next: (res) => {
          const items = res.items || [];
          const completedFromActive = items.some(
            (j) => j.status === 'Completed' && this.activeJobIds.has(j.id)
          );

          const nextActive = new Set<string>();
          for (const j of items) {
            if (
              j.status === 'Uploading' ||
              j.status === 'PendingProcessing' ||
              j.status === 'Processing'
            ) {
              nextActive.add(j.id);
            }
          }
          this.activeJobIds = nextActive;
          this.aiJobs.set(items);
          this.isLoadingJobs.set(false);

          if (completedFromActive) {
            this.loadCatalog();
          }

          if (nextActive.size > 0) {
            this.startJobsPolling();
          } else {
            this.stopJobsPolling();
          }
        },
        error: () => {
          this.isLoadingJobs.set(false);
        }
      });
  }

  retryAiJob(jobId: string): void {
    if (this.retryingJobId()) return;
    this.retryingJobId.set(jobId);
    this.furnitureService.retryJob(jobId, this.isAdminMode()).subscribe({
      next: (updated) => {
        this.retryingJobId.set(null);
        this.activeJobIds.add(updated.id);
        this.aiJobs.update((list) => {
          const exists = list.some((item) => item.id === updated.id);
          return exists
            ? list.map((item) => (item.id === updated.id ? updated : item))
            : [updated, ...list];
        });
        this.startJobsPolling();
        this.showToast(
          this.i18n.isRtl() ? 'تمت إعادة جدولة طلب التوليد بنجاح.' : 'AI generation job re-queued.',
          'success'
        );
      },
      error: (err) => {
        this.retryingJobId.set(null);
        this.showToast(
          extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر إعادة المحاولة' : 'Retry failed'),
          'error'
        );
      }
    });
  }

  getJobStatusBadgeClass(status: string): string {
    switch (status) {
      case 'Completed':
        return 'badge-success';
      case 'Processing':
      case 'PendingProcessing':
        return 'badge-info';
      case 'Uploading':
        return 'badge-warning';
      case 'Failed':
        return 'badge-danger';
      default:
        return '';
    }
  }

  private startJobsPolling(): void {
    if (this.jobsPollTimer) return;
    this.jobsPollTimer = setInterval(() => {
      if (this.hasActiveAiJobs()) {
        this.loadAiJobs(true);
      } else {
        this.stopJobsPolling();
      }
    }, 10_000);
  }

  private stopJobsPolling(): void {
    if (this.jobsPollTimer) {
      clearInterval(this.jobsPollTimer);
      this.jobsPollTimer = null;
    }
  }

  closeUploadModal(): void {
    this.revokeAllPreviewUrls();
    this.showUploadModal.set(false);
    this.uploadError.set(null);
    this.aiUploadProgressText.set(null);
  }

  onGlbSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.uploadError.set(null);
    if (!file) {
      this.selectedGlbFile.set(null);
      return;
    }
    const err = validateGlbFile(file);
    if (err) {
      this.uploadError.set(err);
      this.selectedGlbFile.set(null);
      input.value = '';
      return;
    }
    this.selectedGlbFile.set(file);
  }

  onThumbnailSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.uploadError.set(null);
    if (!file) {
      this.selectedThumbFile.set(null);
      return;
    }
    const err = validateFurnitureThumbnail(file);
    if (err) {
      this.uploadError.set(err);
      this.selectedThumbFile.set(null);
      input.value = '';
      return;
    }
    this.selectedThumbFile.set(file);
  }

  async submitUpload(): Promise<void> {
    this.uploadError.set(null);
    const name = this.uploadForm.name.trim();

    if (!name) {
      this.uploadError.set(this.i18n.isRtl() ? 'يرجى إدخال اسم قطعة الأثاث.' : 'Please enter an asset name.');
      return;
    }

    const w = Number(this.uploadForm.width);
    const d = Number(this.uploadForm.depth);
    const h = Number(this.uploadForm.height);
    if (![w, d, h].every((n) => Number.isFinite(n) && n >= 0.05 && n <= 50)) {
      this.uploadError.set(
        this.i18n.isRtl() ? 'الأبعاد المترية يجب أن تكون بين 0.05 و 50 متراً.' : 'Dimensions must be between 0.05 and 50 meters.'
      );
      return;
    }

    if (this.uploadMode() === 'ai') {
      const viewMode = this.aiViewMode();
      const images = this.aiImages();
      if (viewMode === 'SingleView' && !images.single) {
        this.uploadError.set(
          this.i18n.isRtl() ? 'يرجى اختيار صورة واحدة صالحة للتوليد.' : 'Please select a valid image.'
        );
        return;
      }
      if (viewMode === 'MultiView') {
        const count = MULTI_VIEW_KEYS.filter((k) => Boolean(images[k])).length;
        if (count < 2 || count > 4) {
          this.uploadError.set(
            this.i18n.isRtl()
              ? 'وضع متعدد الزوايا يتطلب اختيار صورتين إلى 4 صور (أمام / خلف / يسار / يمين).'
              : 'MultiView mode requires 2 to 4 images (front / back / left / right).'
          );
          return;
        }
      }

      this.isUploading.set(true);
      this.aiUploadProgressText.set(
        this.i18n.isRtl() ? 'جاري إنشاء الطلب ورفع الصور إلى Google Drive...' : 'Creating job and uploading to Google Drive...'
      );
      try {
        const createdJob = await this.furnitureService.createAndUploadAiJob(
          {
            name,
            category: this.uploadForm.category,
            defaultWidthMeters: w,
            defaultDepthMeters: d,
            defaultHeightMeters: h,
            viewMode,
            images,
            onProgress: (view, pct) => {
              this.aiUploadProgressText.set(
                this.i18n.isRtl() ? `جاري رفع صورة (${view}): ${pct}%` : `Uploading (${view}): ${pct}%`
              );
            }
          },
          this.isAdminMode()
        );
        this.closeUploadModal();
        this.showToast(this.i18n.isRtl() ? 'تم إرسال الصور للمعالجة بنجاح!' : 'Images queued for AI 3D generation!', 'success');
        this.activeJobIds.add(createdJob.id);
        this.aiJobs.update((list) => [createdJob, ...list.filter((j) => j.id !== createdJob.id)]);
        this.startJobsPolling();
      } catch (err: any) {
        this.uploadError.set(
          extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر بدء توليد الأثاث بالذكاء الاصطناعي' : 'Failed to start AI generation')
        );
      } finally {
        this.isUploading.set(false);
        this.aiUploadProgressText.set(null);
      }
      return;
    }

    const glb = this.selectedGlbFile();
    if (!glb) {
      this.uploadError.set(this.i18n.isRtl() ? 'يرجى اختيار ملف .glb صالح.' : 'Please select a valid .glb file.');
      return;
    }

    this.isUploading.set(true);
    try {
      await this.furnitureService.uploadAndCreateAsset(
        {
          name,
          category: this.uploadForm.category,
          defaultWidthMeters: w,
          defaultDepthMeters: d,
          defaultHeightMeters: h,
          modelFile: glb,
          thumbnailFile: this.selectedThumbFile()
        },
        this.isAdminMode()
      );
      this.closeUploadModal();
      this.showToast(this.i18n.isRtl() ? 'تم رفع وإضافة قطعة الأثاث بنجاح!' : 'Furniture asset uploaded!', 'success');
      this.loadCatalog();
    } catch (err: any) {
      this.uploadError.set(
        extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر رفع قطعة الأثاث' : 'Failed to upload furniture asset')
      );
    } finally {
      this.isUploading.set(false);
    }
  }

  openEditModal(asset: FurnitureAssetDto): void {
    this.editForm = {
      name: asset.name,
      category: asset.category,
      width: asset.defaultWidthMeters,
      depth: asset.defaultDepthMeters,
      height: asset.defaultHeightMeters
    };
    this.editError.set(null);
    this.editingAsset.set(asset);
  }

  submitEdit(assetId: string): void {
    const name = this.editForm.name.trim();
    const w = Number(this.editForm.width);
    const d = Number(this.editForm.depth);
    const h = Number(this.editForm.height);
    if (!name || ![w, d, h].every((n) => Number.isFinite(n) && n >= 0.05 && n <= 50)) {
      this.editError.set(
        this.i18n.isRtl() ? 'يرجى إدخال اسم صالح وأبعاد بين 0.05 و 50 متراً.' : 'Enter a valid name and dimensions (0.05–50 m).'
      );
      return;
    }

    this.isSavingEdit.set(true);
    this.editError.set(null);

    this.furnitureService
      .patchAsset(
        assetId,
        {
          name,
          category: this.editForm.category,
          defaultWidthMeters: w,
          defaultDepthMeters: d,
          defaultHeightMeters: h
        },
        this.isAdminMode()
      )
      .subscribe({
        next: () => {
          this.isSavingEdit.set(false);
          this.editingAsset.set(null);
          this.showToast(this.i18n.isRtl() ? 'تم تحديث بيانات الأثاث بنجاح!' : 'Furniture asset updated!', 'success');
          this.loadCatalog();
        },
        error: (err) => {
          this.isSavingEdit.set(false);
          this.editError.set(
            extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر تحديث بيانات الأثاث' : 'Failed to update asset')
          );
        }
      });
  }

  archiveAsset(asset: FurnitureAssetDto): void {
    if (!window.confirm(
      this.i18n.isRtl()
        ? `هل تريد أرشفة "${asset.name}"؟ لن تظهر في الكتالوج، وستبقى الجولات المنشورة السابقة سليمة.`
        : `Archive "${asset.name}"? Published tours will stay intact.`
    )) {
      return;
    }
    this.archivingId.set(asset.id);
    this.furnitureService.archiveAsset(asset.id, this.isAdminMode()).subscribe({
      next: () => {
        this.archivingId.set(null);
        this.assets.update((list) => list.filter((item) => item.id !== asset.id));
        this.totalCount.update((c) => Math.max(0, c - 1));
        this.showToast(this.i18n.isRtl() ? 'تمت أرشفة قطعة الأثاث بنجاح.' : 'Furniture asset archived.', 'success');
      },
      error: (err) => {
        this.archivingId.set(null);
        this.showToast(
          extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر أرشفة قطعة الأثاث' : 'Failed to archive asset'),
          'error'
        );
      }
    });
  }

  showToast(message: string, type: 'success' | 'error' = 'success'): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastMessage.set(message);
    this.toastType.set(type);
    this.toastTimer = setTimeout(() => this.toastMessage.set(null), 4000);
  }
}
