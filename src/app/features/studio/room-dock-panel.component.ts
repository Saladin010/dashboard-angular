import { CommonModule } from '@angular/common';
import { Component, computed, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

export type DockSide = 'north' | 'south' | 'east' | 'west';
export type DockAlignment = 'start' | 'center' | 'end';

export interface DockTargetOption {
  instanceId: string;
  displayLabel: string;
  yawDeg: number;
}

export interface RoomDockRequestEvent {
  instanceId: string;
  targetInstanceId: string;
  side: DockSide;
  alignment: DockAlignment;
  offsetCm: number;
}

export interface SnapYawRequestEvent {
  instanceId: string;
  yawDeg: number;
}

export function yawDeviationFrom90(yaw: number): number {
  if (!Number.isFinite(yaw)) return 0;
  const nearest = Math.round(yaw / 90) * 90;
  return Math.abs(yaw - nearest);
}

export function snapYawToNearest90(yaw: number): number {
  if (!Number.isFinite(yaw)) return 0;
  const snapped = Math.round(yaw / 90) * 90;
  const mod = ((snapped % 360) + 360) % 360;
  const normalized = mod > 180 ? mod - 360 : mod;
  return Object.is(normalized, -0) ? 0 : normalized;
}

const MIN_OFFSET_CM = -100;
const MAX_OFFSET_CM = 200;

@Component({
  selector: 'app-room-dock-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="dock-panel" dir="rtl">
      <div class="panel-header">
        <span class="panel-title">إرساء جدار بجدار (Wall-to-Wall Docking)</span>
      </div>

      @if (hasNonOrthogonalYaw()) {
        <div class="yaw-warning" role="status" data-testid="non-orthogonal-yaw-warning">
          <div class="warning-text">
            ⚠️ زاوية الدوران غير متعامدة ({{ activeYawDeg() | number:'1.1-1' }}°). قد تبقى فجوات صغيرة بين الجدران المائلة.
          </div>
          @if (isActiveYawNonOrthogonal()) {
            <button
              type="button"
              class="btn btn-warning btn-xs"
              [disabled]="busy()"
              (click)="onSnapYawTo90()">
              📐 محاذاة الزاوية لأقرب 90°
            </button>
          }
        </div>
      }

      @if (availableTargets().length === 0) {
        <div class="empty-state-small">أضف غرفة ثانية لاستخدام الإرساء جدار بجدار.</div>
      } @else {
        <div class="dock-grid">
          <div class="dock-field full-span">
            <label for="dockTargetSelect">الغرفة الهدف (Target Room)</label>
            <select
              id="dockTargetSelect"
              class="input-control input-sm"
              [ngModel]="targetInstanceId()"
              (ngModelChange)="targetInstanceId.set($event)">
              @for (target of availableTargets(); track target.instanceId) {
                <option [value]="target.instanceId">{{ target.displayLabel }}</option>
              }
            </select>
          </div>

          <div class="dock-field">
            <label for="dockSideSelect">الجهة (Side)</label>
            <select
              id="dockSideSelect"
              class="input-control input-sm"
              [ngModel]="side()"
              (ngModelChange)="side.set($event)">
              <option value="north">شمال (North -Z)</option>
              <option value="south">جنوب (South +Z)</option>
              <option value="east">شرق (East +X)</option>
              <option value="west">غرب (West -X)</option>
            </select>
          </div>

          <div class="dock-field">
            <label for="dockAlignmentSelect">المحاذاة (Alignment)</label>
            <select
              id="dockAlignmentSelect"
              class="input-control input-sm"
              [ngModel]="alignment()"
              (ngModelChange)="alignment.set($event)">
              <option value="start">بداية (Start)</option>
              <option value="center">منتصف (Center)</option>
              <option value="end">نهاية (End)</option>
            </select>
          </div>

          <div class="dock-field full-span">
            <label for="dockOffsetCmInput">الإزاحة / التداخل (cm، سالب = تداخل الجدار)</label>
            <input
              id="dockOffsetCmInput"
              type="number"
              dir="ltr"
              min="-100"
              max="200"
              step="1"
              class="input-control input-sm"
              [class.invalid]="!!offsetError()"
              [ngModel]="offsetCmInput()"
              (ngModelChange)="onOffsetChange($event)" />
            @if (offsetError(); as err) {
              <small class="field-error">{{ err }}</small>
            }
          </div>
        </div>

        <button
          type="button"
          class="btn btn-secondary btn-xs w-full"
          [disabled]="busy() || !canDock()"
          (click)="onDockClick()">
          🧲 إرساء الغرفة (Dock)
        </button>
      }
    </div>
  `,
  styles: [`
    .dock-panel {
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
      background: #0f172a;
      border: 1px solid var(--border-color);
      border-radius: 0.4rem;
      padding: 0.5rem;
    }
    .panel-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .panel-title {
      font-size: 0.74rem;
      font-weight: 700;
      color: #e2e8f0;
    }
    .yaw-warning {
      display: flex;
      flex-direction: column;
      gap: 0.3rem;
      background: rgba(245, 158, 11, 0.14);
      border: 1px solid rgba(245, 158, 11, 0.45);
      border-radius: 0.35rem;
      padding: 0.4rem;
      .warning-text {
        font-size: 0.68rem;
        color: #fcd34d;
        line-height: 1.35;
      }
    }
    .dock-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.35rem;
    }
    .dock-field {
      display: flex;
      flex-direction: column;
      gap: 0.15rem;
      &.full-span { grid-column: span 2; }
      label {
        font-size: 0.64rem;
        color: var(--text-muted);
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
    }
    .empty-state-small {
      font-size: 0.68rem;
      color: var(--text-muted);
      font-style: italic;
    }
    .w-full { width: 100%; }
  `]
})
export class RoomDockPanelComponent {
  readonly activeInstanceId = input.required<string>();
  readonly activeYawDeg = input<number>(0);
  readonly rooms = input<DockTargetOption[]>([]);
  readonly serverNonOrthogonalWarning = input<boolean>(false);
  readonly busy = input<boolean>(false);

  readonly dockRoom = output<RoomDockRequestEvent>();
  readonly snapYaw = output<SnapYawRequestEvent>();

  readonly targetInstanceId = signal<string>('');
  readonly side = signal<DockSide>('east');
  readonly alignment = signal<DockAlignment>('center');
  readonly offsetCmInput = signal<string>('0');

  readonly availableTargets = computed<DockTargetOption[]>(() => {
    const activeId = this.activeInstanceId();
    return (this.rooms() || []).filter((r) => r.instanceId && r.instanceId !== activeId);
  });

  readonly isActiveYawNonOrthogonal = computed<boolean>(
    () => yawDeviationFrom90(this.activeYawDeg()) > 0.5
  );

  readonly hasNonOrthogonalYaw = computed<boolean>(() => {
    if (this.isActiveYawNonOrthogonal()) return true;
    if (this.serverNonOrthogonalWarning()) return true;
    const selectedTarget = this.availableTargets().find(
      (t) => t.instanceId === this.targetInstanceId()
    );
    return selectedTarget ? yawDeviationFrom90(selectedTarget.yawDeg) > 0.5 : false;
  });

  readonly offsetError = computed<string | null>(() => {
    const raw = this.offsetCmInput().trim();
    if (!raw) return 'أدخل إزاحة بين -100 و +200 سم';
    const num = Number(raw);
    if (!Number.isFinite(num)) return 'قيمة رقمية غير صالحة';
    if (num < MIN_OFFSET_CM || num > MAX_OFFSET_CM) {
      return `النطاق المسموح: ${MIN_OFFSET_CM} إلى +${MAX_OFFSET_CM} سم`;
    }
    return null;
  });

  readonly canDock = computed<boolean>(() => {
    const activeId = this.activeInstanceId();
    const targetId = this.targetInstanceId();
    if (!activeId || !targetId || activeId === targetId) return false;
    if (!this.availableTargets().some((t) => t.instanceId === targetId)) return false;
    return this.offsetError() === null;
  });

  constructor() {
    effect(() => {
      const targets = this.availableTargets();
      const current = this.targetInstanceId();
      if (targets.length === 0) {
        if (current) this.targetInstanceId.set('');
      } else if (!current || !targets.some((t) => t.instanceId === current)) {
        this.targetInstanceId.set(targets[0].instanceId);
      }
    });
  }

  onOffsetChange(raw: string | number | null): void {
    this.offsetCmInput.set(raw === null || raw === undefined ? '' : String(raw));
  }

  onSnapYawTo90(): void {
    const id = this.activeInstanceId();
    if (!id) return;
    this.snapYaw.emit({
      instanceId: id,
      yawDeg: snapYawToNearest90(this.activeYawDeg())
    });
  }

  onDockClick(): void {
    if (!this.canDock()) return;
    const offsetCm = Number(this.offsetCmInput().trim());
    this.dockRoom.emit({
      instanceId: this.activeInstanceId(),
      targetInstanceId: this.targetInstanceId(),
      side: this.side(),
      alignment: this.alignment(),
      offsetCm
    });
  }
}
