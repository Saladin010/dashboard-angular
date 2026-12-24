import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RoomMetricDimensions } from '../../core/models/scan.model';
import { I18nService } from '../../core/services/i18n.service';

export interface MetricScaleApplyEvent {
  instanceId: string;
  widthMeters?: number;
  depthMeters?: number;
  heightMeters?: number;
  lockAspectRatio: boolean;
}

const MIN_METERS = 0.05;
const MAX_METERS = 500;

@Component({
  selector: 'app-room-metric-inspector',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="mi-panel" [attr.dir]="i18n.dir()">
      <div class="mi-head">
        <span class="mi-title">{{ i18n.isRtl() ? 'الأبعاد الحقيقية ومستوى الأرضية' : 'Real Metric Scale & Floor' }}</span>
        <span class="mi-badge" dir="ltr" data-testid="metric-readout-badge">
          @if (displayDimensions(); as dims) {
            {{ dims.width | number:'1.2-2' }} × {{ dims.depth | number:'1.2-2' }} × {{ dims.height | number:'1.2-2' }} m
          } @else {
            — × — × — m
          }
        </span>
      </div>

      <label class="mi-lock">
        <input type="checkbox" [ngModel]="lockAspectRatio()" (ngModelChange)="onLockAspectRatioToggle($event)" />
        <span>{{ i18n.isRtl() ? 'قفل نسبة الأبعاد (Lock Aspect Ratio)' : 'Lock Aspect Ratio' }}</span>
      </label>

      <div class="mi-grid">
        <div class="mi-field">
          <label for="metricWidthInput">{{ i18n.isRtl() ? 'العرض (م)' : 'Width (m)' }}</label>
          <input
            id="metricWidthInput"
            type="number"
            dir="ltr"
            step="0.05"
            min="0.05"
            max="500"
            class="mi-in"
            [class.invalid]="!!widthError()"
            [ngModel]="widthInput()"
            (ngModelChange)="onWidthInput($event)"
            (keydown.enter)="applyDimensions()" />
          @if (widthError(); as err) { <small class="mi-err">{{ err }}</small> }
        </div>

        <div class="mi-field">
          <label for="metricDepthInput">{{ i18n.isRtl() ? 'العمق (م)' : 'Depth (m)' }}</label>
          <input
            id="metricDepthInput"
            type="number"
            dir="ltr"
            step="0.05"
            min="0.05"
            max="500"
            class="mi-in"
            [class.invalid]="!!depthError()"
            [ngModel]="depthInput()"
            (ngModelChange)="onDepthInput($event)"
            (keydown.enter)="applyDimensions()" />
          @if (depthError(); as err) { <small class="mi-err">{{ err }}</small> }
        </div>

        <div class="mi-field">
          <label for="metricHeightInput">{{ i18n.isRtl() ? 'الارتفاع (م)' : 'Height (m)' }}</label>
          <input
            id="metricHeightInput"
            type="number"
            dir="ltr"
            step="0.05"
            min="0.05"
            max="500"
            [placeholder]="i18n.isRtl() ? 'اختياري' : 'Optional'"
            class="mi-in"
            [class.invalid]="!!heightError()"
            [ngModel]="heightInput()"
            (ngModelChange)="onHeightInput($event)"
            (keydown.enter)="applyDimensions()" />
          @if (heightError(); as err) { <small class="mi-err">{{ err }}</small> }
        </div>
      </div>

      <button type="button" class="mi-btn is-pri w-full" [disabled]="busy() || !canApply()" (click)="applyDimensions()">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 6H3v12h18V6ZM7 6v4m4-4v2m4-2v4m4-4v2" /></svg>
        <span>{{ i18n.isRtl() ? 'تطبيق الأبعاد المترية' : 'Apply Metric Scale' }}</span>
      </button>

      <div class="mi-acts">
        <button type="button" class="mi-btn flex-1" [disabled]="busy() || !instanceId()" (click)="alignSelectedFloor.emit(instanceId())">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18M12 4v11m-4-4 4 4 4-4" /></svg>
          <span>{{ i18n.isRtl() ? 'توحيد الغرفة Y=0' : 'Room Floor Y=0' }}</span>
        </button>
        <button type="button" class="mi-btn flex-1" [disabled]="busy() || totalRooms() === 0" (click)="alignAllFloors.emit()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 19h18M4 15l8-8 8 8" /></svg>
          <span>{{ i18n.isRtl() ? 'توحيد كل الغرف' : 'All Floors Y=0' }}</span>
        </button>
      </div>
    </div>
  `,
  styles: [`
    :host { display:block; }
    .mi-panel { display:flex; flex-direction:column; gap:.42rem; background:#141312; border:1px solid #ffffff14; border-radius:8px; padding:.55rem; }
    .mi-head { display:flex; justify-content:space-between; align-items:center; gap:.4rem; flex-wrap:wrap; }
    .mi-title { font-size:.73rem; font-weight:500; color:#eeeae3; }
    .mi-badge { font-family:'JetBrains Mono',monospace; font-size:.67rem; font-variant-numeric:tabular-nums; color:#7dd3fc; background:#38bdf817; border:1px solid #38bdf83d; padding:.1rem .45rem; border-radius:999px; unicode-bidi:isolate; }
    .mi-lock { display:inline-flex; align-items:center; gap:.38rem; font-size:.71rem; color:#a49d92; cursor:pointer; input { accent-color:var(--ref-brand-primary); cursor:pointer; } }
    .mi-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.35rem; }
    .mi-field { display:flex; flex-direction:column; gap:.16rem; label { font-size:.63rem; color:#a49d92; } }
    .mi-in { width:100%; height:30px; padding:0 .42rem; border-radius:6px; border:1px solid #ffffff1f; background:#1c1b19; color:#eeeae3; font:400 .73rem/1 'JetBrains Mono',monospace; font-variant-numeric:tabular-nums; text-align:left; outline:none; transition:.4s ease; &:focus { border-color:#f2a33a; } &.invalid { border-color:#ef4444; } }
    .mi-err { font-size:.6rem; color:#fca5a5; line-height:1.25; }
    .mi-acts { display:flex; gap:.35rem; flex-wrap:wrap; }
    .mi-btn { display:inline-flex; align-items:center; justify-content:center; gap:.32rem; height:30px; padding:0 .6rem; border-radius:999px; border:1px solid #ffffff1f; background:#eeeae30f; color:#eeeae3; font-size:.69rem; font-weight:500; white-space:nowrap; cursor:pointer; transition:.4s ease,transform .45s var(--ease-tactile); svg { width:13px; height:13px; fill:none; stroke:currentColor; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; flex-shrink:0; } &:hover:not(:disabled) { background:#eeeae324; border-color:#eeeae347; transform:translateY(-1px); } &:disabled { opacity:.45; cursor:not-allowed; } &.is-pri { background:var(--ref-brand-primary); border-color:var(--ref-brand-primary); color:var(--ref-brand-contrast); } }
    .flex-1 { flex:1; } .w-full { width:100%; }
  `]
})
export class RoomMetricInspectorComponent {
  readonly i18n = inject(I18nService);
  readonly instanceId = input.required<string>();
  readonly dimensions = input<RoomMetricDimensions | null>(null);
  readonly totalRooms = input<number>(0);
  readonly busy = input<boolean>(false);

  readonly applyMetricScale = output<MetricScaleApplyEvent>();
  readonly alignSelectedFloor = output<string>();
  readonly alignAllFloors = output<void>();

  readonly lockAspectRatio = signal<boolean>(true);
  readonly widthInput = signal<string>('');
  readonly depthInput = signal<string>('');
  readonly heightInput = signal<string>('');
  readonly lastEditedAxis = signal<'width' | 'depth' | 'height' | null>(null);

  readonly displayDimensions = computed<RoomMetricDimensions | null>(() => {
    const d = this.dimensions();
    if (!d) return null;
    if (
      Number.isFinite(d.width) && d.width > 0 &&
      Number.isFinite(d.depth) && d.depth > 0 &&
      Number.isFinite(d.height) && d.height > 0
    ) {
      return d;
    }
    return null;
  });

  readonly widthError = computed<string | null>(() =>
    this.validateMeterString(this.widthInput(), !this.lockAspectRatio() || this.lastEditedAxis() === 'width')
  );
  readonly depthError = computed<string | null>(() =>
    this.validateMeterString(this.depthInput(), !this.lockAspectRatio() || this.lastEditedAxis() === 'depth')
  );
  readonly heightError = computed<string | null>(() =>
    this.validateMeterString(this.heightInput(), false)
  );

  readonly canApply = computed<boolean>(() => {
    if (!this.instanceId()) return false;
    if (this.widthError() || this.depthError() || this.heightError()) return false;

    const w = this.parseOptionalMeter(this.widthInput());
    const d = this.parseOptionalMeter(this.depthInput());
    const h = this.parseOptionalMeter(this.heightInput());

    if (this.lockAspectRatio()) {
      const axis = this.lastEditedAxis();
      if (axis === 'width') return w !== null;
      if (axis === 'depth') return d !== null;
      if (axis === 'height') return h !== null;
      return w !== null || d !== null || h !== null;
    }

    return w !== null || d !== null || h !== null;
  });

  constructor() {
    effect(() => {
      this.instanceId();
      const dims = this.displayDimensions();
      if (dims) {
        this.widthInput.set(dims.width.toFixed(2));
        this.depthInput.set(dims.depth.toFixed(2));
        this.heightInput.set(dims.height.toFixed(2));
      } else {
        this.widthInput.set('');
        this.depthInput.set('');
        this.heightInput.set('');
      }
      this.lastEditedAxis.set(null);
    });
  }

  onLockAspectRatioToggle(enabled: boolean): void {
    this.lockAspectRatio.set(Boolean(enabled));
  }

  onWidthInput(raw: string | number | null): void {
    this.widthInput.set(raw === null || raw === undefined ? '' : String(raw));
    this.lastEditedAxis.set('width');
    if (this.lockAspectRatio()) this.syncLockedPreview('width');
  }

  onDepthInput(raw: string | number | null): void {
    this.depthInput.set(raw === null || raw === undefined ? '' : String(raw));
    this.lastEditedAxis.set('depth');
    if (this.lockAspectRatio()) this.syncLockedPreview('depth');
  }

  onHeightInput(raw: string | number | null): void {
    this.heightInput.set(raw === null || raw === undefined ? '' : String(raw));
    this.lastEditedAxis.set('height');
    if (this.lockAspectRatio()) this.syncLockedPreview('height');
  }

  applyDimensions(): void {
    const id = this.instanceId();
    if (!id || !this.canApply()) return;

    const lock = this.lockAspectRatio();
    const w = this.parseOptionalMeter(this.widthInput());
    const d = this.parseOptionalMeter(this.depthInput());
    const h = this.parseOptionalMeter(this.heightInput());

    if (lock) {
      const axis = this.lastEditedAxis() ?? (w !== null ? 'width' : d !== null ? 'depth' : 'height');
      const payload: MetricScaleApplyEvent = { instanceId: id, lockAspectRatio: true };
      if (axis === 'width' && w !== null) payload.widthMeters = w;
      else if (axis === 'depth' && d !== null) payload.depthMeters = d;
      else if (axis === 'height' && h !== null) payload.heightMeters = h;
      else return;
      this.applyMetricScale.emit(payload);
      return;
    }

    const payload: MetricScaleApplyEvent = { instanceId: id, lockAspectRatio: false };
    if (w !== null) payload.widthMeters = w;
    if (d !== null) payload.depthMeters = d;
    if (h !== null) payload.heightMeters = h;
    if (payload.widthMeters === undefined && payload.depthMeters === undefined && payload.heightMeters === undefined) return;
    this.applyMetricScale.emit(payload);
  }

  validateMeterString(raw: string, required = false): string | null {
    const trimmed = raw.trim();
    if (!trimmed) return required ? (this.i18n.isRtl() ? 'أدخل 0.05–500 م' : 'Enter 0.05–500 m') : null;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num <= 0) return this.i18n.isRtl() ? 'يجب أن يكون أكبر من 0' : 'Must be > 0 m';
    if (num < MIN_METERS || num > MAX_METERS) return this.i18n.isRtl() ? `النطاق: ${MIN_METERS}–${MAX_METERS} م` : `Range: ${MIN_METERS}–${MAX_METERS} m`;
    return null;
  }

  private parseOptionalMeter(raw: string): number | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < MIN_METERS || num > MAX_METERS) return null;
    return Number(num.toFixed(4));
  }

  private syncLockedPreview(editedAxis: 'width' | 'depth' | 'height'): void {
    const dims = this.displayDimensions();
    if (!dims) return;
    const raw = editedAxis === 'width' ? this.widthInput() : editedAxis === 'depth' ? this.depthInput() : this.heightInput();
    const target = this.parseOptionalMeter(raw);
    if (target === null) return;
    const base = editedAxis === 'width' ? dims.width : editedAxis === 'depth' ? dims.depth : dims.height;
    if (!(base > 0)) return;
    const k = target / base;
    if (editedAxis !== 'width') this.widthInput.set((dims.width * k).toFixed(2));
    if (editedAxis !== 'depth') this.depthInput.set((dims.depth * k).toFixed(2));
    if (editedAxis !== 'height') this.heightInput.set((dims.height * k).toFixed(2));
  }
}
