import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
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

const CATEGORY_ICONS: Record<FurnitureCategory, string> = {
  Sofa: '🛋️',
  Bed: '🛏️',
  Dining: '🍽️',
  Table: '🪵',
  Chair: '🪑',
  Storage: '🗄️',
  Decor: '🖼️',
  Lighting: '💡'
};

@Component({
  selector: 'app-furniture-catalog',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="furniture-page" [dir]="i18n.dir()">
      <div class="page-header">
        <div>
          <div class="title-row">
            <h1>{{ isAdminMode() ? i18n.t('furniture.sharedTitle') : i18n.t('furniture.title') }}</h1>
            <span class="role-pill">{{ isAdminMode() ? 'SuperAdmin Shared' : 'Catalog' }}</span>
          </div>
          <p class="subtitle">نماذج الأثاث ثلاثية الأبعاد (.glb) الجاهزة للتنسيق الافتراضي داخل الشقق</p>
        </div>

        @if (canMutateCatalog()) {
          <div class="header-actions">
            <button
              type="button"
              class="btn btn-primary"
              data-testid="open-upload-furniture-btn"
              (click)="openUploadModal('glb')"
            >
              + {{ i18n.t('furniture.modeGlb') }}
            </button>
            <button
              type="button"
              class="btn btn-outline"
              data-testid="open-ai-furniture-btn"
              (click)="openUploadModal('ai')"
            >
              ✨ {{ i18n.t('furniture.modeAi') }}
            </button>
          </div>
        }
      </div>

      <!-- AI Generation Queue -->
      @if (aiJobs().length > 0 || isLoadingJobs()) {
        <section class="card ai-queue-card" data-testid="ai-generation-queue">
          <div class="queue-header">
            <div class="title-row">
              <h2>✨ {{ i18n.t('furniture.aiQueueTitle') }}</h2>
              @if (hasActiveAiJobs()) {
                <span class="badge badge-info">تحديث تلقائي كل 10 ثوانٍ</span>
              }
            </div>
            <button
              type="button"
              class="btn btn-outline btn-sm"
              [disabled]="isLoadingJobs()"
              (click)="loadAiJobs()"
            >
              🔄 تحديث
            </button>
          </div>

          <div class="queue-list">
            @for (job of aiJobs(); track job.id) {
              <div class="queue-row" [attr.data-job-id]="job.id">
                <div class="queue-main">
                  <div class="queue-title-line">
                    <strong>{{ job.name }}</strong>
                    <span class="badge badge-secondary">{{ i18n.t('furniture.categories.' + job.category) }}</span>
                    <span class="badge badge-info">{{ job.viewMode }}</span>
                    <span class="dims-pill ltr" dir="ltr">
                      {{ job.defaultWidthMeters | number:'1.2-2' }} × {{ job.defaultDepthMeters | number:'1.2-2' }} × {{ job.defaultHeightMeters | number:'1.2-2' }} m
                    </span>
                  </div>
                  @if (job.errorMessage) {
                    <div class="queue-error" data-testid="ai-job-error">⚠️ {{ job.errorMessage }}</div>
                  }
                </div>

                <div class="queue-actions">
                  <span class="badge" [ngClass]="getJobStatusBadgeClass(job.status)">
                    {{ i18n.t('furniture.jobStatus.' + job.status) }}
                  </span>
                  @if (job.status === 'Failed' && canMutateCatalog()) {
                    <button
                      type="button"
                      class="btn btn-outline btn-sm"
                      data-testid="retry-ai-job-btn"
                      [disabled]="retryingJobId() === job.id"
                      (click)="retryAiJob(job.id)"
                    >
                      {{ retryingJobId() === job.id ? '...' : '🔁 ' + i18n.t('furniture.aiRetry') }}
                    </button>
                  }
                </div>
              </div>
            }
          </div>
        </section>
      }

      <!-- Category Chips & Scope Filter -->
      <div class="filters-bar card">
        <div class="category-chips">
          <button
            type="button"
            class="chip-btn"
            [class.active]="selectedCategory() === ''"
            (click)="selectCategory('')"
          >
            {{ i18n.t('furniture.allCategories') }}
          </button>
          @for (cat of categories; track cat) {
            <button
              type="button"
              class="chip-btn"
              [class.active]="selectedCategory() === cat"
              (click)="selectCategory(cat)"
            >
              <span>{{ getCategoryIcon(cat) }}</span>
              <span>{{ i18n.t('furniture.categories.' + cat) }}</span>
            </button>
          }
        </div>

        @if (!isAdminMode()) {
          <div class="scope-row">
            <select
              [ngModel]="selectedScope()"
              (ngModelChange)="onScopeChange($event)"
              class="input-control scope-select"
            >
              <option value="all">{{ i18n.t('furniture.scope.all') }}</option>
              <option value="tenant">{{ i18n.t('furniture.scope.tenant') }}</option>
              <option value="shared">{{ i18n.t('furniture.scope.shared') }}</option>
            </select>
          </div>
        }
      </div>

      <!-- Assets Grid -->
      @if (isLoading()) {
        <div class="card loader-box py-5">
          <div class="spinner"></div>
          <span>{{ i18n.t('common.loading') }}</span>
        </div>
      } @else if (assets().length === 0) {
        <div class="card empty-box py-5">
          <p>لا توجد قطع أثاث في هذا التصنيف حالياً</p>
        </div>
      } @else {
        <div class="catalog-grid">
          @for (asset of assets(); track asset.id) {
            <div class="card asset-card">
              <div class="asset-thumb">
                @if (asset.signedThumbnailUrl) {
                  <img [src]="asset.signedThumbnailUrl" [alt]="asset.name" loading="lazy" />
                } @else {
                  <div class="thumb-placeholder">{{ getCategoryIcon(asset.category) }}</div>
                }
                @if (asset.isShared || !asset.tenantId) {
                  <span class="badge badge-info shared-badge">مشترك</span>
                }
              </div>

              <div class="asset-body">
                <div class="asset-title-row">
                  <strong class="asset-name">{{ asset.name }}</strong>
                  <span class="badge badge-secondary">{{ i18n.t('furniture.categories.' + asset.category) }}</span>
                </div>

                <div class="asset-meta">
                  <span class="dims-pill ltr" dir="ltr">
                    {{ asset.defaultWidthMeters | number:'1.2-2' }} × {{ asset.defaultDepthMeters | number:'1.2-2' }} × {{ asset.defaultHeightMeters | number:'1.2-2' }} m
                  </span>
                  <span class="size-txt ltr" dir="ltr">{{ formatSizeMb(asset.fileSizeBytes) }}</span>
                </div>

                @if (isLargeGlb(asset.fileSizeBytes)) {
                  <div class="advisory-pill" data-testid="card-large-glb-advisory">
                    ⚠️ &gt; 5 MB • {{ i18n.t('furniture.mobileAdvisory') }}
                  </div>
                }

                @if (canEditAsset(asset)) {
                  <div class="asset-actions">
                    <button
                      type="button"
                      class="btn btn-outline btn-sm"
                      (click)="openEditModal(asset)"
                    >
                      ✏️ {{ i18n.t('common.edit') }}
                    </button>
                    <button
                      type="button"
                      class="btn btn-outline btn-sm btn-archive"
                      [disabled]="archivingId() === asset.id"
                      (click)="archiveAsset(asset)"
                    >
                      🗄️ {{ i18n.t('furniture.archive') }}
                    </button>
                  </div>
                }
              </div>
            </div>
          }
        </div>
      }

      <!-- Pagination -->
      <div class="pagination-bar card">
        <span>إظهار {{ assets().length }} من {{ totalCount() }} قطعة (صفحة {{ currentPage }} من {{ totalPages() || 1 }})</span>
        <div class="page-nav">
          <button
            type="button"
            class="btn btn-outline btn-sm"
            [disabled]="currentPage <= 1 || isLoading()"
            (click)="onPageChange(currentPage - 1)"
          >
            السابق
          </button>
          <span>{{ currentPage }}</span>
          <button
            type="button"
            class="btn btn-outline btn-sm"
            [disabled]="currentPage >= totalPages() || isLoading()"
            (click)="onPageChange(currentPage + 1)"
          >
            التالي
          </button>
        </div>
      </div>

      <!-- UPLOAD / AI GENERATION MODAL -->
      @if (showUploadModal()) {
        <div class="modal-mask" (click)="closeUploadModal()">
          <div class="modal-box" (click)="$event.stopPropagation()">
            <div class="box-head">
              <div>
                <h2>{{ uploadMode() === 'glb' ? i18n.t('furniture.modeGlb') : i18n.t('furniture.modeAi') }}</h2>
                <p class="sub-head">
                  {{
                    uploadMode() === 'glb'
                      ? 'رفع نموذج .glb (≤ 25 MB) وصورة مصغرة اختيارية (PNG / WebP / JPG)'
                      : 'توليد نموذج .glb بالذكاء الاصطناعي من صورة واحدة أو 2–4 زوايا (PNG / WebP / JPG ≤ 10 MB)'
                  }}
                </p>
              </div>
              <button type="button" class="close-x" (click)="closeUploadModal()">✕</button>
            </div>

            <div class="modal-mode-tabs">
              <button
                type="button"
                class="mode-tab-btn"
                data-testid="tab-mode-glb"
                [class.active]="uploadMode() === 'glb'"
                [disabled]="isUploading()"
                (click)="switchUploadMode('glb')"
              >
                📦 {{ i18n.t('furniture.modeGlb') }}
              </button>
              <button
                type="button"
                class="mode-tab-btn"
                data-testid="tab-mode-ai"
                [class.active]="uploadMode() === 'ai'"
                [disabled]="isUploading()"
                (click)="switchUploadMode('ai')"
              >
                ✨ {{ i18n.t('furniture.modeAi') }}
              </button>
            </div>

            @if (uploadError()) {
              <div class="err-box" data-testid="furniture-upload-error">⚠️ {{ uploadError() }}</div>
            }

            <form (ngSubmit)="submitUpload()" class="modal-form">
              <div class="form-row">
                <label>اسم القطعة *</label>
                <input type="text" [(ngModel)]="uploadForm.name" name="name" class="input-control" maxlength="120" required />
              </div>

              <div class="form-row">
                <label>التصنيف *</label>
                <select [(ngModel)]="uploadForm.category" name="category" class="input-control" required>
                  @for (cat of categories; track cat) {
                    <option [value]="cat">{{ i18n.t('furniture.categories.' + cat) }} ({{ cat }})</option>
                  }
                </select>
              </div>

              <div class="dims-grid" dir="ltr">
                <div class="form-row">
                  <label>Width (m) *</label>
                  <input type="number" [(ngModel)]="uploadForm.width" name="width" step="0.05" min="0.05" max="50" class="input-control ltr" required />
                </div>
                <div class="form-row">
                  <label>Depth (m) *</label>
                  <input type="number" [(ngModel)]="uploadForm.depth" name="depth" step="0.05" min="0.05" max="50" class="input-control ltr" required />
                </div>
                <div class="form-row">
                  <label>Height (m) *</label>
                  <input type="number" [(ngModel)]="uploadForm.height" name="height" step="0.05" min="0.05" max="50" class="input-control ltr" required />
                </div>
              </div>

              @if (uploadMode() === 'glb') {
                <div class="form-row">
                  <label>ملف النموذج ثلاثي الأبعاد (.glb) *</label>
                  <input
                    type="file"
                    accept=".glb,model/gltf-binary"
                    class="input-control"
                    (change)="onGlbSelected($event)"
                  />
                  @if (selectedGlbFile(); as glb) {
                    <small class="hint-txt ltr">{{ glb.name }} ({{ formatSizeMb(glb.size) }})</small>
                    @if (isLargeGlb(glb.size)) {
                      <div class="advisory-pill" data-testid="upload-large-glb-advisory">
                        ⚠️ {{ i18n.t('furniture.mobileAdvisory') }}
                      </div>
                    }
                  }
                </div>

                <div class="form-row">
                  <label>صورة مصغرة اختيارية (PNG / WebP / JPG ≤ 2 MB)</label>
                  <input
                    type="file"
                    accept=".png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg"
                    class="input-control"
                    (change)="onThumbnailSelected($event)"
                  />
                  @if (selectedThumbFile(); as thumb) {
                    <small class="hint-txt ltr">{{ thumb.name }} ({{ formatSizeMb(thumb.size) }})</small>
                  }
                </div>
              } @else {
                <div class="form-row">
                  <label>نمط الإدخال بالصور *</label>
                  <div class="view-mode-toggle">
                    <button
                      type="button"
                      class="chip-btn"
                      data-testid="ai-viewmode-single"
                      [class.active]="aiViewMode() === 'SingleView'"
                      [disabled]="isUploading()"
                      (click)="setAiViewMode('SingleView')"
                    >
                      {{ i18n.t('furniture.aiSingleView') }}
                    </button>
                    <button
                      type="button"
                      class="chip-btn"
                      data-testid="ai-viewmode-multi"
                      [class.active]="aiViewMode() === 'MultiView'"
                      [disabled]="isUploading()"
                      (click)="setAiViewMode('MultiView')"
                    >
                      {{ i18n.t('furniture.aiMultiView') }}
                    </button>
                  </div>
                </div>

                @if (aiViewMode() === 'SingleView') {
                  <div class="form-row">
                    <label>{{ i18n.t('furniture.views.single') }} (PNG / WebP / JPG ≤ 10 MB) *</label>
                    <input
                      type="file"
                      accept=".png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg"
                      class="input-control"
                      data-testid="ai-file-single"
                      [disabled]="isUploading()"
                      (change)="onAiImageSelected('single', $event)"
                    />
                    @if (aiImages()['single']; as singleFile) {
                      <small class="hint-txt ltr">{{ singleFile.name }} ({{ formatSizeMb(singleFile.size) }})</small>
                    }
                  </div>
                } @else {
                  <div class="multi-view-grid">
                    @for (viewKey of multiViewKeys; track viewKey) {
                      <div class="view-slot">
                        <label>{{ i18n.t('furniture.views.' + viewKey) }}</label>
                        <input
                          type="file"
                          accept=".png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg"
                          class="input-control"
                          [attr.data-testid]="'ai-file-' + viewKey"
                          [disabled]="isUploading()"
                          (change)="onAiImageSelected(viewKey, $event)"
                        />
                        @if (aiImages()[viewKey]; as f) {
                          <div class="slot-file-meta">
                            <small class="hint-txt ltr">{{ f.name }} ({{ formatSizeMb(f.size) }})</small>
                            <button type="button" class="btn-clear-slot" (click)="clearAiImage(viewKey)">✕</button>
                          </div>
                        }
                      </div>
                    }
                  </div>
                  <small class="hint-txt">اختر من 2 إلى 4 صور لرفع دقة النموذج ثلاثي الأبعاد (تم اختيار {{ multiViewCount() }}).</small>
                }

                @if (aiUploadProgressText()) {
                  <div class="advisory-pill" data-testid="ai-upload-progress">{{ aiUploadProgressText() }}</div>
                }
              }

              <div class="box-foot">
                <button type="button" class="btn btn-secondary" [disabled]="isUploading()" (click)="closeUploadModal()">إلغاء</button>
                <button type="submit" class="btn btn-primary" data-testid="submit-furniture-modal-btn" [disabled]="isUploading()">
                  @if (isUploading()) {
                    <span>جاري الرفع...</span>
                  } @else {
                    <span>{{ uploadMode() === 'glb' ? 'رفع وحفظ' : i18n.t('furniture.aiGenerateBtn') }}</span>
                  }
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      <!-- EDIT MODAL -->
      @if (editingAsset(); as editTarget) {
        <div class="modal-mask" (click)="editingAsset.set(null)">
          <div class="modal-box" (click)="$event.stopPropagation()">
            <div class="box-head">
              <h2>تعديل بيانات قطعة الأثاث</h2>
              <button type="button" class="close-x" (click)="editingAsset.set(null)">✕</button>
            </div>

            @if (editError()) {
              <div class="err-box">⚠️ {{ editError() }}</div>
            }

            <form (ngSubmit)="submitEdit(editTarget.id)" class="modal-form">
              <div class="form-row">
                <label>الاسم *</label>
                <input type="text" [(ngModel)]="editForm.name" name="editName" class="input-control" maxlength="120" required />
              </div>

              <div class="form-row">
                <label>التصنيف *</label>
                <select [(ngModel)]="editForm.category" name="editCat" class="input-control" required>
                  @for (cat of categories; track cat) {
                    <option [value]="cat">{{ i18n.t('furniture.categories.' + cat) }}</option>
                  }
                </select>
              </div>

              <div class="dims-grid" dir="ltr">
                <div class="form-row">
                  <label>Width (m)</label>
                  <input type="number" [(ngModel)]="editForm.width" name="editW" step="0.05" min="0.05" max="50" class="input-control ltr" required />
                </div>
                <div class="form-row">
                  <label>Depth (m)</label>
                  <input type="number" [(ngModel)]="editForm.depth" name="editD" step="0.05" min="0.05" max="50" class="input-control ltr" required />
                </div>
                <div class="form-row">
                  <label>Height (m)</label>
                  <input type="number" [(ngModel)]="editForm.height" name="editH" step="0.05" min="0.05" max="50" class="input-control ltr" required />
                </div>
              </div>

              <div class="box-foot">
                <button type="button" class="btn btn-secondary" (click)="editingAsset.set(null)">إلغاء</button>
                <button type="submit" class="btn btn-primary" [disabled]="isSavingEdit()">
                  {{ isSavingEdit() ? 'جاري الحفظ...' : 'حفظ التعديلات' }}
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
    .furniture-page { display: flex; flex-direction: column; gap: 1rem; }
    .page-header { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; h1 { font-size: 1.45rem; margin: 0; } }
    .header-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .ai-queue-card { display: flex; flex-direction: column; gap: 0.75rem; }
    .queue-header { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; flex-wrap: wrap; h2 { font-size: 1.02rem; margin: 0; } }
    .queue-list { display: flex; flex-direction: column; gap: 0.5rem; }
    .queue-row { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; padding: 0.65rem 0.8rem; border-radius: 0.5rem; background: #0f172a; border: 1px solid var(--border-color); }
    .queue-main { display: flex; flex-direction: column; gap: 0.3rem; flex: 1; min-width: 220px; }
    .queue-title-line { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; }
    .queue-error { font-size: 0.76rem; color: #fca5a5; }
    .queue-actions { display: flex; align-items: center; gap: 0.45rem; }
    .modal-mode-tabs { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.4rem; padding: 0.75rem 1.25rem 0; }
    .mode-tab-btn {
      padding: 0.5rem 0.75rem; border-radius: 0.45rem; border: 1px solid var(--border-color); background: #0f172a; color: var(--text-muted); font-size: 0.8rem; font-weight: 700;
      &.active { background: var(--primary); color: var(--brand-primary-contrast, #0f172a); border-color: var(--primary); }
    }
    .view-mode-toggle { display: flex; gap: 0.45rem; flex-wrap: wrap; }
    .multi-view-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.6rem; }
    .view-slot { display: flex; flex-direction: column; gap: 0.25rem; background: #0f172a; padding: 0.5rem; border-radius: 0.45rem; border: 1px solid var(--border-color); label { font-size: 0.74rem; font-weight: 600; color: var(--text-main); } }
    .slot-file-meta { display: flex; justify-content: space-between; align-items: center; gap: 0.25rem; }
    .btn-clear-slot { color: #f87171; font-size: 0.75rem; padding: 0.1rem 0.3rem; }
    .title-row { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
    .role-pill { font-size: 0.72rem; background: rgba(14,165,233,0.15); color: #38bdf8; border: 1px solid rgba(14,165,233,0.35); padding: 0.15rem 0.55rem; border-radius: 9999px; font-weight: 700; }
    .subtitle { font-size: 0.84rem; color: var(--text-muted); margin: 0.25rem 0 0; }
    .filters-bar { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
    .category-chips { display: flex; gap: 0.45rem; flex-wrap: wrap; }
    .chip-btn {
      display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.4rem 0.75rem; border-radius: 9999px;
      border: 1px solid var(--border-color); background: #0f172a; color: var(--text-muted); font-size: 0.8rem; font-weight: 600;
      &:hover { color: var(--text-main); border-color: var(--primary); }
      &.active { background: var(--primary); color: var(--brand-primary-contrast, #0f172a); border-color: var(--primary); font-weight: 700; }
    }
    .scope-select { min-width: 170px; }
    .catalog-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 1rem; }
    .asset-card { display: flex; flex-direction: column; gap: 0.75rem; padding: 0.9rem; }
    .asset-thumb { position: relative; height: 150px; border-radius: 0.55rem; overflow: hidden; background: #0f172a; border: 1px solid var(--border-color); display: flex; align-items: center; justify-content: center; img { width: 100%; height: 100%; object-fit: cover; } }
    .thumb-placeholder { font-size: 2.8rem; }
    .shared-badge { position: absolute; top: 0.5rem; inset-inline-end: 0.5rem; }
    .asset-body { display: flex; flex-direction: column; gap: 0.5rem; flex: 1; }
    .asset-title-row { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
    .asset-name { font-size: 0.95rem; color: var(--text-main); }
    .asset-meta { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; font-size: 0.76rem; }
    .dims-pill { font-family: 'JetBrains Mono', monospace; color: #38bdf8; background: rgba(14,165,233,0.12); padding: 0.15rem 0.45rem; border-radius: 0.35rem; }
    .size-txt { color: var(--text-muted); font-family: monospace; }
    .advisory-pill { font-size: 0.72rem; color: #fbbf24; background: rgba(245,158,11,0.14); border: 1px solid rgba(245,158,11,0.4); padding: 0.25rem 0.5rem; border-radius: 0.35rem; }
    .asset-actions { display: flex; gap: 0.45rem; margin-top: auto; padding-top: 0.35rem; }
    .btn-archive { color: #f87171; border-color: rgba(239,68,68,0.4); }
    .pagination-bar { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; font-size: 0.82rem; }
    .page-nav { display: flex; align-items: center; gap: 0.65rem; }
    .modal-mask { position: fixed; inset: 0; background: rgba(0,0,0,0.75); display: flex; align-items: center; justify-content: center; z-index: 1000; padding: 1rem; }
    .modal-box { width: 100%; max-width: 500px; background: #162032; border: 1px solid var(--border-color); border-radius: 0.75rem; display: flex; flex-direction: column; max-height: 92vh; overflow-y: auto; }
    .box-head { padding: 1rem 1.25rem; border-bottom: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center; h2 { font-size: 1.1rem; margin: 0; } }
    .box-foot { padding: 0.75rem 1.25rem; border-top: 1px solid var(--border-color); display: flex; justify-content: flex-end; gap: 0.5rem; }
    .modal-form { display: flex; flex-direction: column; gap: 0.85rem; padding: 1.25rem; }
    .form-row { display: flex; flex-direction: column; gap: 0.25rem; label { font-size: 0.76rem; color: var(--text-muted); font-weight: 600; } }
    .dims-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.5rem; }
    .toast { position: fixed; bottom: 1.5rem; left: 50%; transform: translateX(-50%); padding: 0.65rem 1.25rem; border-radius: 0.5rem; font-weight: 700; z-index: 2000; &.success { background: #10b981; color: #fff; } &.error { background: #ef4444; color: #fff; } }
    .ltr { direction: ltr; text-align: left; }
    .py-5 { padding: 1.5rem 0; }
  `]
})
export class FurnitureCatalogComponent implements OnInit, OnDestroy {
  private readonly furnitureService = inject(FurnitureService);
  private readonly route = inject(ActivatedRoute);
  readonly authService = inject(AuthService);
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

  // AI Generation Queue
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
    if (this.toastTimer) clearTimeout(this.toastTimer);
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
          this.showToast(extractApiErrorMessage(err, 'تعذر تحميل كتالوج الأثاث'), 'error');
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

  getCategoryIcon(category: string): string {
    return CATEGORY_ICONS[category as FurnitureCategory] || '🛋️';
  }

  openUploadModal(mode: 'glb' | 'ai' = 'glb'): void {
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
    this.aiImages.update((map) => ({ ...map, [view]: file }));
  }

  clearAiImage(view: FurnitureJobViewKey): void {
    this.aiImages.update((map) => {
      const next = { ...map };
      delete next[view];
      return next;
    });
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
        this.showToast('تمت إعادة جدولة طلب التوليد بنجاح.', 'success');
      },
      error: (err) => {
        this.retryingJobId.set(null);
        this.showToast(extractApiErrorMessage(err, 'تعذر إعادة المحاولة'), 'error');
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
        return 'badge-secondary';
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
      this.uploadError.set('يرجى إدخال اسم قطعة الأثاث.');
      return;
    }

    const w = Number(this.uploadForm.width);
    const d = Number(this.uploadForm.depth);
    const h = Number(this.uploadForm.height);
    if (![w, d, h].every((n) => Number.isFinite(n) && n >= 0.05 && n <= 50)) {
      this.uploadError.set('الأبعاد المترية يجب أن تكون بين 0.05 و 50 متراً.');
      return;
    }

    if (this.uploadMode() === 'ai') {
      const viewMode = this.aiViewMode();
      const images = this.aiImages();
      if (viewMode === 'SingleView' && !images.single) {
        this.uploadError.set('يرجى اختيار صورة واحدة صالحة للتوليد.');
        return;
      }
      if (viewMode === 'MultiView') {
        const count = MULTI_VIEW_KEYS.filter((k) => Boolean(images[k])).length;
        if (count < 2 || count > 4) {
          this.uploadError.set('وضع متعدد الزوايا يتطلب اختيار صورتين إلى 4 صور (أمام / خلف / يسار / يمين).');
          return;
        }
      }

      this.isUploading.set(true);
      this.aiUploadProgressText.set('جاري إنشاء الطلب ورفع الصور إلى Google Drive...');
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
              this.aiUploadProgressText.set(`جاري رفع صورة (${view}): ${pct}%`);
            }
          },
          this.isAdminMode()
        );
        this.closeUploadModal();
        this.showToast('تم إرسال الصور للمعالجة بنجاح!', 'success');
        this.activeJobIds.add(createdJob.id);
        this.aiJobs.update((list) => [createdJob, ...list.filter((j) => j.id !== createdJob.id)]);
        this.startJobsPolling();
      } catch (err: any) {
        this.uploadError.set(extractApiErrorMessage(err, 'تعذر بدء توليد الأثاث بالذكاء الاصطناعي'));
      } finally {
        this.isUploading.set(false);
        this.aiUploadProgressText.set(null);
      }
      return;
    }

    const glb = this.selectedGlbFile();
    if (!glb) {
      this.uploadError.set('يرجى اختيار ملف .glb صالح.');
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
      this.showToast('تم رفع وإضافة قطعة الأثاث بنجاح!', 'success');
      this.loadCatalog();
    } catch (err: any) {
      this.uploadError.set(extractApiErrorMessage(err, 'تعذر رفع قطعة الأثاث'));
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
      this.editError.set('يرجى إدخال اسم صالح وأبعاد بين 0.05 و 50 متراً.');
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
          this.showToast('تم تحديث بيانات الأثاث بنجاح!', 'success');
          this.loadCatalog();
        },
        error: (err) => {
          this.isSavingEdit.set(false);
          this.editError.set(extractApiErrorMessage(err, 'تعذر تحديث بيانات الأثاث'));
        }
      });
  }

  archiveAsset(asset: FurnitureAssetDto): void {
    if (!window.confirm(`هل تريد أرشفة "${asset.name}"؟ لن تظهر في الكتالوج، وستبقى الجولات المنشورة السابقة سليمة.`)) {
      return;
    }
    this.archivingId.set(asset.id);
    this.furnitureService.archiveAsset(asset.id, this.isAdminMode()).subscribe({
      next: () => {
        this.archivingId.set(null);
        this.assets.update((list) => list.filter((item) => item.id !== asset.id));
        this.totalCount.update((c) => Math.max(0, c - 1));
        this.showToast('تمت أرشفة قطعة الأثاث بنجاح.', 'success');
      },
      error: (err) => {
        this.archivingId.set(null);
        this.showToast(extractApiErrorMessage(err, 'تعذر أرشفة قطعة الأثاث'), 'error');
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
