import { CommonModule } from '@angular/common';
import { Component, computed, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RoomMetricDimensions } from '../../core/models/scan.model';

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
    <div class="metric-inspector" dir="rtl">
      <div class="inspector-header">
        <span class="inspector-title">الأبعاد الحقيقية ومستوى الأرضية</span>
        <span class="dimensions-badge" dir="ltr" data-testid="metric-readout-badge">
          @if (displayDimensions(); as dims) {
            {{ dims.width | number:'1.2-2' }} × {{ dims.depth | number:'1.2-2' }} × {{ dims.height | number:'1.2-2' }} m
          } @else {
            — × — × — m
          }
        </span>
      </div>

      <label class="lock-toggle">
        <input
          type="checkbox"
          [ngModel]="lockAspectRatio()"
          (ngModelChange)="onLockAspectRatioToggle($event)" />
        <span>قفل نسبة الأبعاد (Lock Aspect Ratio)</span>
      </label>

      <div class="metric-inputs-grid">
        <div class="metric-field">
          <label for="metricWidthInput">العرض Width (م)</label>
          <input
            id="metricWidthInput"
            type="number"
            dir="ltr"
            step="0.05"
            min="0.05"
            max="500"
            class="input-control input-sm"
            [class.invalid]="!!widthError()"
            [ngModel]="widthInput()"
            (ngModelChange)="onWidthInput($event)"
            (keydown.enter)="applyDimensions()" />
          @if (widthError(); as err) {
            <small class="field-error">{{ err }}</small>
          }
        </div>

        <div class="metric-field">
          <label for="metricDepthInput">العمق Depth (م)</label>
          <input
            id="metricDepthInput"
            type="number"
            dir="ltr"
            step="0.05"
            min="0.05"
            max="500"
            class="input-control input-sm"
            [class.invalid]="!!depthError()"
            [ngModel]="depthInput()"
            (ngModelChange)="onDepthInput($event)"
            (keydown.enter)="applyDimensions()" />
          @if (depthError(); as err) {
            <small class="field-error">{{ err }}</small>
          }
        </div>

        <div class="metric-field">
          <label for="metricHeightInput">الارتفاع Height (م) <span class="opt-hint">(اختياري)</span></label>
          <input
            id="metricHeightInput"
            type="number"
            dir="ltr"
            step="0.05"
            min="0.05"
            max="500"
            placeholder="اختياري"
            class="input-control input-sm"
            [class.invalid]="!!heightError()"
            [ngModel]="heightInput()"
            (ngModelChange)="onHeightInput($event)"
            (keydown.enter)="applyDimensions()" />
          @if (heightError(); as err) {
            <small class="field-error">{{ err }}</small>
          }
        </div>
      </div>

      <button
        type="button"
        class="btn btn-primary btn-xs w-full"
        [disabled]="busy() || !canApply()"
        (click)="applyDimensions()">
        📏 تطبيق الأبعاد المترية
      </button>

      <div class="floor-actions">
        <button
          type="button"
          class="btn btn-outline btn-xs flex-1"
          [disabled]="busy() || !instanceId()"
          (click)="alignSelectedFloor.emit(instanceId())">
          📐 توحيد أرضية الغرفة (Y = 0)
        </button>
        <button
          type="button"
          class="btn btn-outline btn-xs flex-1"
          [disabled]="busy() || totalRooms() === 0"
          (click)="alignAllFloors.emit()">
          🏢 توحيد أرضية كل الغرف (Y = 0)
        </button>
      </div>
    </div>
  `,
  styles: [`
    .metric-inspector {
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
      background: #0f172a;
      border: 1px solid var(--border-color);
      border-radius: 0.4rem;
      padding: 0.5rem;
    }
    .inspector-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.4rem;
      flex-wrap: wrap;
    }
    .inspector-title {
      font-size: 0.74rem;
      font-weight: 700;
      color: #e2e8f0;
    }
    .dimensions-badge {
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.7rem;
      font-weight: 600;
      color: #38bdf8;
      background: rgba(14, 165, 233, 0.14);
      border: 1px solid rgba(14, 165, 233, 0.35);
      padding: 0.12rem 0.45rem;
      border-radius: 9999px;
    }
    .lock-toggle {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      font-size: 0.72rem;
      color: var(--text-main);
      cursor: pointer;
      input { accent-color: var(--primary); cursor: pointer; }
    }
    .metric-inputs-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.35rem;
    }
    .metric-field {
      display: flex;
      flex-direction: column;
      gap: 0.15rem;
      label {
        font-size: 0.64rem;
        color: var(--text-muted);
      }
      .opt-hint {
        color: #64748b;
      }
      .input-sm {
        padding: 0.28rem 0.4rem;
        font-size: 0.74rem;
      }
      .invalid {
        border-color: #f87171;
      }
    }
    .field-error {
      font-size: 0.62rem;
      color: #fca5a5;
      line-height: 1.25;
    }
    .floor-actions {
      display: flex;
      gap: 0.35rem;
      flex-wrap: wrap;
    }
    .flex-1 { flex: 1; }
    .w-full { width: 100%; }
  `]
})
export class RoomMetricInspectorComponent {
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
    if (this.lockAspectRatio()) {
      this.syncLockedPreview('width');
    }
  }

  onDepthInput(raw: string | number | null): void {
    this.depthInput.set(raw === null || raw === undefined ? '' : String(raw));
    this.lastEditedAxis.set('depth');
    if (this.lockAspectRatio()) {
      this.syncLockedPreview('depth');
    }
  }

  onHeightInput(raw: string | number | null): void {
    this.heightInput.set(raw === null || raw === undefined ? '' : String(raw));
    this.lastEditedAxis.set('height');
    if (this.lockAspectRatio()) {
      this.syncLockedPreview('height');
    }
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

    if (payload.widthMeters === undefined && payload.depthMeters === undefined && payload.heightMeters === undefined) {
      return;
    }
    this.applyMetricScale.emit(payload);
  }

  validateMeterString(raw: string, required = false): string | null {
    const trimmed = raw.trim();
    if (!trimmed) {
      return required ? 'يرجى إدخال قيمة بين 0.05 و 500 م' : null;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num <= 0) {
      return 'يجب أن يكون البعد أكبر من 0 م';
    }
    if (num < MIN_METERS || num > MAX_METERS) {
      return `النطاق المسموح به: ${MIN_METERS} إلى ${MAX_METERS} م`;
    }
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

    const raw =
      editedAxis === 'width'
        ? this.widthInput()
        : editedAxis === 'depth'
          ? this.depthInput()
          : this.heightInput();
    const target = this.parseOptionalMeter(raw);
    if (target === null) return;

    const base =
      editedAxis === 'width' ? dims.width : editedAxis === 'depth' ? dims.depth : dims.height;
    if (!(base > 0)) return;

    const k = target / base;
    if (editedAxis !== 'width') {
      this.widthInput.set((dims.width * k).toFixed(2));
    }
    if (editedAxis !== 'depth') {
      this.depthInput.set((dims.depth * k).toFixed(2));
    }
    if (editedAxis !== 'height') {
      this.heightInput.set((dims.height * k).toFixed(2));
    }
  }
}
