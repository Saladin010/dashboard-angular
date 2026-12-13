import { CommonModule } from '@angular/common';
import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import {
  FURNITURE_CATEGORIES,
  FurnitureAssetDto,
  FurnitureCategory,
  FurnitureScope
} from '../../core/models/furniture.model';
import { RoomTransformDto, StagedFurnitureItemDto } from '../../core/models/scan.model';
import { FurnitureService } from '../../core/services/furniture.service';
import { I18nService } from '../../core/services/i18n.service';
import { extractApiErrorMessage } from '../../core/utils/api-error.util';

export const MAX_FURNITURE_PER_ROOM = 15;
export const MAX_FURNITURE_PER_PROPERTY = 60;
export const CATALOG_URL_REFRESH_MS = 15 * 60 * 1000;
export const MIN_FURNITURE_SCALE = 0.1;
export const MAX_FURNITURE_SCALE = 5.0;

export function clampFurnitureScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.max(MIN_FURNITURE_SCALE, Math.min(MAX_FURNITURE_SCALE, Number(scale.toFixed(3))));
}

export function normalizeYawDeg(yaw: number): number {
  if (!Number.isFinite(yaw)) return 0;
  const mod = ((yaw % 360) + 360) % 360;
  return Number(mod.toFixed(1));
}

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
  selector: 'app-furniture-staging-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="staging-panel" dir="rtl">
      <!-- Budgets & Visibility Header -->
      <div class="budgets-row">
        <div class="budget-pills">
          <span
            class="badge badge-xs"
            [ngClass]="roomFurnitureCount() >= maxPerRoom ? 'badge-warning' : 'badge-info'"
            data-testid="room-furniture-budget"
          >
            الغرفة: {{ roomFurnitureCount() }} / {{ maxPerRoom }}
          </span>
          <span
            class="badge badge-xs"
            [ngClass]="totalFurnitureCount() >= maxPerProperty ? 'badge-warning' : 'badge-secondary'"
            data-testid="property-furniture-budget"
          >
            العقار: {{ totalFurnitureCount() }} / {{ maxPerProperty }}
          </span>
        </div>

        <button
          type="button"
          class="btn btn-outline btn-xs"
          data-testid="toggle-furniture-visible-btn"
          (click)="toggleFurnitureVisible.emit(!furnitureVisible())"
        >
          {{ furnitureVisible() ? '👁️ إخفاء الأثاث' : '🚫 إظهار الأثاث' }}
        </button>
      </div>

      @if (!activeRoomId()) {
        <div class="empty-state-small">اختر أو أضف غرفة في مشهد الشقة لتنسيق الأثاث داخلها.</div>
      } @else {
        <div class="active-room-banner">
          الغرفة النشطة: <strong>{{ activeRoomLabel() || activeRoomId() }}</strong>
        </div>
      }

      @if (capWarning()) {
        <div class="cap-warning" data-testid="furniture-cap-warning">⚠️ {{ capWarning() }}</div>
      }

      <!-- Selected Furniture Inspector -->
      @if (selectedItem(); as item) {
        <section class="inspector-box" data-testid="furniture-inspector">
          <div class="inspector-head">
            <strong>خصائص القطعة المحددة</strong>
            <button
              type="button"
              class="btn-delete-xs"
              data-testid="remove-selected-furniture-btn"
              (click)="removeFurniture.emit(item.instanceId)"
              title="حذف قطعة الأثاث"
            >
              🗑️ حذف
            </button>
          </div>

          <div class="num-field">
            <label>التسمية</label>
            <input
              type="text"
              class="input-control input-sm"
              [ngModel]="item.label || ''"
              (ngModelChange)="updateFurnitureLabel.emit({ instanceId: item.instanceId, label: $event })"
            />
          </div>

          <div class="transform-grid" dir="ltr">
            <div class="num-field">
              <label>X (m)</label>
              <input
                type="number"
                step="0.05"
                class="input-control input-sm ltr"
                [ngModel]="item.transform.position[0]"
                (ngModelChange)="onPositionAxisChange(item, 0, $event)"
              />
            </div>
            <div class="num-field">
              <label>Y (m)</label>
              <input
                type="number"
                step="0.05"
                class="input-control input-sm ltr"
                [disabled]="isSelectedFloorLocked()"
                [ngModel]="item.transform.position[1]"
                (ngModelChange)="onPositionAxisChange(item, 1, $event)"
              />
            </div>
            <div class="num-field">
              <label>Z (m)</label>
              <input
                type="number"
                step="0.05"
                class="input-control input-sm ltr"
                [ngModel]="item.transform.position[2]"
                (ngModelChange)="onPositionAxisChange(item, 2, $event)"
              />
            </div>
            <div class="num-field">
              <label>Scale [0.1..5.0]</label>
              <input
                type="number"
                step="0.05"
                min="0.1"
                max="5.0"
                data-testid="furniture-scale-input"
                class="input-control input-sm ltr"
                [ngModel]="item.transform.scale"
                (ngModelChange)="onScaleChange(item, $event)"
              />
            </div>
          </div>

          <!-- Yaw 0..360 +90 Snap -->
          <div class="yaw-row">
            <div class="yaw-header">
              <label>الدوران (Yaw 0..360°)</label>
              <span class="yaw-val ltr">{{ normalizeYaw(item.transform.rotationEulerDeg[1]) }}°</span>
            </div>
            <div class="yaw-controls">
              <input
                type="range"
                min="0"
                max="360"
                step="1"
                class="range-input flex-1"
                [ngModel]="normalizeYaw(item.transform.rotationEulerDeg[1])"
                (ngModelChange)="onYawChange(item, $event)"
              />
              <button
                type="button"
                class="btn btn-outline btn-xs"
                data-testid="furniture-snap-90-btn"
                (click)="onSnapYaw90(item)"
              >
                +90°
              </button>
            </div>
          </div>

          <!-- Y-Lock & Snap to Floor -->
          <div class="floor-controls">
            <label class="lock-check">
              <input
                type="checkbox"
                data-testid="furniture-ylock-toggle"
                [ngModel]="isSelectedFloorLocked()"
                (ngModelChange)="toggleFloorLock.emit({ instanceId: item.instanceId, floorLocked: $event })"
              />
              <span>{{ i18n.t('studio.furniture.yLock') }}</span>
            </label>

            <button
              type="button"
              class="btn btn-primary btn-xs"
              data-testid="snap-furniture-floor-btn"
              (click)="snapToFloor.emit(item.instanceId)"
            >
              📐 {{ i18n.t('studio.furniture.snapToFloor') }}
            </button>
          </div>
        </section>
      }

      <!-- Room Staged List -->
      <section class="staged-list-sec">
        <div class="sec-head">
          <strong>الأثاث في هذه الغرفة ({{ roomItems().length }})</strong>
        </div>
        <div class="staged-list">
          @for (item of roomItems(); track item.instanceId) {
            <div
              class="staged-row"
              [class.active]="selectedInstanceId() === item.instanceId"
              (click)="selectFurniture.emit({ instanceId: item.instanceId, focus: true })"
            >
              <span class="staged-name">{{ item.label || 'قطعة أثاث' }}</span>
              <button
                type="button"
                class="btn-delete-xs"
                (click)="$event.stopPropagation(); removeFurniture.emit(item.instanceId)"
              >
                🗑️
              </button>
            </div>
          } @empty {
            <div class="empty-state-small">لم يتم وضع أثاث في هذه الغرفة بعد</div>
          }
        </div>
      </section>

      <!-- Catalog Picker -->
      <section class="catalog-sec">
        <div class="sec-head">
          <strong>كتالوج الأثاث</strong>
          <select
            [ngModel]="selectedScope()"
            (ngModelChange)="onScopeChange($event)"
            class="input-control input-xs scope-select"
          >
            <option value="all">{{ i18n.t('furniture.scope.all') }}</option>
            <option value="tenant">{{ i18n.t('furniture.scope.tenant') }}</option>
            <option value="shared">{{ i18n.t('furniture.scope.shared') }}</option>
          </select>
        </div>

        <div class="chips-scroll">
          <button
            type="button"
            class="mini-chip"
            [class.active]="selectedCategory() === ''"
            (click)="onCategorySelect('')"
          >
            {{ i18n.t('furniture.allCategories') }}
          </button>
          @for (cat of categories; track cat) {
            <button
              type="button"
              class="mini-chip"
              [class.active]="selectedCategory() === cat"
              (click)="onCategorySelect(cat)"
            >
              {{ getCategoryIcon(cat) }} {{ i18n.t('furniture.categories.' + cat) }}
            </button>
          }
        </div>

        @if (catalogError()) {
          <div class="cap-warning">⚠️ {{ catalogError() }}</div>
        }

        @if (catalogLoading()) {
          <div class="empty-state-small">{{ i18n.t('common.loading') }}</div>
        } @else {
          <div class="catalog-mini-grid">
            @for (asset of catalogAssets(); track asset.id) {
              <button
                type="button"
                class="catalog-item-btn"
                [disabled]="busy() || !canAddToActiveRoom()"
                (click)="onCatalogItemClick(asset)"
                [title]="asset.name"
              >
                @if (asset.signedThumbnailUrl) {
                  <img [src]="asset.signedThumbnailUrl" [alt]="asset.name" class="mini-thumb" loading="lazy" />
                } @else {
                  <span class="mini-icon">{{ getCategoryIcon(asset.category) }}</span>
                }
                <span class="mini-name">{{ asset.name }}</span>
                <span class="mini-dims ltr" dir="ltr">
                  {{ asset.defaultWidthMeters | number:'1.1-1' }}×{{ asset.defaultDepthMeters | number:'1.1-1' }}m
                </span>
              </button>
            } @empty {
              <div class="empty-state-small">لا توجد عناصر أثاث متاحة</div>
            }
          </div>
        }
      </section>
    </div>
  `,
  styles: [`
    .staging-panel { display: flex; flex-direction: column; gap: 0.65rem; }
    .budgets-row { display: flex; justify-content: space-between; align-items: center; gap: 0.4rem; flex-wrap: wrap; }
    .budget-pills { display: flex; gap: 0.35rem; align-items: center; }
    .active-room-banner { font-size: 0.74rem; color: var(--text-muted); background: #0f172a; padding: 0.35rem 0.5rem; border-radius: 0.35rem; border: 1px solid var(--border-color); }
    .cap-warning { font-size: 0.72rem; color: #fbbf24; background: rgba(245,158,11,0.14); border: 1px solid rgba(245,158,11,0.45); border-radius: 0.35rem; padding: 0.35rem 0.5rem; }
    .inspector-box, .staged-list-sec, .catalog-sec { display: flex; flex-direction: column; gap: 0.45rem; background: #0f172a; border: 1px solid var(--border-color); border-radius: 0.4rem; padding: 0.5rem; }
    .inspector-head, .sec-head { display: flex; justify-content: space-between; align-items: center; gap: 0.4rem; font-size: 0.74rem; color: #e2e8f0; }
    .transform-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.35rem; }
    .num-field { display: flex; flex-direction: column; gap: 0.15rem; label { font-size: 0.65rem; color: var(--text-muted); } }
    .input-sm { padding: 0.28rem 0.45rem; font-size: 0.75rem; }
    .input-xs { padding: 0.2rem 0.4rem; font-size: 0.72rem; }
    .yaw-row { display: flex; flex-direction: column; gap: 0.25rem; }
    .yaw-header { display: flex; justify-content: space-between; font-size: 0.67rem; color: var(--text-muted); .yaw-val { font-family: monospace; color: #38bdf8; } }
    .yaw-controls { display: flex; align-items: center; gap: 0.4rem; }
    .range-input { accent-color: var(--primary); cursor: pointer; }
    .flex-1 { flex: 1; }
    .floor-controls { display: flex; justify-content: space-between; align-items: center; gap: 0.4rem; flex-wrap: wrap; }
    .lock-check { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.72rem; color: var(--text-main); cursor: pointer; input { accent-color: var(--primary); } }
    .staged-list { display: flex; flex-direction: column; gap: 0.25rem; max-height: 130px; overflow-y: auto; }
    .staged-row { display: flex; justify-content: space-between; align-items: center; padding: 0.3rem 0.45rem; border-radius: 0.3rem; border: 1px solid var(--border-color); background: #1e293b; font-size: 0.74rem; cursor: pointer; &.active { border-color: var(--primary); background: rgba(16,185,129,0.12); } }
    .staged-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .btn-delete-xs { color: #f87171; font-size: 0.72rem; padding: 0.15rem 0.35rem; }
    .scope-select { width: auto; min-width: 110px; }
    .chips-scroll { display: flex; gap: 0.3rem; flex-wrap: wrap; }
    .mini-chip { padding: 0.2rem 0.5rem; border-radius: 9999px; border: 1px solid var(--border-color); background: #1e293b; color: var(--text-muted); font-size: 0.68rem; font-weight: 600; &.active { background: var(--primary); color: var(--brand-primary-contrast, #0f172a); border-color: var(--primary); font-weight: 700; } }
    .catalog-mini-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.4rem; max-height: 260px; overflow-y: auto; }
    .catalog-item-btn {
      display: flex; flex-direction: column; align-items: center; gap: 0.25rem; padding: 0.45rem;
      border-radius: 0.4rem; border: 1px solid var(--border-color); background: #1e293b; color: var(--text-main); text-align: center;
      &:hover:not(:disabled) { border-color: var(--primary); }
      &:disabled { opacity: 0.45; cursor: not-allowed; }
    }
    .mini-thumb { width: 100%; height: 54px; object-fit: cover; border-radius: 0.25rem; }
    .mini-icon { font-size: 1.5rem; height: 54px; display: flex; align-items: center; }
    .mini-name { font-size: 0.72rem; font-weight: 600; width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .mini-dims { font-size: 0.63rem; color: #38bdf8; font-family: monospace; }
    .empty-state-small { font-size: 0.68rem; color: var(--text-muted); font-style: italic; }
    .ltr { direction: ltr; text-align: left; }
  `]
})
export class FurnitureStagingPanelComponent implements OnInit {
  private readonly furnitureService = inject(FurnitureService);
  readonly i18n = inject(I18nService);

  readonly maxPerRoom = MAX_FURNITURE_PER_ROOM;
  readonly maxPerProperty = MAX_FURNITURE_PER_PROPERTY;
  readonly categories = FURNITURE_CATEGORIES;

  readonly activeRoomId = input<string>('');
  readonly activeRoomLabel = input<string>('');
  readonly stagedItems = input<StagedFurnitureItemDto[]>([]);
  readonly selectedInstanceId = input<string | null>(null);
  readonly floorLockedMap = input<Record<string, boolean>>({});
  readonly furnitureVisible = input<boolean>(true);
  readonly busy = input<boolean>(false);

  readonly spawnFurniture = output<FurnitureAssetDto>();
  readonly selectFurniture = output<{ instanceId: string; focus?: boolean }>();
  readonly updateFurnitureTransform = output<{ instanceId: string; transform: RoomTransformDto }>();
  readonly updateFurnitureLabel = output<{ instanceId: string; label: string }>();
  readonly toggleFloorLock = output<{ instanceId: string; floorLocked: boolean }>();
  readonly snapToFloor = output<string>();
  readonly removeFurniture = output<string>();
  readonly toggleFurnitureVisible = output<boolean>();

  readonly catalogAssets = signal<FurnitureAssetDto[]>([]);
  readonly catalogLoading = signal(false);
  readonly catalogError = signal<string | null>(null);
  readonly selectedCategory = signal<string>('');
  readonly selectedScope = signal<FurnitureScope>('all');
  readonly lastFetchedAtMs = signal<number>(0);

  readonly roomItems = computed(() => {
    const roomId = this.activeRoomId();
    if (!roomId) return [];
    return this.stagedItems().filter((i) => i.roomInstanceId === roomId);
  });

  readonly roomFurnitureCount = computed(() => this.roomItems().length);
  readonly totalFurnitureCount = computed(() => this.stagedItems().length);

  readonly selectedItem = computed(() => {
    const id = this.selectedInstanceId();
    if (!id) return null;
    return this.stagedItems().find((i) => i.instanceId === id) ?? null;
  });

  readonly isSelectedFloorLocked = computed(() => {
    const id = this.selectedInstanceId();
    if (!id) return true;
    const val = this.floorLockedMap()[id];
    return val !== false;
  });

  readonly capWarning = computed<string | null>(() => {
    if (this.totalFurnitureCount() >= MAX_FURNITURE_PER_PROPERTY) {
      return this.i18n.t('studio.furniture.propertyLimit');
    }
    if (this.activeRoomId() && this.roomFurnitureCount() >= MAX_FURNITURE_PER_ROOM) {
      return this.i18n.t('studio.furniture.roomLimit');
    }
    return null;
  });

  readonly canAddToActiveRoom = computed<boolean>(() => {
    return (
      Boolean(this.activeRoomId()) &&
      this.roomFurnitureCount() < MAX_FURNITURE_PER_ROOM &&
      this.totalFurnitureCount() < MAX_FURNITURE_PER_PROPERTY
    );
  });

  ngOnInit(): void {
    void this.loadCatalog();
  }

  async loadCatalog(): Promise<void> {
    this.catalogLoading.set(true);
    this.catalogError.set(null);
    try {
      const res = await firstValueFrom(
        this.furnitureService.getCatalog({
          category: this.selectedCategory() || undefined,
          scope: this.selectedScope(),
          page: 1,
          pageSize: 50
        })
      );
      this.catalogAssets.set(res.items || []);
      this.lastFetchedAtMs.set(Date.now());
    } catch (err) {
      this.catalogError.set(extractApiErrorMessage(err, 'تعذر تحميل كتالوج الأثاث'));
    } finally {
      this.catalogLoading.set(false);
    }
  }

  onCategorySelect(cat: string): void {
    this.selectedCategory.set(cat);
    void this.loadCatalog();
  }

  onScopeChange(scope: FurnitureScope): void {
    this.selectedScope.set(scope);
    void this.loadCatalog();
  }

  async onCatalogItemClick(asset: FurnitureAssetDto): Promise<void> {
    if (!this.canAddToActiveRoom()) return;

    let targetAsset = asset;
    if (Date.now() - this.lastFetchedAtMs() >= CATALOG_URL_REFRESH_MS) {
      await this.loadCatalog();
      targetAsset = this.catalogAssets().find((a) => a.id === asset.id) ?? asset;
    }

    this.spawnFurniture.emit(targetAsset);
  }

  onPositionAxisChange(item: StagedFurnitureItemDto, axis: 0 | 1 | 2, rawValue: number | string): void {
    const num = Number(rawValue);
    if (!Number.isFinite(num)) return;
    const pos: [number, number, number] = [...item.transform.position];
    pos[axis] = Number(num.toFixed(3));
    this.updateFurnitureTransform.emit({
      instanceId: item.instanceId,
      transform: { ...item.transform, position: pos }
    });
  }

  onYawChange(item: StagedFurnitureItemDto, rawValue: number | string): void {
    const num = Number(rawValue);
    if (!Number.isFinite(num)) return;
    const rot: [number, number, number] = [...item.transform.rotationEulerDeg];
    rot[1] = normalizeYawDeg(num);
    this.updateFurnitureTransform.emit({
      instanceId: item.instanceId,
      transform: { ...item.transform, rotationEulerDeg: rot }
    });
  }

  onSnapYaw90(item: StagedFurnitureItemDto): void {
    const current = normalizeYawDeg(item.transform.rotationEulerDeg[1] ?? 0);
    const snapped = normalizeYawDeg(Math.floor(current / 90) * 90 + 90);
    this.onYawChange(item, snapped);
  }

  onScaleChange(item: StagedFurnitureItemDto, rawValue: number | string): void {
    const num = Number(rawValue);
    if (!Number.isFinite(num)) return;
    const clamped = clampFurnitureScale(num);
    this.updateFurnitureTransform.emit({
      instanceId: item.instanceId,
      transform: { ...item.transform, scale: clamped }
    });
  }

  normalizeYaw(yaw: number): number {
    return normalizeYawDeg(yaw);
  }

  getCategoryIcon(cat: string): string {
    return CATEGORY_ICONS[cat as FurnitureCategory] || '🛋️';
  }
}
