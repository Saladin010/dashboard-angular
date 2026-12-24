import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18nService } from '../../core/services/i18n.service';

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
    <div class="dk-panel" [attr.dir]="i18n.dir()">
      <div class="dk-head">
        <span class="dk-title">{{ i18n.isRtl() ? 'إرساء جدار بجدار (Wall Docking)' : 'Wall-to-Wall Docking' }}</span>
      </div>

      @if (hasNonOrthogonalYaw()) {
        <div class="dk-warn" role="status" data-testid="non-orthogonal-yaw-warning">
          <div class="warn-row">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" /></svg>
            <span>{{ i18n.isRtl()
              ? 'زاوية الدوران غير متعامدة (' + (activeYawDeg() | number:'1.1-1') + '°). قد تظهر فجوات صغيرة.'
              : 'Non-orthogonal yaw (' + (activeYawDeg() | number:'1.1-1') + '°). Small wall gaps may occur.' }}</span>
          </div>
          @if (isActiveYawNonOrthogonal()) {
            <button type="button" class="dk-btn is-warn" [disabled]="busy()" (click)="onSnapYawTo90()">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8m0 0V3m0 5h-5" /></svg>
              <span>{{ i18n.isRtl() ? 'محاذاة لأقرب 90°' : 'Snap Yaw to 90°' }}</span>
            </button>
          }
        </div>
      }

      @if (availableTargets().length === 0) {
        <div class="dk-empty">{{ i18n.isRtl() ? 'أضف غرفة ثانية لاستخدام الإرساء جدار بجدار.' : 'Add a second room to enable wall-to-wall docking.' }}</div>
      } @else {
        <div class="dk-grid">
          <div class="dk-field full">
            <label for="dockTargetSelect">{{ i18n.isRtl() ? 'الغرفة الهدف' : 'Target Room' }}</label>
            <select id="dockTargetSelect" class="dk-in dk-sel" [ngModel]="targetInstanceId()" (ngModelChange)="targetInstanceId.set($event)">
              @for (target of availableTargets(); track target.instanceId) {
                <option [value]="target.instanceId" dir="auto">{{ target.displayLabel }}</option>
              }
            </select>
          </div>

          <div class="dk-field">
            <label for="dockSideSelect">{{ i18n.isRtl() ? 'الجهة' : 'Side' }}</label>
            <select id="dockSideSelect" class="dk-in dk-sel" [ngModel]="side()" (ngModelChange)="side.set($event)">
              <option value="north">{{ i18n.isRtl() ? 'شمال (-Z)' : 'North (-Z)' }}</option>
              <option value="south">{{ i18n.isRtl() ? 'جنوب (+Z)' : 'South (+Z)' }}</option>
              <option value="east">{{ i18n.isRtl() ? 'شرق (+X)' : 'East (+X)' }}</option>
              <option value="west">{{ i18n.isRtl() ? 'غرب (-X)' : 'West (-X)' }}</option>
            </select>
          </div>

          <div class="dk-field">
            <label for="dockAlignmentSelect">{{ i18n.isRtl() ? 'المحاذاة' : 'Alignment' }}</label>
            <select id="dockAlignmentSelect" class="dk-in dk-sel" [ngModel]="alignment()" (ngModelChange)="alignment.set($event)">
              <option value="start">{{ i18n.isRtl() ? 'بداية' : 'Start' }}</option>
              <option value="center">{{ i18n.isRtl() ? 'منتصف' : 'Center' }}</option>
              <option value="end">{{ i18n.isRtl() ? 'نهاية' : 'End' }}</option>
            </select>
          </div>

          <div class="dk-field full">
            <label for="dockOffsetCmInput">{{ i18n.isRtl() ? 'الإزاحة (cm، سالب = تداخل)' : 'Offset (cm, negative = overlap)' }}</label>
            <input
              id="dockOffsetCmInput"
              type="number"
              dir="ltr"
              min="-100"
              max="200"
              step="1"
              class="dk-in mono"
              [class.invalid]="!!offsetError()"
              [ngModel]="offsetCmInput()"
              (ngModelChange)="onOffsetChange($event)" />
            @if (offsetError(); as err) { <small class="dk-err">{{ err }}</small> }
          </div>
        </div>

        <button type="button" class="dk-btn w-full" [disabled]="busy() || !canDock()" (click)="onDockClick()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M15 7l5 5-5 5M9 7l-5 5 5 5" /></svg>
          <span>{{ i18n.isRtl() ? 'إرساء الغرفة (Dock)' : 'Dock Room' }}</span>
        </button>
      }
    </div>
  `,
  styles: [`
    :host { display:block; }
    .dk-panel { display:flex; flex-direction:column; gap:.42rem; background:#141312; border:1px solid #ffffff14; border-radius:8px; padding:.55rem; }
    .dk-head { display:flex; justify-content:space-between; align-items:center; }
    .dk-title { font-size:.73rem; font-weight:500; color:#eeeae3; }
    .dk-warn { display:flex; flex-direction:column; gap:.35rem; background:#f2a33a17; border:1px solid #f2a33a52; border-radius:7px; padding:.45rem; font-size:.69rem; color:#fcd34d; line-height:1.35; }
    .warn-row { display:flex; align-items:flex-start; gap:.35rem; svg { width:13px; height:13px; fill:none; stroke:currentColor; stroke-width:1.7; flex-shrink:0; margin-top:1px; } }
    .dk-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.38rem; }
    .dk-field { display:flex; flex-direction:column; gap:.16rem; &.full { grid-column:span 2; } label { font-size:.63rem; color:#a49d92; } }
    .dk-in { width:100%; height:31px; padding:0 .48rem; border-radius:6px; border:1px solid #ffffff1f; background:#1c1b19; color:#eeeae3; font:inherit; font-size:.74rem; outline:none; transition:.4s ease; &:focus { border-color:#f2a33a; } &.invalid { border-color:#ef4444; } option { background:#1c1b19; color:#eeeae3; } }
    .dk-in.mono { font-family:'JetBrains Mono',monospace; font-variant-numeric:tabular-nums; text-align:left; }
    .dk-sel { appearance:none; padding-inline-end:1.7rem; background:#1c1b19 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23a49d92' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right .5rem center / 11px; }
    :host-context([dir='rtl']) .dk-sel { background-position:left .5rem center; }
    .dk-err { font-size:.61rem; color:#fca5a5; }
    .dk-btn { display:inline-flex; align-items:center; justify-content:center; gap:.34rem; height:30px; padding:0 .65rem; border-radius:999px; border:1px solid #ffffff1f; background:#eeeae30f; color:#eeeae3; font-size:.7rem; font-weight:500; white-space:nowrap; cursor:pointer; transition:.4s ease,transform .45s var(--ease-tactile); svg { width:13px; height:13px; fill:none; stroke:currentColor; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; flex-shrink:0; } &:hover:not(:disabled) { background:#eeeae324; border-color:#eeeae347; transform:translateY(-1px); } &:disabled { opacity:.45; cursor:not-allowed; } &.is-warn { border-color:#f2a33a66; color:#fcd34d; background:#f2a33a1a; } }
    .dk-empty { font-size:.69rem; color:#a49d92; } .w-full { width:100%; }
  `]
})
export class RoomDockPanelComponent {
  readonly i18n = inject(I18nService);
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
    const selectedTarget = this.availableTargets().find((t) => t.instanceId === this.targetInstanceId());
    return selectedTarget ? yawDeviationFrom90(selectedTarget.yawDeg) > 0.5 : false;
  });

  readonly offsetError = computed<string | null>(() => {
    const raw = this.offsetCmInput().trim();
    if (!raw) return this.i18n.isRtl() ? 'أدخل إزاحة بين -100 و +200 سم' : 'Enter offset (-100 to +200 cm)';
    const num = Number(raw);
    if (!Number.isFinite(num)) return this.i18n.isRtl() ? 'قيمة رقمية غير صالحة' : 'Invalid number';
    if (num < MIN_OFFSET_CM || num > MAX_OFFSET_CM) {
      return this.i18n.isRtl() ? `النطاق: ${MIN_OFFSET_CM} إلى +${MAX_OFFSET_CM} سم` : `Range: ${MIN_OFFSET_CM} to +${MAX_OFFSET_CM} cm`;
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
    this.snapYaw.emit({ instanceId: id, yawDeg: snapYawToNearest90(this.activeYawDeg()) });
  }

  onDockClick(): void {
    if (!this.canDock()) return;
    this.dockRoom.emit({
      instanceId: this.activeInstanceId(),
      targetInstanceId: this.targetInstanceId(),
      side: this.side(),
      alignment: this.alignment(),
      offsetCm: Number(this.offsetCmInput().trim())
    });
  }
}
