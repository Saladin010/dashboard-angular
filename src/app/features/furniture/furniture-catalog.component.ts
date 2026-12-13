import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { I18nService } from '../../core/services/i18n.service';
import {
  FurnitureService,
  isLargeGlbForMobile,
  validateFurnitureThumbnail,
  validateGlbFile
} from '../../core/services/furniture.service';
import {
  FURNITURE_CATEGORIES,
  FurnitureAssetDto,
  FurnitureCategory,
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
          <button
            type="button"
            class="btn btn-primary"
            data-testid="open-upload-furniture-btn"
            (click)="openUploadModal()"
          >
            + {{ i18n.t('furniture.upload') }}
          </button>
        }
      </div>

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

      <!-- UPLOAD MODAL -->
      @if (showUploadModal()) {
        <div class="modal-mask" (click)="closeUploadModal()">
          <div class="modal-box" (click)="$event.stopPropagation()">
            <div class="box-head">
              <div>
                <h2>{{ i18n.t('furniture.upload') }}</h2>
                <p class="sub-head">رفع نموذج .glb (≤ 25 MB) وصورة مصغرة اختيارية (PNG / WebP / JPG)</p>
              </div>
              <button type="button" class="close-x" (click)="closeUploadModal()">✕</button>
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

              <div class="box-foot">
                <button type="button" class="btn btn-secondary" (click)="closeUploadModal()">إلغاء</button>
                <button type="submit" class="btn btn-primary" [disabled]="isUploading()">
                  {{ isUploading() ? 'جاري الرفع...' : 'رفع وحفظ' }}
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
export class FurnitureCatalogComponent implements OnInit {
  private readonly furnitureService = inject(FurnitureService);
  private readonly route = inject(ActivatedRoute);
  readonly authService = inject(AuthService);
  readonly i18n = inject(I18nService);

  readonly categories = FURNITURE_CATEGORIES;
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

  readonly showUploadModal = signal(false);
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

  openUploadModal(): void {
    this.uploadForm = { name: '', category: 'Sofa', width: 2.0, depth: 0.9, height: 0.85 };
    this.selectedGlbFile.set(null);
    this.selectedThumbFile.set(null);
    this.uploadError.set(null);
    this.showUploadModal.set(true);
  }

  closeUploadModal(): void {
    this.showUploadModal.set(false);
    this.uploadError.set(null);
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
    const glb = this.selectedGlbFile();

    if (!name) {
      this.uploadError.set('يرجى إدخال اسم قطعة الأثاث.');
      return;
    }
    if (!glb) {
      this.uploadError.set('يرجى اختيار ملف .glb صالح.');
      return;
    }

    const w = Number(this.uploadForm.width);
    const d = Number(this.uploadForm.depth);
    const h = Number(this.uploadForm.height);
    if (![w, d, h].every((n) => Number.isFinite(n) && n >= 0.05 && n <= 50)) {
      this.uploadError.set('الأبعاد المترية يجب أن تكون بين 0.05 و 50 متراً.');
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
