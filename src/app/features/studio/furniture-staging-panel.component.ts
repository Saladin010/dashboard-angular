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
  selector: 'app-furniture-staging-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="fs-panel" [attr.dir]="i18n.dir()">
      <!-- Budgets & Visibility Header -->
      <div class="fs-top">
        <div class="fs-pills">
          <span class="fs-tag tab" [class.is-warn]="roomFurnitureCount() >= maxPerRoom" data-testid="room-furniture-budget">
            {{ i18n.isRtl() ? 'الغرفة:' : 'Room:' }} {{ roomFurnitureCount() }}/{{ maxPerRoom }}
          </span>
          <span class="fs-tag tab" [class.is-warn]="totalFurnitureCount() >= maxPerProperty" data-testid="property-furniture-budget">
            {{ i18n.isRtl() ? 'العقار:' : 'Total:' }} {{ totalFurnitureCount() }}/{{ maxPerProperty }}
          </span>
        </div>

        <button type="button" class="fs-btn" data-testid="toggle-furniture-visible-btn" (click)="toggleFurnitureVisible.emit(!furnitureVisible())">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            @if (furnitureVisible()) { <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" /> }
            @else { <path d="M17.94 17.94A10.9 10.9 0 0 1 12 19c-6.5 0-10-7-10-7a18.5 18.5 0 0 1 5.06-5.94M9.9 4.24A10.5 10.5 0 0 1 12 4c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22" /> }
          </svg>
          <span>{{ furnitureVisible() ? (i18n.isRtl() ? 'إخفاء' : 'Hide') : (i18n.isRtl() ? 'إظهار' : 'Show') }}</span>
        </button>
      </div>

      @if (!activeRoomId()) {
        <div class="fs-empty">{{ i18n.isRtl() ? 'اختر أو أضف غرفة لتنسيق الأثاث داخلها.' : 'Select or add a room to stage furniture inside it.' }}</div>
      } @else {
        <div class="fs-active">
          <span>{{ i18n.isRtl() ? 'الغرفة النشطة:' : 'Active room:' }}</span>
          <strong dir="auto">{{ activeRoomLabel() || activeRoomId() }}</strong>
        </div>
      }

      @if (capWarning()) {
        <div class="fs-warn" data-testid="furniture-cap-warning">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" /></svg>
          <span>{{ capWarning() }}</span>
        </div>
      }

      <!-- Selected Furniture Inspector -->
      @if (selectedItem(); as item) {
        <section class="fs-box" data-testid="furniture-inspector">
          <div class="fs-head">
            <strong>{{ i18n.isRtl() ? 'خصائص القطعة المحددة' : 'Selected Piece' }}</strong>
            <button type="button" class="fs-del" data-testid="remove-selected-furniture-btn" (click)="removeFurniture.emit(item.instanceId)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14" /></svg>
              <span>{{ i18n.isRtl() ? 'حذف' : 'Remove' }}</span>
            </button>
          </div>

          <div class="fs-field">
            <label>{{ i18n.isRtl() ? 'التسمية' : 'Label' }}</label>
            <input type="text" dir="auto" class="fs-in" [ngModel]="item.label || ''" (ngModelChange)="updateFurnitureLabel.emit({ instanceId: item.instanceId, label: $event })" />
          </div>

          <div class="fs-grid-2" dir="ltr">
            <div class="fs-field"><label>X (m)</label><input type="number" step="0.05" class="fs-in mono" [ngModel]="item.transform.position[0]" (ngModelChange)="onPositionAxisChange(item, 0, $event)" /></div>
            <div class="fs-field"><label>Y (m)</label><input type="number" step="0.05" class="fs-in mono" [disabled]="isSelectedFloorLocked()" [ngModel]="item.transform.position[1]" (ngModelChange)="onPositionAxisChange(item, 1, $event)" /></div>
            <div class="fs-field"><label>Z (m)</label><input type="number" step="0.05" class="fs-in mono" [ngModel]="item.transform.position[2]" (ngModelChange)="onPositionAxisChange(item, 2, $event)" /></div>
            <div class="fs-field"><label>Scale [0.1–5.0]</label><input type="number" step="0.05" min="0.1" max="5.0" data-testid="furniture-scale-input" class="fs-in mono" [ngModel]="item.transform.scale" (ngModelChange)="onScaleChange(item, $event)" /></div>
          </div>

          <div class="fs-yaw">
            <div class="fs-head">
              <span class="muted">{{ i18n.isRtl() ? 'الدوران (Yaw 0–360°)' : 'Rotation (Yaw 0–360°)' }}</span>
              <span class="yaw-val ltr mono tab">{{ normalizeYaw(item.transform.rotationEulerDeg[1]) }}°</span>
            </div>
            <div class="yaw-row">
              <input type="range" min="0" max="360" step="1" class="fs-range" [ngModel]="normalizeYaw(item.transform.rotationEulerDeg[1])" (ngModelChange)="onYawChange(item, $event)" />
              <button type="button" class="fs-btn" dir="ltr" data-testid="furniture-snap-90-btn" (click)="onSnapYaw90(item)">+90°</button>
            </div>
          </div>

          <div class="fs-top">
            <label class="fs-lock">
              <input type="checkbox" data-testid="furniture-ylock-toggle" [ngModel]="isSelectedFloorLocked()" (ngModelChange)="toggleFloorLock.emit({ instanceId: item.instanceId, floorLocked: $event })" />
              <span>{{ i18n.t('studio.furniture.yLock') }}</span>
            </label>
            <button type="button" class="fs-btn is-pri" data-testid="snap-furniture-floor-btn" (click)="snapToFloor.emit(item.instanceId)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18M12 4v11m-4-4 4 4 4-4" /></svg>
              <span>{{ i18n.t('studio.furniture.snapToFloor') }}</span>
            </button>
          </div>
        </section>
      }

      <!-- Room Staged List -->
      <section class="fs-box">
        <div class="fs-head">
          <strong>{{ i18n.isRtl() ? 'الأثاث في هذه الغرفة' : 'Staged in Room' }} ({{ roomItems().length }})</strong>
        </div>
        <div class="fs-list">
          @for (item of roomItems(); track item.instanceId) {
            <div class="fs-row" [class.active]="selectedInstanceId() === item.instanceId" (click)="selectFurniture.emit({ instanceId: item.instanceId, focus: true })">
              <span class="fs-name" dir="auto">{{ item.label || (i18n.isRtl() ? 'قطعة أثاث' : 'Furniture Piece') }}</span>
              <button type="button" class="fs-del" (click)="$event.stopPropagation(); removeFurniture.emit(item.instanceId)" [attr.aria-label]="i18n.isRtl() ? 'حذف' : 'Remove'">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14" /></svg>
              </button>
            </div>
          } @empty {
            <div class="fs-empty">{{ i18n.isRtl() ? 'لم يتم وضع أثاث في هذه الغرفة بعد.' : 'No furniture placed in this room yet.' }}</div>
          }
        </div>
      </section>

      <!-- Catalog Picker -->
      <section class="fs-box">
        <div class="fs-head">
          <strong>{{ i18n.isRtl() ? 'كتالوج الأثاث' : 'Catalog' }}</strong>
          <div class="fs-cat-meta">
            <span class="muted xs tab">{{ i18n.isRtl() ? 'تحديث 15د' : '15m refresh' }}</span>
            <select [ngModel]="selectedScope()" (ngModelChange)="onScopeChange($event)" class="fs-in fs-sel">
              <option value="all">{{ i18n.t('furniture.scope.all') }}</option>
              <option value="tenant">{{ i18n.t('furniture.scope.tenant') }}</option>
              <option value="shared">{{ i18n.t('furniture.scope.shared') }}</option>
            </select>
          </div>
        </div>

        <div class="fs-chips">
          <button type="button" class="fs-chip" [class.active]="selectedCategory() === ''" (click)="onCategorySelect('')">{{ i18n.t('furniture.allCategories') }}</button>
          @for (cat of categories; track cat) {
            <button type="button" class="fs-chip" [class.active]="selectedCategory() === cat" (click)="onCategorySelect(cat)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="getCategoryPath(cat)" /></svg>
              <span>{{ i18n.t('furniture.categories.' + cat) }}</span>
            </button>
          }
        </div>

        @if (catalogError()) {
          <div class="fs-warn">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" /></svg>
            <span>{{ catalogError() }}</span>
          </div>
        }

        @if (catalogLoading()) {
          <div class="fs-empty">{{ i18n.t('common.loading') }}</div>
        } @else {
          <div class="fs-cat-grid">
            @for (asset of catalogAssets(); track asset.id) {
              <button type="button" class="catalog-item-btn" [disabled]="busy() || !canAddToActiveRoom()" (click)="onCatalogItemClick(asset)" [title]="asset.name">
                <div class="fs-thumb">
                  @if (asset.signedThumbnailUrl) {
                    <img [src]="asset.signedThumbnailUrl" [alt]="asset.name" loading="lazy" />
                  } @else {
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="getCategoryPath(asset.category)" /></svg>
                  }
                </div>
                <span class="mini-name" dir="auto">{{ asset.name }}</span>
                <span class="mini-dims ltr mono tab">{{ asset.defaultWidthMeters | number:'1.1-1' }}×{{ asset.defaultDepthMeters | number:'1.1-1' }}m</span>
              </button>
            } @empty {
              <div class="fs-empty">{{ i18n.isRtl() ? 'لا توجد عناصر أثاث متاحة.' : 'No furniture items available.' }}</div>
            }
          </div>
        }
      </section>
    </div>
  `,
  styles: [`
    :host { display:block; }
    .fs-panel { display:flex; flex-direction:column; gap:.65rem; }
    .fs-top,.fs-head,.fs-cat-meta { display:flex; justify-content:space-between; align-items:center; gap:.4rem; flex-wrap:wrap; }
    .fs-pills { display:flex; gap:.32rem; align-items:center; }
    .fs-tag { font-size:.69rem; padding:.18rem .52rem; border-radius:999px; background:#141312; border:1px solid #ffffff1f; color:#d8d1c5; &.is-warn { color:#fcd34d; border-color:#f2a33a61; background:#f2a33a1a; } }
    .fs-active { display:flex; align-items:center; gap:.35rem; font-size:.73rem; color:#a49d92; background:#141312; border:1px solid #ffffff14; border-radius:7px; padding:.38rem .58rem; strong { color:#eeeae3; font-weight:500; } }
    .fs-warn { display:flex; align-items:center; gap:.35rem; font-size:.71rem; color:#fcd34d; background:#f2a33a17; border:1px solid #f2a33a52; border-radius:7px; padding:.38rem .55rem; svg { width:13px; height:13px; fill:none; stroke:currentColor; stroke-width:1.7; flex-shrink:0; } }
    .fs-box { display:flex; flex-direction:column; gap:.48rem; background:#141312; border:1px solid #ffffff14; border-radius:8px; padding:.58rem; strong { font-size:.74rem; font-weight:500; color:#eeeae3; } }
    .fs-grid-2 { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.35rem; }
    .fs-field { display:flex; flex-direction:column; gap:.15rem; label { font-size:.63rem; color:#a49d92; } }
    .fs-in { width:100%; height:30px; padding:0 .45rem; border-radius:6px; border:1px solid #ffffff1f; background:#1c1b19; color:#eeeae3; font:inherit; font-size:.73rem; outline:none; transition:.4s ease; &:focus { border-color:#f2a33a; } &:disabled { opacity:.45; } option { background:#1c1b19; color:#eeeae3; } }
    .fs-in.mono { font-family:'JetBrains Mono',monospace; font-variant-numeric:tabular-nums; text-align:left; }
    .fs-sel { appearance:none; width:auto; min-width:108px; height:28px; padding-inline-end:1.65rem; background:#1c1b19 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23a49d92' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right .48rem center / 11px; }
    :host-context([dir='rtl']) .fs-sel { background-position:left .48rem center; }
    .fs-btn { display:inline-flex; align-items:center; justify-content:center; gap:.3rem; height:28px; padding:0 .62rem; border-radius:999px; border:1px solid #ffffff1f; background:#eeeae30f; color:#eeeae3; font-size:.7rem; font-weight:500; white-space:nowrap; cursor:pointer; transition:.4s ease,transform .45s var(--ease-tactile); svg { width:13px; height:13px; fill:none; stroke:currentColor; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; } &:hover:not(:disabled) { background:#eeeae324; border-color:#eeeae347; transform:translateY(-1px); } &.is-pri { background:var(--ref-brand-primary); border-color:var(--ref-brand-primary); color:var(--ref-brand-contrast); } }
    .fs-del { display:inline-flex; align-items:center; gap:.22rem; color:#fca5a5; font-size:.7rem; padding:.15rem .35rem; border-radius:6px; cursor:pointer; svg { width:13px; height:13px; fill:none; stroke:currentColor; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; } &:hover { background:#ef444424; } }
    .fs-yaw { display:flex; flex-direction:column; gap:.2rem; } .yaw-row { display:flex; align-items:center; gap:.4rem; } .yaw-val { font-size:.7rem; color:#7dd3fc; }
    .fs-range { flex:1; accent-color:var(--ref-brand-primary); cursor:pointer; }
    .fs-lock { display:inline-flex; align-items:center; gap:.32rem; font-size:.7rem; color:#d8d1c5; cursor:pointer; input { accent-color:var(--ref-brand-primary); } }
    .fs-list { display:flex; flex-direction:column; gap:.25rem; max-height:130px; overflow-y:auto; scrollbar-width:thin; scrollbar-color:#ffffff2e transparent; }
    .fs-row { display:flex; justify-content:space-between; align-items:center; gap:.35rem; padding:.32rem .5rem; border-radius:6px; border:1px solid #ffffff14; background:#1c1b19; font-size:.73rem; cursor:pointer; transition:.4s ease; &:hover { background:#24221f; } &.active { border-color:var(--ref-brand-primary); background:#10b9811a; } }
    .fs-name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .fs-chips { display:flex; gap:.28rem; flex-wrap:wrap; }
    .fs-chip { display:inline-flex; align-items:center; gap:.26rem; padding:.22rem .52rem; border-radius:999px; border:1px solid #ffffff14; background:#1c1b19; color:#a49d92; font-size:.67rem; font-weight:500; cursor:pointer; transition:.4s ease; svg { width:11px; height:11px; fill:none; stroke:currentColor; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; } &:hover { color:#eeeae3; border-color:#eeeae338; } &.active { background:var(--ref-brand-primary); border-color:var(--ref-brand-primary); color:var(--ref-brand-contrast); } }
    .fs-cat-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.4rem; max-height:240px; overflow-y:auto; scrollbar-width:thin; scrollbar-color:#ffffff2e transparent; }
    .fs-list::-webkit-scrollbar,.fs-cat-grid::-webkit-scrollbar { width:5px; }
    .fs-list::-webkit-scrollbar-track,.fs-cat-grid::-webkit-scrollbar-track { background:transparent; }
    .fs-list::-webkit-scrollbar-thumb,.fs-cat-grid::-webkit-scrollbar-thumb { background:#ffffff26; border-radius:999px; }
    .catalog-item-btn { display:flex; flex-direction:column; align-items:center; gap:.26rem; padding:.42rem; border-radius:8px; border:1px solid #ffffff14; background:#1c1b19; color:#eeeae3; text-align:center; cursor:pointer; transition:.4s ease,transform .45s var(--ease-tactile); &:hover:not(:disabled) { background:#24221f; border-color:var(--ref-brand-primary); transform:translateY(-2px); } &:disabled { opacity:.42; cursor:not-allowed; } }
    .fs-thumb { width:100%; height:56px; border-radius:6px; overflow:hidden; display:flex; align-items:center; justify-content:center; border:1px solid #ffffff14; background:repeating-conic-gradient(#252320 0 25%,#141312 0 50%) 0 0/12px 12px; img { width:100%; height:100%; object-fit:cover; } svg { width:26px; height:26px; fill:none; stroke:#a49d92; stroke-width:1.5; stroke-linecap:round; stroke-linejoin:round; } }
    .mini-name { font-size:.71rem; font-weight:500; width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .mini-dims { font-size:.63rem; color:#7dd3fc; }
    .muted { color:#a49d92; } .xs { font-size:.64rem; } .tab { font-variant-numeric:tabular-nums; } .mono { font-family:'JetBrains Mono',monospace; } .ltr { direction:ltr; text-align:left; }
    .fs-empty { font-size:.69rem; color:#a49d92; padding:.25rem 0; }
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
    return this.floorLockedMap()[id] !== false;
  });

  readonly capWarning = computed<string | null>(() => {
    if (this.totalFurnitureCount() >= MAX_FURNITURE_PER_PROPERTY) return this.i18n.t('studio.furniture.propertyLimit');
    if (this.activeRoomId() && this.roomFurnitureCount() >= MAX_FURNITURE_PER_ROOM) return this.i18n.t('studio.furniture.roomLimit');
    return null;
  });

  readonly canAddToActiveRoom = computed<boolean>(() =>
    Boolean(this.activeRoomId()) &&
    this.roomFurnitureCount() < MAX_FURNITURE_PER_ROOM &&
    this.totalFurnitureCount() < MAX_FURNITURE_PER_PROPERTY
  );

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
      this.catalogError.set(extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر تحميل كتالوج الأثاث' : 'Failed to load catalog'));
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
    this.updateFurnitureTransform.emit({ instanceId: item.instanceId, transform: { ...item.transform, position: pos } });
  }

  onYawChange(item: StagedFurnitureItemDto, rawValue: number | string): void {
    const num = Number(rawValue);
    if (!Number.isFinite(num)) return;
    const rot: [number, number, number] = [...item.transform.rotationEulerDeg];
    rot[1] = normalizeYawDeg(num);
    this.updateFurnitureTransform.emit({ instanceId: item.instanceId, transform: { ...item.transform, rotationEulerDeg: rot } });
  }

  onSnapYaw90(item: StagedFurnitureItemDto): void {
    const current = normalizeYawDeg(item.transform.rotationEulerDeg[1] ?? 0);
    this.onYawChange(item, normalizeYawDeg(Math.floor(current / 90) * 90 + 90));
  }

  onScaleChange(item: StagedFurnitureItemDto, rawValue: number | string): void {
    const num = Number(rawValue);
    if (!Number.isFinite(num)) return;
    this.updateFurnitureTransform.emit({ instanceId: item.instanceId, transform: { ...item.transform, scale: clampFurnitureScale(num) } });
  }

  normalizeYaw(yaw: number): number {
    return normalizeYawDeg(yaw);
  }

  getCategoryPath(cat: string): string {
    return CATEGORY_SVG_PATHS[cat as FurnitureCategory] || CATEGORY_SVG_PATHS.Sofa;
  }
}
