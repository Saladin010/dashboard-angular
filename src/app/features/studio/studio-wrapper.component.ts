import { AuthService } from '../../core/services/auth.service';
import { BrandingThemeService } from '../../core/services/branding-theme.service';
import {
  Component,
  OnInit,
  OnDestroy,
  HostListener,
  inject,
  signal,
  computed,
  effect,
  ViewChild,
  ElementRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Observable, Subscription, firstValueFrom, of, switchMap } from 'rxjs';

import { ScansService } from '../../core/services/scans.service';
import { PropertiesService } from '../../core/services/properties.service';
import { API_CONFIG } from '../../core/config/api.config';
import { extractApiErrorMessage } from '../../core/utils/api-error.util';
import {
  ScanPreviewDto,
  SceneConfigurationDto,
  SceneItemDto,
  SceneItemHotspotsPayload,
  SceneHotspotDto,
  RoomTransformDto,
  RoomMetricDimensions,
  RoomSpawnPoseDto,
  AssemblyHotspotDto,
  CropBoxBoundsTuple,
  PropertyStudioSessionDto,
  PropertyStudioSessionRoomDto,
  PropertyAssemblyStudioDto,
  PropertyAssemblyDto,
  SavePropertyAssemblyRequest,
  StagedFurnitureItemDto
} from '../../core/models/scan.model';
import { PropertyDto, ShareLinkDto } from '../../core/models/property.model';
import { FurnitureAssetDto } from '../../core/models/furniture.model';
import { I18nService } from '../../core/services/i18n.service';
import {
  RoomMetricInspectorComponent,
  MetricScaleApplyEvent
} from './room-metric-inspector.component';
import {
  RoomDockPanelComponent,
  DockTargetOption,
  RoomDockRequestEvent,
  SnapYawRequestEvent
} from './room-dock-panel.component';
import {
  FurnitureStagingPanelComponent,
  MAX_FURNITURE_PER_PROPERTY,
  MAX_FURNITURE_PER_ROOM,
  clampFurnitureScale
} from './furniture-staging-panel.component';
import { RevealOnScrollDirective, TextLineRevealDirective } from '../../shared/motion';

export type StudioMode = 'assembly' | 'legacy' | 'picker';
export type GizmoMode = 'translate' | 'rotate' | 'scale' | 'none';

export interface AssembledRoomState {
  instanceId: string;
  sourceScanId: string;
  roomId: string;
  displayLabel: string;
  sortOrder: number;
  signedModelUrl?: string | null;
  gaussianCount?: number | null;
  transform: RoomTransformDto;
  cropBounds: CropBoxBoundsTuple | null;
  spawnPose: RoomSpawnPoseDto | null;
  hotspots: AssemblyHotspotDto[];
  visible: boolean;
  realWidthMeters?: number | null;
  realDepthMeters?: number | null;
  realHeightMeters?: number | null;
}

export interface StaleDoorwayPairItem {
  key: string;
  minId: string;
  maxId: string;
  labelA: string;
  labelB: string;
}

interface StudioHistorySnapshot {
  roomOrder: string[];
  rooms: AssembledRoomState[];
  activeInstanceId: string;
  defaultInstanceId: string;
  stagedFurniture: StagedFurnitureItemDto[];
  selectedFurnitureId: string | null;
  furnitureFloorLockedMap: Record<string, boolean>;
  furnitureVisible: boolean;
  staleDoorwayPairs: string[];
}

interface RoomStudioState {
  roomLabel: string;
  sortOrder: number;
  cropBounds: CropBoxBoundsTuple;
  floorTiltDegrees: number;
  cameraPosition?: number[];
  cameraTarget?: number[];
  links: SceneHotspotDto[];
}

const DEFAULT_OPEN_CROP: CropBoxBoundsTuple = [-15, 15, -5, 8, -15, 15];
const DEFAULT_LEGACY_CROP: CropBoxBoundsTuple = [-5, 5, -2, 4, -5, 5];

function sanitizeScaleAxes(axes: unknown): [number, number, number] | null {
  if (!Array.isArray(axes) || axes.length !== 3) return null;
  const nums = axes.map((v) => Number(v));
  if (nums.some((n) => !Number.isFinite(n) || n < 0.01 || n > 100)) return null;
  return [Number(nums[0].toFixed(4)), Number(nums[1].toFixed(4)), Number(nums[2].toFixed(4))];
}

function sanitizeMetricValue(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0.05 || v > 500) return null;
  return Number(v.toFixed(4));
}

function parseDimensionsPayload(raw: unknown): RoomMetricDimensions | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const d = raw as Record<string, unknown>;
  const w = Number(d['width']);
  const dp = Number(d['depth']);
  const h = Number(d['height']);
  if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(dp) || dp <= 0 || !Number.isFinite(h) || h <= 0) {
    return null;
  }
  return {
    width: Number(w.toFixed(4)),
    depth: Number(dp.toFixed(4)),
    height: Number(h.toFixed(4))
  };
}

function getDoorwayPairKey(idA: string, idB: string): string {
  return idA < idB ? `${idA}::${idB}` : `${idB}::${idA}`;
}

function extractDoorwayPairId(hotspotId: string): string | null {
  const match = /^doorway_(.+)_[ab]$/.exec(hotspotId);
  return match ? match[1] : null;
}

function cloneTransform(t?: Partial<RoomTransformDto> | null): RoomTransformDto {
  const pos = Array.isArray(t?.position) && t.position.length === 3 ? t.position : [0, 0, 0];
  const rot = Array.isArray(t?.rotationEulerDeg) && t.rotationEulerDeg.length === 3 ? t.rotationEulerDeg : [0, 0, 0];
  const scaleAxes = sanitizeScaleAxes(t?.scaleAxes);
  const scale =
    typeof t?.scale === 'number' && Number.isFinite(t.scale) && t.scale > 0
      ? t.scale
      : scaleAxes
        ? Number(((scaleAxes[0] + scaleAxes[1] + scaleAxes[2]) / 3).toFixed(4))
        : 1;
  const result: RoomTransformDto = {
    position: [Number(pos[0]) || 0, Number(pos[1]) || 0, Number(pos[2]) || 0],
    rotationEulerDeg: [Number(rot[0]) || 0, Number(rot[1]) || 0, Number(rot[2]) || 0],
    scale
  };
  if (scaleAxes) {
    result.scaleAxes = scaleAxes;
  } else if (t && 'scaleAxes' in t && t.scaleAxes === null) {
    result.scaleAxes = null;
  }
  return result;
}

function toCropTuple(bounds?: number[] | null): CropBoxBoundsTuple | null {
  if (!Array.isArray(bounds) || bounds.length !== 6) return null;
  return [
    Number(bounds[0]) || 0,
    Number(bounds[1]) || 0,
    Number(bounds[2]) || 0,
    Number(bounds[3]) || 0,
    Number(bounds[4]) || 0,
    Number(bounds[5]) || 0
  ];
}

function generateInstanceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `inst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

@Component({
  selector: 'app-studio-wrapper',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    RoomMetricInspectorComponent,
    RoomDockPanelComponent,
    FurnitureStagingPanelComponent,
    RevealOnScrollDirective,
    TextLineRevealDirective
  ],
  templateUrl: './studio-wrapper.component.html',
  styleUrls: ['./studio-wrapper.component.scss']
})
export class StudioWrapperComponent implements OnInit, OnDestroy {
  private readonly scansService = inject(ScansService);
  private readonly propertiesService = inject(PropertiesService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  readonly i18n = inject(I18nService);

  private readonly auth = inject(AuthService);
  private readonly brandingTheme = inject(BrandingThemeService);
  @ViewChild('viewerFrame') viewerFrame?: ElementRef<HTMLIFrameElement>;
  readonly previewOpen = signal(false);
  readonly previewUrl = computed(() => {
    const url = new URL(API_CONFIG.viewerBaseUrl);
    if (this.studioMode() === 'assembly') url.searchParams.set('previewPropertyId', this.propertyId());
    else url.searchParams.set('previewScanId', this.scanId());
    return this.sanitizer.bypassSecurityTrustResourceUrl(url.href);
  });

  @ViewChild('editorFrame') editorFrame?: ElementRef<HTMLIFrameElement>;

  readonly MAX_ROOMS_BUDGET = 8;
  readonly MAX_TRIANGLES_BUDGET = 2_000_000;
  readonly MAX_FURNITURE_PER_ROOM = MAX_FURNITURE_PER_ROOM;
  readonly MAX_FURNITURE_PER_PROPERTY = MAX_FURNITURE_PER_PROPERTY;
  readonly MAX_UNDO_STEPS = 25;

  // Full-Viewport Spatial UI State
  readonly inspectorOpen = signal<boolean>(typeof window !== 'undefined' ? window.innerWidth >= 1024 : true);
  readonly gridVisible = signal<boolean>(true);
  readonly showMouseHint = signal<boolean>(true);
  readonly undoCount = signal<number>(0);
  readonly redoCount = signal<number>(0);
  readonly canUndo = computed<boolean>(() => this.undoCount() > 0);
  readonly canRedo = computed<boolean>(() => this.redoCount() > 0);
  private undoStack: StudioHistorySnapshot[] = [];
  private redoStack: StudioHistorySnapshot[] = [];

  // Assembly Sidebar Tabs & Virtual Staging
  readonly activeStudioTab = signal<'rooms' | 'doors' | 'furniture'>('rooms');
  readonly furnitureTabOpened = signal<boolean>(false);
  readonly stagedFurniture = signal<StagedFurnitureItemDto[]>([]);
  readonly selectedFurnitureId = signal<string | null>(null);
  readonly furnitureFloorLockedMap = signal<Record<string, boolean>>({});
  readonly furnitureVisible = signal<boolean>(true);

  // Mode & Identifiers
  readonly studioMode = signal<StudioMode>('picker');
  readonly propertyId = signal<string>('');
  readonly scanId = signal<string>('');

  // Shared Status Signals
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly editorReady = signal<boolean>(false);
  readonly isDirty = signal<boolean>(false);
  readonly saving = signal<boolean>(false);
  readonly publishing = signal<boolean>(false);
  readonly saveSuccess = signal<boolean>(false);
  readonly publishSuccess = signal<string | null>(null);
  readonly conflictError = signal<string | null>(null);
  readonly spawnSavedToast = signal<boolean>(false);

  // Picker Mode (/studio with no params — single-request property picker, fixes CRIT-04)
  readonly availableProperties = signal<PropertyDto[]>([]);

  // Assembly Mode Signals
  readonly assemblyStudio = signal<PropertyAssemblyStudioDto | null>(null);
  readonly assemblyStatus = signal<string>('Draft');
  readonly sessions = signal<PropertyStudioSessionDto[]>([]);
  readonly sessionsNextCursor = signal<string | null>(null);
  readonly sessionsHasMore = signal<boolean>(false);
  readonly loadingOlderSessions = signal<boolean>(false);
  readonly expandedSessionIds = signal<Set<string>>(new Set());
  readonly assembledRoomsMap = signal<Map<string, AssembledRoomState>>(new Map());
  readonly roomOrder = signal<string[]>([]);
  readonly activeInstanceId = signal<string>('');
  readonly defaultInstanceId = signal<string>('');
  readonly gizmoMode = signal<GizmoMode>('translate');
  readonly topDownMode = signal<boolean>(false);
  readonly bridgeBusy = signal<boolean>(false);
  readonly dockNonOrthogonalWarning = signal<boolean>(false);
  readonly doorwayGapWarning = signal<string | null>(null);
  readonly staleDoorwayPairs = signal<Set<string>>(new Set());
  readonly pendingDoorwayPrompt = signal<{
    sourceId: string;
    targetId: string;
    existingPairId: string;
  } | null>(null);
  readonly shareCopyError = signal<string | null>(null);
  readonly linkCopiedToast = signal<string | null>(null);
  readonly manualCopyUrl = signal<string | null>(null);
  readonly conflictActionInFlight = signal<boolean>(false);
  readonly editorTotalTriangles = signal<number | null>(null);
  readonly assemblyLoadProgress = signal<{ loaded: number; total: number } | null>(null);

  // Legacy Single-Scan Mode Signals
  readonly scanPreview = signal<ScanPreviewDto | null>(null);
  readonly activeRoomId = signal<string>('');
  readonly expectedVersion = signal<number>(0);
  readonly eyeHeightMeters = signal<number>(1.6);
  readonly defaultSceneId = signal<string>('');
  private readonly roomStates = signal<Record<string, RoomStudioState>>({});

  // 6-DOF Crop Box Sliders (shared UI bindings for active room)
  readonly cropMinX = signal<number>(-5);
  readonly cropMaxX = signal<number>(5);
  readonly cropMinY = signal<number>(-2);
  readonly cropMaxY = signal<number>(4);
  readonly cropMinZ = signal<number>(-5);
  readonly cropMaxZ = signal<number>(5);

  // Legacy Floor tilt & Spawn Pose
  readonly floorTilt = signal<number>(0);
  readonly spawnPose = signal<number[] | null>(null);

  // Hotspot Placement
  readonly isPlacingHotspot = signal<boolean>(false);
  readonly hotspotTargetRoomId = signal<string>('');
  readonly hotspotTargetInstanceId = signal<string>('');
  readonly hotspotTitle = signal<string>('');

  private routeSub?: Subscription;
  private studioRequestSeq = 0;
  private bridgeRequestSeq = 0;
  private pendingConflictAction: 'save' | 'publish' | 'savePublishAndCopy' = 'save';
  private lastConflictVersion: number | null = null;
  private lastSentHotspotsSignature: string | null = null;
  private readonly hotspotSyncRevision = signal<number>(0);
  private readonly pendingBridgeRequests = new Map<
    string,
    { resolve: (data: any) => void; reject: (err: Error) => void; timer: ReturnType<typeof setTimeout> }
  >();
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private spawnTimer: ReturnType<typeof setTimeout> | null = null;
  private doorwayWarnTimer: ReturnType<typeof setTimeout> | null = null;
  private errorTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly syncHotspotsEffect = effect(() => {
    this.hotspotSyncRevision();
    if (this.studioMode() !== 'assembly' || !this.editorReady()) return;

    const rooms = this.assembledRooms();
    const hotspots: Array<{
      id: string;
      sourceInstanceId: string;
      targetInstanceId: string;
      label: string;
      position: [number, number, number];
    }> = [];
    const sigParts: string[] = [];

    for (const room of rooms) {
      for (const hs of room.hotspots || []) {
        if (hotspots.length >= 200) break;
        hotspots.push({
          id: hs.id,
          sourceInstanceId: room.instanceId,
          targetInstanceId: hs.targetInstanceId,
          label: hs.label,
          position: hs.position
        });
        sigParts.push(
          `${hs.id}|${room.instanceId}|${hs.targetInstanceId}|${hs.label}|${hs.position[0]},${hs.position[1]},${hs.position[2]}`
        );
      }
      if (hotspots.length >= 200) break;
    }

    const signature = sigParts.join(';');
    if (signature === this.lastSentHotspotsSignature) {
      return;
    }
    this.lastSentHotspotsSignature = signature;
    this.sendToEditor('studio:setAssemblyHotspots', { hotspots });
  });

  readonly editorSafeUrl = computed<SafeResourceUrl>(() => {
    const raw = API_CONFIG.studioBaseUrl || 'https://studio-editor-dmx.pages.dev';
    const url = new URL(raw);
    url.searchParams.set('embed', '1');
    return this.sanitizer.bypassSecurityTrustResourceUrl(url.href);
  });

  readonly completeSessions = computed<PropertyStudioSessionDto[]>(() =>
    this.sessions().filter(
      (s) =>
        s.completedGlbRoomsCount > 0 &&
        (s.rooms || []).some((r) => r.isSelectable && r.isGlb && !!r.signedModelUrl)
    )
  );

  readonly incompleteSessions = computed<PropertyStudioSessionDto[]>(() => {
    const completeIds = new Set(this.completeSessions().map((s) => s.scanJobId));
    return this.sessions().filter((s) => !completeIds.has(s.scanJobId));
  });

  readonly activeFurnitureItem = computed<StagedFurnitureItemDto | null>(() => {
    const id = this.selectedFurnitureId();
    if (!id) return null;
    return this.stagedFurniture().find((f) => f.instanceId === id) ?? null;
  });

  readonly activeSelectionKind = computed<'furniture' | 'room' | null>(() =>
    this.activeFurnitureItem() ? 'furniture' : this.activeAssemblyRoom() ? 'room' : null
  );

  readonly activeSelectionLabel = computed<string>(
    () => this.activeFurnitureItem()?.label || this.activeAssemblyRoom()?.displayLabel || ''
  );

  readonly activeSelectionVisible = computed<boolean>(() => {
    if (this.activeFurnitureItem()) return this.furnitureVisible();
    return this.activeAssemblyRoom()?.visible ?? true;
  });

  // MED-01: O(1) Map lookups for sessions & assembled rooms
  readonly sessionInfoMap = computed<Map<string, PropertyStudioSessionDto>>(() => {
    const map = new Map<string, PropertyStudioSessionDto>();
    for (const s of this.sessions()) {
      map.set(s.scanJobId, s);
    }
    return map;
  });

  readonly sessionRoomMetaMap = computed<Map<string, PropertyStudioSessionRoomDto>>(() => {
    const map = new Map<string, PropertyStudioSessionRoomDto>();
    for (const s of this.sessions()) {
      for (const r of s.rooms || []) {
        map.set(`${s.scanJobId}:${r.roomId}`, r);
      }
    }
    return map;
  });

  readonly assembledRooms = computed<AssembledRoomState[]>(() => {
    const map = this.assembledRoomsMap();
    const result: AssembledRoomState[] = [];
    for (const id of this.roomOrder()) {
      const item = map.get(id);
      if (item) result.push(item);
    }
    return result;
  });

  readonly activeAssemblyRoom = computed<AssembledRoomState | null>(() => {
    const id = this.activeInstanceId();
    if (!id) return null;
    return this.assembledRoomsMap().get(id) ?? null;
  });

  readonly otherAssemblyRooms = computed<AssembledRoomState[]>(() => {
    const activeId = this.activeInstanceId();
    return this.assembledRooms().filter((r) => r.instanceId !== activeId);
  });

  readonly activeAssemblyHotspots = computed<AssemblyHotspotDto[]>(() => {
    return this.activeAssemblyRoom()?.hotspots ?? [];
  });

  readonly activeRoomDimensions = computed<RoomMetricDimensions | null>(() => {
    const room = this.activeAssemblyRoom();
    if (!room) return null;
    if (
      typeof room.realWidthMeters === 'number' && room.realWidthMeters > 0 &&
      typeof room.realDepthMeters === 'number' && room.realDepthMeters > 0 &&
      typeof room.realHeightMeters === 'number' && room.realHeightMeters > 0
    ) {
      return {
        width: room.realWidthMeters,
        depth: room.realDepthMeters,
        height: room.realHeightMeters
      };
    }
    return null;
  });

  readonly dockTargetOptions = computed<DockTargetOption[]>(() =>
    this.otherAssemblyRooms().map((r) => ({
      instanceId: r.instanceId,
      displayLabel: r.displayLabel,
      yawDeg: r.transform.rotationEulerDeg[1] ?? 0
    }))
  );

  readonly staleDoorwayPairList = computed<StaleDoorwayPairItem[]>(() => {
    const map = this.assembledRoomsMap();
    const items: StaleDoorwayPairItem[] = [];
    for (const key of this.staleDoorwayPairs()) {
      const [minId, maxId] = key.split('::');
      const roomA = minId ? map.get(minId) : undefined;
      const roomB = maxId ? map.get(maxId) : undefined;
      if (!roomA || !roomB) continue;
      items.push({
        key,
        minId,
        maxId,
        labelA: roomA.displayLabel,
        labelB: roomB.displayLabel
      });
    }
    return items;
  });

  readonly estimatedTriangles = computed<number>(() => {
    const reported = this.editorTotalTriangles();
    if (reported !== null && reported > 0) {
      return reported;
    }
    const metaMap = this.sessionRoomMetaMap();
    let total = 0;
    for (const room of this.assembledRooms()) {
      const count =
        room.gaussianCount ??
        metaMap.get(`${room.sourceScanId}:${room.roomId}`)?.gaussianCount ??
        0;
      total += Math.max(0, count);
    }
    return total;
  });

  readonly isRoomBudgetExceeded = computed<boolean>(
    () => this.assembledRooms().length > this.MAX_ROOMS_BUDGET
  );

  readonly isTriangleBudgetExceeded = computed<boolean>(
    () => this.estimatedTriangles() > this.MAX_TRIANGLES_BUDGET
  );

  readonly isOverBudget = computed<boolean>(
    () => this.isRoomBudgetExceeded() || this.isTriangleBudgetExceeded()
  );

  readonly hasVisibleAssemblyRoom = computed<boolean>(
    () => this.assembledRooms().some((r) => r.visible)
  );

  readonly currentRoomHotspots = computed<SceneHotspotDto[]>(() => {
    const currentId = this.activeRoomId();
    return this.roomStates()[currentId]?.links || [];
  });

  readonly otherRooms = computed(() => {
    const currentId = this.activeRoomId();
    return (this.scanPreview()?.rooms || []).filter((r) => r.roomId !== currentId);
  });

  @HostListener('document:keydown', ['$event'])
  onDocumentKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.pendingDoorwayPrompt() || this.isPlacingHotspot() || this.previewOpen()) {
        this.onEscapeKey();
      }
      return;
    }

    if (this.studioMode() === 'picker') return;

    const target = event.target as HTMLElement | null;
    const tag = target?.tagName?.toLowerCase();
    const isEditable =
      tag === 'input' ||
      tag === 'textarea' ||
      tag === 'select' ||
      Boolean(target?.isContentEditable);
    if (isEditable) return;

    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const lower = event.key.toLowerCase();
      if (lower === 'z' && !event.shiftKey) {
        event.preventDefault();
        this.undo();
        return;
      }
      if (lower === 'y' || (lower === 'z' && event.shiftKey)) {
        event.preventDefault();
        this.redo();
        return;
      }
      return;
    }

    if (event.altKey) return;

    const key = event.key.toLowerCase();
    if (key === 'tab') {
      event.preventDefault();
      this.toggleInspector();
    } else if (key === 'v') {
      this.setGizmoMode('none');
    } else if (key === 'g') {
      this.setGizmoMode('translate');
    } else if (key === 'r') {
      this.setGizmoMode('rotate');
    } else if (key === 's') {
      this.setGizmoMode('scale');
    } else if (key === 't' && this.studioMode() === 'assembly') {
      void this.toggleTopDownMode();
    } else if (key === 'f') {
      this.focusActiveRoom();
    }
  }

  onEscapeKey(): void {
    if (this.pendingDoorwayPrompt()) {
      this.cancelDoorwayPrompt();
    } else if (this.isPlacingHotspot()) {
      this.cancelHotspotPlacement();
    } else if (this.previewOpen()) {
      this.previewOpen.set(false);
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.isDirty()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  canDeactivate(): boolean {
    if (!this.isDirty()) return true;
    return window.confirm('لديك تعديلات غير محفوظة في الاستوديو ثلاثي الأبعاد. هل تريد المغادرة دون حفظ؟');
  }

  ngOnInit(): void {
    window.addEventListener('message', this.handleWindowMessage);

    this.routeSub = this.route.paramMap.subscribe((params) => {
      const propId = params.get('propertyId') || this.route.snapshot.queryParamMap.get('propertyId') || '';
      const scanId = params.get('scanId') || this.route.snapshot.queryParamMap.get('scanId') || '';

      if (propId) {
        this.studioMode.set('assembly');
        this.propertyId.set(propId);
        this.scanId.set('');
        this.brandingTheme.load();
        this.loadAssemblyStudio();
      } else if (scanId) {
        this.studioMode.set('legacy');
        this.scanId.set(scanId);
        this.propertyId.set('');
        this.brandingTheme.load();
        this.loadScanPreview();
      } else {
        this.studioMode.set('picker');
        this.propertyId.set('');
        this.scanId.set('');
        this.loading.set(false);
        this.loadAvailableProperties();
      }
    });
  }

  ngOnDestroy(): void {
    window.removeEventListener('message', this.handleWindowMessage);
    this.routeSub?.unsubscribe();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    if (this.spawnTimer) clearTimeout(this.spawnTimer);
    if (this.doorwayWarnTimer) clearTimeout(this.doorwayWarnTimer);
    if (this.errorTimer) clearTimeout(this.errorTimer);
    for (const pending of this.pendingBridgeRequests.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('Studio component destroyed'));
    }
    this.pendingBridgeRequests.clear();
  }

  // CRIT-04 Fix: Single paginated request instead of O(P) fan-out
  private loadAvailableProperties(): void {
    this.propertiesService.getProperties({ pageSize: 20 }).subscribe({
      next: (res) => {
        this.availableProperties.set(res.items || []);
      },
      error: (err) => {
        this.error.set(extractApiErrorMessage(err, 'تعذر تحميل قائمة العقارات.'));
      }
    });
  }

  onSelectAvailableProperty(propertyId: string): void {
    if (!propertyId) return;
    this.router.navigate(['/studio/property', propertyId]);
  }

  onIframeLoaded(): void {
    this.lastSentHotspotsSignature = null;
    if (this.editorReady()) {
      this.hotspotSyncRevision.update((v) => v + 1);
    }
    this.sendToEditor('studio:ping');
    if (this.studioMode() === 'assembly' && this.assemblyStudio()) {
      this.syncAssemblyToEditor();
    } else if (this.studioMode() === 'legacy' && this.scanPreview() && this.activeRoomId()) {
      this.syncActiveRoomToEditor();
    }
  }

  // ==========================================
  // PROPERTY ASSEMBLY MODE
  // ==========================================

  loadAssemblyStudio(): void {
    const propId = this.propertyId();
    if (!propId) return;

    const reqSeq = ++this.studioRequestSeq;
    this.lastSentHotspotsSignature = null;
    this.lastConflictVersion = null;
    this.loading.set(true);
    this.error.set(null);
    this.conflictError.set(null);
    this.publishSuccess.set(null);
    this.sessionsNextCursor.set(null);
    this.sessionsHasMore.set(false);
    this.loadingOlderSessions.set(false);

    this.scansService.getPropertyAssemblyStudio(propId, { limit: 20 }).subscribe({
      next: (page) => {
        if (reqSeq !== this.studioRequestSeq || propId !== this.propertyId()) return;
        const dto = page.studio;
        this.loading.set(false);
        this.assemblyStudio.set(dto);
        this.sessions.set(dto.sessions || []);
        this.sessionsNextCursor.set(page.nextCursor);
        this.sessionsHasMore.set(page.hasMore);
        this.topDownMode.set(false);
        this.dockNonOrthogonalWarning.set(false);
        this.doorwayGapWarning.set(null);
        this.staleDoorwayPairs.set(new Set());
        this.pendingDoorwayPrompt.set(null);
        this.shareCopyError.set(null);
        this.linkCopiedToast.set(null);
        this.manualCopyUrl.set(null);

        const expanded = new Set<string>();
        const firstWithGlb = (dto.sessions || []).find((s) => s.completedGlbRoomsCount > 0) ?? dto.sessions?.[0];
        if (firstWithGlb) expanded.add(firstWithGlb.scanJobId);
        this.expandedSessionIds.set(expanded);

        const assembly = dto.assembly;
        this.assemblyStatus.set(assembly?.status || 'Draft');
        this.expectedVersion.set(assembly?.version ?? 0);
        this.eyeHeightMeters.set(assembly?.eyeHeightMeters ?? 1.6);

        const nextMap = new Map<string, AssembledRoomState>();
        const order: string[] = [];

        const sortedRooms = [...(assembly?.rooms || [])].sort((a, b) => a.sortOrder - b.sortOrder);
        for (const r of sortedRooms) {
          const state: AssembledRoomState = {
            instanceId: r.instanceId,
            sourceScanId: r.sourceScanId,
            roomId: r.roomId,
            displayLabel: r.displayLabel || r.roomId,
            sortOrder: r.sortOrder ?? order.length,
            signedModelUrl: r.signedModelUrl ?? null,
            gaussianCount: r.gaussianCount ?? null,
            transform: cloneTransform(r.transform),
            cropBounds: toCropTuple(r.cropBounds),
            spawnPose: r.spawnPose
              ? {
                  position: [...r.spawnPose.position] as [number, number, number],
                  target: [...r.spawnPose.target] as [number, number, number],
                  fov: r.spawnPose.fov || 60
                }
              : null,
            hotspots: (r.hotspots || []).map((h) => ({ ...h })),
            visible: r.visible !== false,
            realWidthMeters: sanitizeMetricValue(r.realWidthMeters),
            realDepthMeters: sanitizeMetricValue(r.realDepthMeters),
            realHeightMeters: sanitizeMetricValue(r.realHeightMeters)
          };
          nextMap.set(state.instanceId, state);
          order.push(state.instanceId);
        }

        this.assembledRoomsMap.set(nextMap);
        this.roomOrder.set(order);

        const loadedFurniture: StagedFurnitureItemDto[] = (assembly?.stagedFurniture || []).map((f) => ({
          instanceId: f.instanceId,
          furnitureAssetId: f.furnitureAssetId,
          roomInstanceId: f.roomInstanceId,
          transform: cloneTransform(f.transform),
          label: f.label ?? null,
          dimensionsMeters: f.dimensionsMeters ?? null,
          signedModelUrl: f.signedModelUrl ?? null
        }));
        const floorMap: Record<string, boolean> = {};
        for (const f of loadedFurniture) {
          floorMap[f.instanceId] = true;
        }
        this.stagedFurniture.set(loadedFurniture);
        this.furnitureFloorLockedMap.set(floorMap);
        this.selectedFurnitureId.set(null);
        this.furnitureVisible.set(true);

        const defaultId =
          assembly?.defaultInstanceId && nextMap.has(assembly.defaultInstanceId)
            ? assembly.defaultInstanceId
            : order[0] || '';
        this.defaultInstanceId.set(defaultId);
        this.activeInstanceId.set(defaultId);
        this.editorTotalTriangles.set(null);
        this.assemblyLoadProgress.set(null);
        this.clearHistory();
        this.isDirty.set(false);

        const active = defaultId ? nextMap.get(defaultId) ?? null : null;
        this.applyAssemblyCropSliders(active);
        this.refreshHotspotTargetDefault();

        if (this.editorReady()) {
          this.syncAssemblyToEditor();
        }
      },
      error: (err) => {
        if (reqSeq !== this.studioRequestSeq || propId !== this.propertyId()) return;
        this.loading.set(false);
        this.error.set(extractApiErrorMessage(err, 'فشل تحميل استوديو تجميع العقار ثلاثي الأبعاد.'));
      }
    });
  }

  loadOlderAssemblySessions(): void {
    const propId = this.propertyId();
    const cursor = this.sessionsNextCursor();
    if (!propId || !cursor || !this.sessionsHasMore() || this.loadingOlderSessions()) return;

    const reqSeq = this.studioRequestSeq;
    this.loadingOlderSessions.set(true);

    this.scansService.getPropertyAssemblyStudio(propId, { cursor, limit: 20 }).subscribe({
      next: (page) => {
        if (reqSeq !== this.studioRequestSeq || propId !== this.propertyId()) return;
        this.loadingOlderSessions.set(false);

        const existingIds = new Set(this.sessions().map((s) => s.scanJobId));
        const appended = (page.studio?.sessions || []).filter((s) => !existingIds.has(s.scanJobId));
        const mergedSessions = [...this.sessions(), ...appended];

        this.sessions.set(mergedSessions);
        this.sessionsNextCursor.set(page.nextCursor);
        this.sessionsHasMore.set(page.hasMore);
        this.assemblyStudio.update((cur) =>
          cur ? { ...cur, sessions: mergedSessions } : page.studio
        );
      },
      error: (err) => {
        if (reqSeq !== this.studioRequestSeq || propId !== this.propertyId()) return;
        this.loadingOlderSessions.set(false);
        this.error.set(extractApiErrorMessage(err, 'تعذر تحميل جلسات المسح الأقدم.'));
        this.autoClearError();
      }
    });
  }

  toggleSessionAccordion(scanJobId: string): void {
    const next = new Set(this.expandedSessionIds());
    if (next.has(scanJobId)) {
      next.delete(scanJobId);
    } else {
      next.add(scanJobId);
    }
    this.expandedSessionIds.set(next);
  }

  isSessionExpanded(scanJobId: string): boolean {
    return this.expandedSessionIds().has(scanJobId);
  }

  addRoomFromSession(session: PropertyStudioSessionDto, room: PropertyStudioSessionRoomDto): void {
    if (!room.isSelectable || !room.isGlb || !room.signedModelUrl) {
      return;
    }

    this.pushUndoSnapshot();
    const instanceId = generateInstanceId();
    const existingRooms = this.assembledRooms();
    const duplicateCount = existingRooms.filter(
      (r) => r.roomId === room.roomId || r.displayLabel.startsWith(room.roomLabel)
    ).length;
    const displayLabel =
      duplicateCount > 0 ? `${room.roomLabel} (${duplicateCount + 1})` : room.roomLabel;

    const newRoom: AssembledRoomState = {
      instanceId,
      sourceScanId: session.scanJobId,
      roomId: room.roomId,
      displayLabel,
      sortOrder: existingRooms.length,
      signedModelUrl: room.signedModelUrl,
      gaussianCount: room.gaussianCount ?? null,
      transform: {
        position: [0, 0, 0],
        rotationEulerDeg: [0, 0, 0],
        scale: 1
      },
      cropBounds: null,
      spawnPose: null,
      hotspots: [],
      visible: true,
      realWidthMeters: null,
      realDepthMeters: null,
      realHeightMeters: null
    };

    const nextMap = new Map(this.assembledRoomsMap());
    nextMap.set(instanceId, newRoom);
    this.assembledRoomsMap.set(nextMap);
    this.roomOrder.set([...this.roomOrder(), instanceId]);
    this.activeInstanceId.set(instanceId);

    if (!this.defaultInstanceId()) {
      this.defaultInstanceId.set(instanceId);
    }

    this.applyAssemblyCropSliders(newRoom);
    this.refreshHotspotTargetDefault();
    this.isDirty.set(true);

    this.sendToEditor('studio:addRoomInstance', {
      instanceId: newRoom.instanceId,
      signedModelUrl: newRoom.signedModelUrl,
      displayLabel: newRoom.displayLabel,
      transform: newRoom.transform,
      cropBounds: null,
      visible: true,
      select: true,
      focus: true
    });
  }

  selectAssemblyRoom(instanceId: string, focus = false): void {
    const room = this.assembledRoomsMap().get(instanceId);
    if (!room) return;

    this.selectedFurnitureId.set(null);
    this.activeInstanceId.set(instanceId);
    this.applyAssemblyCropSliders(room);
    this.refreshHotspotTargetDefault();

    this.sendToEditor('studio:selectRoomInstance', { instanceId, focus });
  }

  setDefaultInstance(instanceId: string): void {
    if (!this.assembledRoomsMap().has(instanceId)) return;
    this.defaultInstanceId.set(instanceId);
    this.isDirty.set(true);
  }

  updateRoomDisplayLabel(instanceId: string, label: string): void {
    const existing = this.assembledRoomsMap().get(instanceId);
    if (!existing) return;
    const nextMap = new Map(this.assembledRoomsMap());
    nextMap.set(instanceId, { ...existing, displayLabel: label });
    this.assembledRoomsMap.set(nextMap);
    this.isDirty.set(true);
  }

  toggleRoomVisibility(instanceId: string): void {
    const existing = this.assembledRoomsMap().get(instanceId);
    if (!existing) return;
    this.pushUndoSnapshot();
    const visible = !existing.visible;
    const nextMap = new Map(this.assembledRoomsMap());
    nextMap.set(instanceId, { ...existing, visible });
    this.assembledRoomsMap.set(nextMap);
    this.isDirty.set(true);
    this.sendToEditor('studio:setRoomVisibility', { instanceId, visible });
  }

  removeAssemblyRoom(instanceId: string): void {
    const currentMap = this.assembledRoomsMap();
    if (!currentMap.has(instanceId)) return;

    const roomFurniture = this.stagedFurniture().filter((f) => f.roomInstanceId === instanceId);
    if (roomFurniture.length > 0) {
      const confirmed = window.confirm(
        `تحتوي هذه الغرفة على ${roomFurniture.length} قطعة أثاث مُنسّقة. سيتم حذفها أيضاً مع الغرفة. هل تريد المتابعة؟`
      );
      if (!confirmed) {
        return;
      }
      this.pushUndoSnapshot();
      const removedIds = new Set(roomFurniture.map((f) => f.instanceId));
      this.stagedFurniture.update((items) => items.filter((f) => f.roomInstanceId !== instanceId));
      const nextFloorMap = { ...this.furnitureFloorLockedMap() };
      for (const f of roomFurniture) {
        delete nextFloorMap[f.instanceId];
        this.sendToEditor('studio:removeFurniture', { instanceId: f.instanceId });
      }
      this.furnitureFloorLockedMap.set(nextFloorMap);
      if (this.selectedFurnitureId() && removedIds.has(this.selectedFurnitureId()!)) {
        this.selectedFurnitureId.set(null);
      }
    } else {
      this.pushUndoSnapshot();
    }

    const nextMap = new Map<string, AssembledRoomState>();
    for (const [id, room] of currentMap.entries()) {
      if (id === instanceId) continue;
      // Clean up hotspots targeting the removed room instance
      const cleanedHotspots = room.hotspots.filter((h) => h.targetInstanceId !== instanceId);
      nextMap.set(id, { ...room, hotspots: cleanedHotspots });
    }

    const nextOrder = this.roomOrder().filter((id) => id !== instanceId);
    nextOrder.forEach((id, idx) => {
      const r = nextMap.get(id);
      if (r) nextMap.set(id, { ...r, sortOrder: idx });
    });

    this.assembledRoomsMap.set(nextMap);
    this.roomOrder.set(nextOrder);

    if (this.defaultInstanceId() === instanceId) {
      this.defaultInstanceId.set(nextOrder[0] || '');
    }
    if (this.activeInstanceId() === instanceId) {
      const fallbackId = nextOrder[0] || '';
      this.activeInstanceId.set(fallbackId);
      this.applyAssemblyCropSliders(fallbackId ? nextMap.get(fallbackId) ?? null : null);
    }

    if (this.hotspotTargetInstanceId() === instanceId) {
      this.hotspotTargetInstanceId.set('');
      this.refreshHotspotTargetDefault();
    }

    const nextStale = new Set<string>();
    for (const key of this.staleDoorwayPairs()) {
      const [minId, maxId] = key.split('::');
      if (minId !== instanceId && maxId !== instanceId) {
        nextStale.add(key);
      }
    }
    this.staleDoorwayPairs.set(nextStale);
    if (
      this.pendingDoorwayPrompt()?.sourceId === instanceId ||
      this.pendingDoorwayPrompt()?.targetId === instanceId
    ) {
      this.pendingDoorwayPrompt.set(null);
    }

    this.editorTotalTriangles.set(null);
    this.isDirty.set(true);
    this.sendToEditor('studio:removeRoomInstance', { instanceId });
  }

  setGizmoMode(mode: GizmoMode): void {
    this.gizmoMode.set(mode);
    this.sendToEditor('studio:setGizmoMode', { mode });
  }

  toggleInspector(): void {
    this.inspectorOpen.update((v) => !v);
  }

  focusActiveRoom(): void {
    this.sendToEditor('studio:focusActiveRoom', {});
  }

  focusAllRooms(): void {
    this.sendToEditor('studio:focusAllRooms', {});
  }

  toggleGridVisible(): void {
    const next = !this.gridVisible();
    this.gridVisible.set(next);
    this.sendToEditor('studio:setGridVisible', { visible: next });
  }

  quickRotateActiveYaw(deltaDeg: number): void {
    if (!Number.isFinite(deltaDeg) || deltaDeg === 0) return;
    const furn = this.activeFurnitureItem();
    if (furn) {
      const currentYaw = furn.transform.rotationEulerDeg[1] ?? 0;
      const wrapped = ((((currentYaw + deltaDeg) % 360) + 540) % 360) - 180;
      const rot: [number, number, number] = [
        furn.transform.rotationEulerDeg[0],
        Number(wrapped.toFixed(2)),
        furn.transform.rotationEulerDeg[2]
      ];
      this.onUpdateFurnitureTransform({
        instanceId: furn.instanceId,
        transform: { ...furn.transform, rotationEulerDeg: rot }
      });
      return;
    }

    const room = this.activeAssemblyRoom();
    if (!room) return;
    this.pushUndoSnapshot();
    const currentYaw = room.transform.rotationEulerDeg[1] ?? 0;
    const wrapped = ((((currentYaw + deltaDeg) % 360) + 540) % 360) - 180;
    this.dockNonOrthogonalWarning.set(false);
    this.updateActiveRoomTransform((prev) => ({
      ...prev,
      rotationEulerDeg: [prev.rotationEulerDeg[0], Number(wrapped.toFixed(2)), prev.rotationEulerDeg[2]]
    }));
  }

  snapActiveSelectionToFloor(): void {
    const furn = this.activeFurnitureItem();
    if (furn) {
      this.onSnapFurnitureToFloor(furn.instanceId);
      return;
    }
    const room = this.activeAssemblyRoom();
    if (room) {
      void this.onAlignSelectedFloor(room.instanceId);
    }
  }

  toggleActiveSelectionVisibility(): void {
    if (this.activeFurnitureItem()) {
      this.onToggleFurnitureVisible(!this.furnitureVisible());
      return;
    }
    const room = this.activeAssemblyRoom();
    if (room) {
      this.toggleRoomVisibility(room.instanceId);
    }
  }

  deleteActiveSelection(): void {
    const furn = this.activeFurnitureItem();
    if (furn) {
      this.onRemoveFurniture(furn.instanceId);
      return;
    }
    const room = this.activeAssemblyRoom();
    if (room) {
      this.removeAssemblyRoom(room.instanceId);
    }
  }

  private captureSnapshot(): StudioHistorySnapshot {
    const floorMapCopy: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(this.furnitureFloorLockedMap())) {
      floorMapCopy[k] = v;
    }
    return {
      roomOrder: [...this.roomOrder()],
      rooms: this.assembledRooms().map((r) => ({
        ...r,
        transform: cloneTransform(r.transform),
        cropBounds: r.cropBounds ? ([...r.cropBounds] as CropBoxBoundsTuple) : null,
        spawnPose: r.spawnPose
          ? {
              position: [...r.spawnPose.position] as [number, number, number],
              target: [...r.spawnPose.target] as [number, number, number],
              fov: r.spawnPose.fov
            }
          : null,
        hotspots: (r.hotspots || []).map((h) => ({
          ...h,
          position: [...h.position] as [number, number, number]
        }))
      })),
      activeInstanceId: this.activeInstanceId(),
      defaultInstanceId: this.defaultInstanceId(),
      stagedFurniture: this.stagedFurniture().map((f) => ({
        ...f,
        transform: cloneTransform(f.transform),
        dimensionsMeters: f.dimensionsMeters ? { ...f.dimensionsMeters } : null
      })),
      selectedFurnitureId: this.selectedFurnitureId(),
      furnitureFloorLockedMap: floorMapCopy,
      furnitureVisible: this.furnitureVisible(),
      staleDoorwayPairs: Array.from(this.staleDoorwayPairs())
    };
  }

  private pushUndoSnapshot(): void {
    if (this.studioMode() !== 'assembly') return;
    this.undoStack.push(this.captureSnapshot());
    if (this.undoStack.length > this.MAX_UNDO_STEPS) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    this.undoCount.set(this.undoStack.length);
    this.redoCount.set(0);
  }

  private clearHistory(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.undoCount.set(0);
    this.redoCount.set(0);
  }

  private restoreSnapshot(target: StudioHistorySnapshot, previous: StudioHistorySnapshot): void {
    const prevRoomsById = new Map(previous.rooms.map((r) => [r.instanceId, r]));
    const nextRoomsMap = new Map<string, AssembledRoomState>();
    for (const r of target.rooms) {
      nextRoomsMap.set(r.instanceId, {
        ...r,
        transform: cloneTransform(r.transform),
        cropBounds: r.cropBounds ? ([...r.cropBounds] as CropBoxBoundsTuple) : null,
        hotspots: (r.hotspots || []).map((h) => ({
          ...h,
          position: [...h.position] as [number, number, number]
        }))
      });
    }

    this.assembledRoomsMap.set(nextRoomsMap);
    this.roomOrder.set([...target.roomOrder]);
    this.activeInstanceId.set(target.activeInstanceId);
    this.defaultInstanceId.set(target.defaultInstanceId);
    this.stagedFurniture.set(target.stagedFurniture.map((f) => ({ ...f, transform: cloneTransform(f.transform) })));
    this.selectedFurnitureId.set(target.selectedFurnitureId);
    this.furnitureFloorLockedMap.set({ ...target.furnitureFloorLockedMap });
    this.furnitureVisible.set(target.furnitureVisible);
    this.staleDoorwayPairs.set(new Set(target.staleDoorwayPairs));
    this.applyAssemblyCropSliders(target.activeInstanceId ? (nextRoomsMap.get(target.activeInstanceId) ?? null) : null);
    this.refreshHotspotTargetDefault();
    this.isDirty.set(true);

    // Sync room diffs cleanly back to studio-editor without reloading unchanged meshes
    for (const prevRoom of previous.rooms) {
      if (!nextRoomsMap.has(prevRoom.instanceId)) {
        this.sendToEditor('studio:removeRoomInstance', { instanceId: prevRoom.instanceId });
      }
    }
    for (const room of nextRoomsMap.values()) {
      const prevRoom = prevRoomsById.get(room.instanceId);
      if (!prevRoom) {
        if (room.signedModelUrl) {
          this.sendToEditor('studio:addRoomInstance', {
            instanceId: room.instanceId,
            signedModelUrl: room.signedModelUrl,
            displayLabel: room.displayLabel,
            transform: room.transform,
            cropBounds: room.cropBounds,
            visible: room.visible,
            select: room.instanceId === target.activeInstanceId,
            focus: false
          });
        }
      } else {
        if (this.transformsDiffer(prevRoom.transform, room.transform)) {
          this.sendToEditor('studio:setRoomTransform', {
            instanceId: room.instanceId,
            transform: room.transform
          });
        }
        if (prevRoom.visible !== room.visible) {
          this.sendToEditor('studio:setRoomVisibility', {
            instanceId: room.instanceId,
            visible: room.visible
          });
        }
        const prevCrop = JSON.stringify(prevRoom.cropBounds ?? null);
        const nextCrop = JSON.stringify(room.cropBounds ?? null);
        if (prevCrop !== nextCrop) {
          this.sendToEditor('studio:setRoomCropBox', {
            instanceId: room.instanceId,
            bounds: room.cropBounds,
            commit: true
          });
        }
      }
    }

    // Sync furniture diffs cleanly back to studio-editor
    const prevFurnById = new Map(previous.stagedFurniture.map((f) => [f.instanceId, f]));
    const nextFurnById = new Map(target.stagedFurniture.map((f) => [f.instanceId, f]));
    for (const prevF of previous.stagedFurniture) {
      if (!nextFurnById.has(prevF.instanceId)) {
        this.sendToEditor('studio:removeFurniture', { instanceId: prevF.instanceId });
      }
    }
    for (const furn of nextFurnById.values()) {
      const prevF = prevFurnById.get(furn.instanceId);
      if (!prevF) {
        if (furn.signedModelUrl) {
          this.sendToEditor('studio:addFurniture', {
            instanceId: furn.instanceId,
            furnitureAssetId: furn.furnitureAssetId,
            roomInstanceId: furn.roomInstanceId,
            signedModelUrl: furn.signedModelUrl,
            transform: cloneTransform(furn.transform),
            label: furn.label ?? null
          });
        }
      } else if (this.transformsDiffer(prevF.transform, furn.transform)) {
        const floorLocked = target.furnitureFloorLockedMap[furn.instanceId] !== false;
        this.sendToEditor('studio:updateFurnitureTransform', {
          instanceId: furn.instanceId,
          transform: cloneTransform(furn.transform),
          floorLocked
        });
      }
    }
    if (previous.furnitureVisible !== target.furnitureVisible) {
      this.sendToEditor('studio:setFurnitureVisible', { visible: target.furnitureVisible });
    }
    this.sendToEditor('studio:selectRoomInstance', { instanceId: target.activeInstanceId || null, focus: false });
    this.hotspotSyncRevision.update((v) => v + 1);
  }

  undo(): void {
    if (this.studioMode() !== 'assembly' || this.undoStack.length === 0) return;
    const current = this.captureSnapshot();
    const target = this.undoStack.pop()!;
    this.redoStack.push(current);
    this.undoCount.set(this.undoStack.length);
    this.redoCount.set(this.redoStack.length);
    this.restoreSnapshot(target, current);
  }

  redo(): void {
    if (this.studioMode() !== 'assembly' || this.redoStack.length === 0) return;
    const current = this.captureSnapshot();
    const target = this.redoStack.pop()!;
    this.undoStack.push(current);
    this.undoCount.set(this.undoStack.length);
    this.redoCount.set(this.redoStack.length);
    this.restoreSnapshot(target, current);
  }

  onTransformPositionChange(axis: 0 | 1 | 2, rawValue: number | string): void {
    const val = Number(rawValue);
    if (!Number.isFinite(val)) return;
    this.pushUndoSnapshot();
    this.updateActiveRoomTransform((prev) => {
      const pos: [number, number, number] = [...prev.position];
      pos[axis] = Number(val.toFixed(3));
      return { ...prev, position: pos };
    });
  }

  onTransformRotationChange(axis: 0 | 1 | 2, rawValue: number | string): void {
    const val = Number(rawValue);
    if (!Number.isFinite(val)) return;
    this.pushUndoSnapshot();
    this.updateActiveRoomTransform((prev) => {
      const rot: [number, number, number] = [...prev.rotationEulerDeg];
      rot[axis] = Number(val.toFixed(2));
      return { ...prev, rotationEulerDeg: rot };
    });
  }

  onTransformScaleChange(rawValue: number | string): void {
    const val = Number(rawValue);
    if (!Number.isFinite(val)) return;
    const clamped = Math.max(0.05, Math.min(20, Number(val.toFixed(3))));
    this.pushUndoSnapshot();
    this.updateActiveRoomTransform((prev) => {
      if (prev.scaleAxes && prev.scale > 0) {
        const ratio = clamped / prev.scale;
        const scaledAxes = sanitizeScaleAxes(prev.scaleAxes.map((ax) => ax * ratio));
        return { ...prev, scale: clamped, scaleAxes: scaledAxes ?? [clamped, clamped, clamped] };
      }
      return { ...prev, scale: clamped, scaleAxes: null };
    });
  }

  updateActiveRoomTransform(
    updater: (prev: RoomTransformDto) => RoomTransformDto,
    sendToIframe = true
  ): void {
    const id = this.activeInstanceId();
    if (!id) return;
    const existing = this.assembledRoomsMap().get(id);
    if (!existing) return;

    const nextTransform = cloneTransform(updater(existing.transform));
    const nextMap = new Map(this.assembledRoomsMap());
    nextMap.set(id, { ...existing, transform: nextTransform });
    this.assembledRoomsMap.set(nextMap);
    this.isDirty.set(true);
    this.markRoomDoorwaysStale(id);

    if (sendToIframe) {
      this.sendToEditor('studio:setRoomTransform', {
        instanceId: id,
        transform: nextTransform
      });
    }
  }

  async toggleTopDownMode(desired?: boolean): Promise<void> {
    const next = desired !== undefined ? desired : !this.topDownMode();
    this.topDownMode.set(next);
    try {
      const res = await this.sendToEditorWithResponse<{ success?: boolean; enabled?: boolean }>(
        'studio:setTopDownMode',
        { enabled: next }
      );
      if (typeof res?.enabled === 'boolean') {
        this.topDownMode.set(res.enabled);
      }
    } catch (err) {
      this.topDownMode.set(!next);
      this.error.set(extractApiErrorMessage(err, 'تعذر تبديل وضع المخطط العلوي 2D.'));
      this.autoClearError();
    }
  }

  async onApplyMetricScale(evt: MetricScaleApplyEvent): Promise<void> {
    const room = this.assembledRoomsMap().get(evt.instanceId);
    if (!room) return;

    const payload: Record<string, unknown> = {
      instanceId: evt.instanceId,
      lockAspectRatio: evt.lockAspectRatio
    };
    if (evt.widthMeters !== undefined) payload['widthMeters'] = evt.widthMeters;
    if (evt.depthMeters !== undefined) payload['depthMeters'] = evt.depthMeters;
    if (evt.heightMeters !== undefined) payload['heightMeters'] = evt.heightMeters;

    this.bridgeBusy.set(true);
    try {
      const res = await this.sendToEditorWithResponse<{
        success?: boolean;
        instanceId?: string;
        transform?: Partial<RoomTransformDto>;
        dimensions?: unknown;
        error?: string;
      }>('studio:setRoomMetricDimensions', payload);

      if (!res?.success) {
        this.error.set(res?.error || 'تعذر تطبيق الأبعاد المترية على الغرفة.');
        this.autoClearError();
        return;
      }

      const dims = parseDimensionsPayload(res.dimensions);
      if (res.transform) {
        this.applyInboundRoomTransform(evt.instanceId, res.transform, true, dims);
      } else if (dims) {
        this.applyInboundRoomDimensions(evt.instanceId, dims);
        this.isDirty.set(true);
      }
      this.markRoomDoorwaysStale(evt.instanceId);
    } catch (err) {
      this.error.set(extractApiErrorMessage(err, 'تعذر تطبيق الأبعاد المترية على الغرفة.'));
      this.autoClearError();
    } finally {
      this.bridgeBusy.set(false);
    }
  }

  async onAlignSelectedFloor(instanceId?: string): Promise<void> {
    const targetId = instanceId || this.activeInstanceId();
    if (!targetId) return;

    this.bridgeBusy.set(true);
    try {
      const res = await this.sendToEditorWithResponse<{
        success?: boolean;
        instanceId?: string;
        transform?: Partial<RoomTransformDto>;
        dimensions?: unknown;
        error?: string;
      }>('studio:alignFloorY', { instanceId: targetId, targetFloorY: 0 });

      if (!res?.success) {
        this.error.set(res?.error || 'تعذر توحيد مستوى أرضية الغرفة.');
        this.autoClearError();
        return;
      }
      if (res.transform) {
        this.applyInboundRoomTransform(
          res.instanceId || targetId,
          res.transform,
          true,
          parseDimensionsPayload(res.dimensions)
        );
      }
      this.markRoomDoorwaysStale(res.instanceId || targetId);
    } catch (err) {
      this.error.set(extractApiErrorMessage(err, 'تعذر توحيد مستوى أرضية الغرفة.'));
      this.autoClearError();
    } finally {
      this.bridgeBusy.set(false);
    }
  }

  async onAlignAllFloors(): Promise<void> {
    if (this.assembledRooms().length === 0) return;

    this.bridgeBusy.set(true);
    try {
      const res = await this.sendToEditorWithResponse<{
        success?: boolean;
        rooms?: Array<{
          instanceId: string;
          transform?: Partial<RoomTransformDto>;
          dimensions?: unknown;
        }>;
        error?: string;
      }>('studio:alignFloorY', { levelAll: true, targetFloorY: 0 });

      if (!res?.success) {
        this.error.set(res?.error || 'تعذر توحيد مستوى أرضية كل الغرف.');
        this.autoClearError();
        return;
      }
      for (const item of res.rooms || []) {
        if (item.instanceId && item.transform) {
          this.applyInboundRoomTransform(
            item.instanceId,
            item.transform,
            true,
            parseDimensionsPayload(item.dimensions)
          );
          this.markRoomDoorwaysStale(item.instanceId);
        }
      }
    } catch (err) {
      this.error.set(extractApiErrorMessage(err, 'تعذر توحيد مستوى أرضية كل الغرف.'));
      this.autoClearError();
    } finally {
      this.bridgeBusy.set(false);
    }
  }

  async onDockRoom(evt: RoomDockRequestEvent): Promise<void> {
    if (!evt.instanceId || !evt.targetInstanceId || evt.instanceId === evt.targetInstanceId) return;

    this.bridgeBusy.set(true);
    try {
      const res = await this.sendToEditorWithResponse<{
        success?: boolean;
        instanceId?: string;
        transform?: Partial<RoomTransformDto>;
        dimensions?: unknown;
        nonOrthogonalWarning?: boolean;
        error?: string;
      }>('studio:dockRoom', evt);

      if (!res?.success) {
        this.error.set(res?.error || 'تعذر إرساء الغرفة مقابل الغرفة الهدف.');
        this.autoClearError();
        return;
      }

      this.dockNonOrthogonalWarning.set(Boolean(res.nonOrthogonalWarning));
      if (res.transform) {
        this.applyInboundRoomTransform(
          evt.instanceId,
          res.transform,
          true,
          parseDimensionsPayload(res.dimensions)
        );
      }
      this.markRoomDoorwaysStale(evt.instanceId);
    } catch (err) {
      this.error.set(extractApiErrorMessage(err, 'تعذر إرساء الغرفة مقابل الغرفة الهدف.'));
      this.autoClearError();
    } finally {
      this.bridgeBusy.set(false);
    }
  }

  onSnapRoomYaw(evt: SnapYawRequestEvent): void {
    const room = this.assembledRoomsMap().get(evt.instanceId);
    if (!room) return;
    const nextTransform = cloneTransform({
      ...room.transform,
      rotationEulerDeg: [
        room.transform.rotationEulerDeg[0],
        evt.yawDeg,
        room.transform.rotationEulerDeg[2]
      ]
    });
    const nextMap = new Map(this.assembledRoomsMap());
    nextMap.set(evt.instanceId, { ...room, transform: nextTransform });
    this.assembledRoomsMap.set(nextMap);
    this.dockNonOrthogonalWarning.set(false);
    this.isDirty.set(true);
    this.markRoomDoorwaysStale(evt.instanceId);
    this.sendToEditor('studio:setRoomTransform', {
      instanceId: evt.instanceId,
      transform: nextTransform
    });
  }

  alignActiveRoomFloorY(toZero = false): void {
    const activeId = this.activeInstanceId();
    if (!activeId) return;

    const rooms = this.assembledRooms();
    const defaultId = this.defaultInstanceId();
    const referenceRoom = !toZero
      ? rooms.find((r) => r.instanceId === defaultId && r.instanceId !== activeId) ??
        rooms.find((r) => r.instanceId !== activeId)
      : undefined;

    this.sendToEditor('studio:alignFloorY', {
      instanceId: activeId,
      ...(referenceRoom ? { referenceInstanceId: referenceRoom.instanceId } : { targetFloorY: 0 })
    });
  }

  previewRoomSpawnPose(room: AssembledRoomState): void {
    if (!room.spawnPose) return;
    this.sendToEditor('studio:setCameraPose', {
      position: room.spawnPose.position,
      target: room.spawnPose.target,
      fov: room.spawnPose.fov || 60
    });
  }

  private applyAssemblyCropSliders(room: AssembledRoomState | null): void {
    const b = room?.cropBounds ?? DEFAULT_OPEN_CROP;
    this.cropMinX.set(b[0]);
    this.cropMaxX.set(b[1]);
    this.cropMinY.set(b[2]);
    this.cropMaxY.set(b[3]);
    this.cropMinZ.set(b[4]);
    this.cropMaxZ.set(b[5]);
  }

  private syncAssemblyToEditor(): void {
    const rooms = this.assembledRooms()
      .filter((r) => !!r.signedModelUrl)
      .map((r) => ({
        instanceId: r.instanceId,
        signedModelUrl: r.signedModelUrl!,
        displayLabel: r.displayLabel,
        transform: r.transform,
        cropBounds: r.cropBounds,
        visible: r.visible
      }));

    this.sendToEditor('studio:loadAssemblyRooms', {
      rooms,
      activeInstanceId: this.activeInstanceId() || undefined,
      concurrency: 3
    });
    this.sendToEditor('studio:setGizmoMode', { mode: this.gizmoMode() });

    const furniture = this.stagedFurniture().filter((f) => !!f.signedModelUrl);
    if (furniture.length > 0) {
      this.sendToEditor('studio:loadStagedFurniture', {
        items: furniture.slice(0, MAX_FURNITURE_PER_PROPERTY).map((f) => ({
          instanceId: f.instanceId,
          furnitureAssetId: f.furnitureAssetId,
          roomInstanceId: f.roomInstanceId,
          signedModelUrl: f.signedModelUrl!,
          transform: cloneTransform(f.transform),
          label: f.label ?? null
        }))
      });
      if (!this.furnitureVisible()) {
        this.sendToEditor('studio:setFurnitureVisible', { visible: false });
      }
    }
  }

  private applyInboundRoomTransform(
    instanceId: string,
    transform: Partial<RoomTransformDto>,
    isFinal: boolean,
    dimensions?: RoomMetricDimensions | null
  ): void {
    const existing = this.assembledRoomsMap().get(instanceId);
    if (!existing) return;

    const merged = cloneTransform({
      position: transform.position ?? existing.transform.position,
      rotationEulerDeg: transform.rotationEulerDeg ?? existing.transform.rotationEulerDeg,
      scale: transform.scale ?? existing.transform.scale,
      scaleAxes:
        transform.scaleAxes !== undefined ? transform.scaleAxes : existing.transform.scaleAxes
    });

    const changed = this.transformsDiffer(existing.transform, merged);
    const nextWidth = dimensions ? (sanitizeMetricValue(dimensions.width) ?? dimensions.width) : undefined;
    const nextDepth = dimensions ? (sanitizeMetricValue(dimensions.depth) ?? dimensions.depth) : undefined;
    const nextHeight = dimensions ? (sanitizeMetricValue(dimensions.height) ?? dimensions.height) : undefined;
    const dimensionsChanged = Boolean(
      dimensions &&
        (existing.realWidthMeters !== nextWidth ||
          existing.realDepthMeters !== nextDepth ||
          existing.realHeightMeters !== nextHeight)
    );

    if (!changed && !dimensionsChanged) {
      return;
    }

    const nextRoom: AssembledRoomState = {
      ...existing,
      transform: merged,
      ...(dimensions
        ? {
            realWidthMeters: nextWidth,
            realDepthMeters: nextDepth,
            realHeightMeters: nextHeight
          }
        : {})
    };

    if (isFinal && changed) {
      this.pushUndoSnapshot();
    }

    const nextMap = new Map(this.assembledRoomsMap());
    nextMap.set(instanceId, nextRoom);
    this.assembledRoomsMap.set(nextMap);

    if (isFinal) {
      this.isDirty.set(true);
      if (changed) {
        this.markRoomDoorwaysStale(instanceId);
      }
    }
  }

  private applyInboundRoomDimensions(instanceId: string, rawDimensions: unknown): void {
    const dims = parseDimensionsPayload(rawDimensions);
    if (!dims) return;
    const existing = this.assembledRoomsMap().get(instanceId);
    if (!existing) return;

    const nextMap = new Map(this.assembledRoomsMap());
    nextMap.set(instanceId, {
      ...existing,
      realWidthMeters: sanitizeMetricValue(dims.width) ?? dims.width,
      realDepthMeters: sanitizeMetricValue(dims.depth) ?? dims.depth,
      realHeightMeters: sanitizeMetricValue(dims.height) ?? dims.height
    });
    this.assembledRoomsMap.set(nextMap);
  }

  private applyInboundRoomDimensionsMap(rawMap: Record<string, unknown>): void {
    const current = this.assembledRoomsMap();
    let changed = false;
    const nextMap = new Map(current);

    for (const [instanceId, rawDims] of Object.entries(rawMap)) {
      const existing = nextMap.get(instanceId);
      const dims = parseDimensionsPayload(rawDims);
      if (!existing || !dims) continue;
      nextMap.set(instanceId, {
        ...existing,
        realWidthMeters: sanitizeMetricValue(dims.width) ?? dims.width,
        realDepthMeters: sanitizeMetricValue(dims.depth) ?? dims.depth,
        realHeightMeters: sanitizeMetricValue(dims.height) ?? dims.height
      });
      changed = true;
    }

    if (changed) {
      this.assembledRoomsMap.set(nextMap);
    }
  }

  private transformsDiffer(a: RoomTransformDto, b: RoomTransformDto): boolean {
    const eps = 1e-4;
    for (let i = 0; i < 3; i++) {
      if (Math.abs((a.position[i] ?? 0) - (b.position[i] ?? 0)) > eps) return true;
      if (Math.abs((a.rotationEulerDeg[i] ?? 0) - (b.rotationEulerDeg[i] ?? 0)) > eps) return true;
    }
    if (Math.abs((a.scale ?? 1) - (b.scale ?? 1)) > eps) return true;
    const axA = a.scaleAxes;
    const axB = b.scaleAxes;
    if (Boolean(axA) !== Boolean(axB)) return true;
    if (axA && axB) {
      for (let i = 0; i < 3; i++) {
        if (Math.abs((axA[i] ?? 1) - (axB[i] ?? 1)) > eps) return true;
      }
    }
    return false;
  }

  private markRoomDoorwaysStale(instanceId: string): void {
    const map = this.assembledRoomsMap();
    const room = map.get(instanceId);
    if (!room) return;

    const linkedTargets = new Set<string>();
    for (const hs of room.hotspots || []) {
      if (hs.id.startsWith('doorway_') && hs.targetInstanceId && hs.targetInstanceId !== instanceId && map.has(hs.targetInstanceId)) {
        linkedTargets.add(hs.targetInstanceId);
      }
    }
    for (const [otherId, otherRoom] of map.entries()) {
      if (otherId === instanceId) continue;
      if ((otherRoom.hotspots || []).some((hs) => hs.id.startsWith('doorway_') && hs.targetInstanceId === instanceId)) {
        linkedTargets.add(otherId);
      }
    }

    if (linkedTargets.size === 0) return;

    const nextStale = new Set(this.staleDoorwayPairs());
    for (const otherId of linkedTargets) {
      nextStale.add(getDoorwayPairKey(instanceId, otherId));
    }
    this.staleDoorwayPairs.set(nextStale);
  }

  private refreshHotspotTargetDefault(): void {
    if (this.studioMode() === 'assembly') {
      const others = this.otherAssemblyRooms();
      const current = this.hotspotTargetInstanceId();
      if (others.length > 0 && (!current || !others.some((o) => o.instanceId === current))) {
        this.hotspotTargetInstanceId.set(others[0].instanceId);
      } else if (others.length === 0) {
        this.hotspotTargetInstanceId.set('');
      }
    } else {
      const others = this.otherRooms();
      if (others.length > 0) {
        this.hotspotTargetRoomId.set(others[0].roomId);
      }
    }
  }

  private buildSaveAssemblyRequest(): SavePropertyAssemblyRequest {
    const rooms = this.assembledRooms().map((r, idx) => ({
      instanceId: r.instanceId,
      sourceScanId: r.sourceScanId,
      roomId: r.roomId,
      displayLabel: r.displayLabel.trim() || r.roomId,
      sortOrder: idx,
      transform: cloneTransform(r.transform),
      cropBounds: r.cropBounds ? [...r.cropBounds] : null,
      spawnPose: r.spawnPose
        ? {
            position: [...r.spawnPose.position] as [number, number, number],
            target: [...r.spawnPose.target] as [number, number, number],
            fov: r.spawnPose.fov || 60
          }
        : null,
      hotspots: (r.hotspots || []).map((h) => ({ ...h })),
      visible: r.visible,
      realWidthMeters: sanitizeMetricValue(r.realWidthMeters),
      realDepthMeters: sanitizeMetricValue(r.realDepthMeters),
      realHeightMeters: sanitizeMetricValue(r.realHeightMeters)
    }));

    const defaultId =
      this.defaultInstanceId() && this.assembledRoomsMap().has(this.defaultInstanceId())
        ? this.defaultInstanceId()
        : this.activeInstanceId() || rooms[0]?.instanceId || null;

    return {
      expectedVersion: this.expectedVersion(),
      defaultInstanceId: defaultId,
      eyeHeightMeters: Math.min(3.0, Math.max(0.5, this.eyeHeightMeters() || 1.6)),
      rooms,
      stagedFurniture: this.stagedFurniture().map((f) => ({
        instanceId: f.instanceId,
        furnitureAssetId: f.furnitureAssetId,
        roomInstanceId: f.roomInstanceId,
        transform: cloneTransform(f.transform),
        label: f.label ?? null,
        dimensionsMeters: f.dimensionsMeters ?? null
      }))
    };
  }

  switchStudioTab(tab: 'rooms' | 'doors' | 'furniture'): void {
    this.activeStudioTab.set(tab);
    if (tab === 'furniture') {
      this.furnitureTabOpened.set(true);
    }
  }

  onSpawnFurniture(asset: FurnitureAssetDto): void {
    const activeRoom = this.activeAssemblyRoom();
    if (!activeRoom) {
      this.error.set('يرجى تحديد غرفة أولاً قبل إضافة الأثاث.');
      this.autoClearError();
      return;
    }

    const current = this.stagedFurniture();
    if (current.length >= MAX_FURNITURE_PER_PROPERTY) {
      this.error.set(this.i18n.t('studio.furniture.propertyLimit'));
      this.autoClearError();
      return;
    }

    const roomCount = current.filter((f) => f.roomInstanceId === activeRoom.instanceId).length;
    if (roomCount >= MAX_FURNITURE_PER_ROOM) {
      this.error.set(this.i18n.t('studio.furniture.roomLimit'));
      this.autoClearError();
      return;
    }

    const instanceId = generateInstanceId();
    this.pushUndoSnapshot();
    const initialTransform: RoomTransformDto = {
      position: [...activeRoom.transform.position] as [number, number, number],
      rotationEulerDeg: [0, 0, 0],
      scale: 1
    };

    const newItem: StagedFurnitureItemDto = {
      instanceId,
      furnitureAssetId: asset.id,
      roomInstanceId: activeRoom.instanceId,
      transform: initialTransform,
      label: asset.name,
      dimensionsMeters: {
        width: asset.defaultWidthMeters,
        depth: asset.defaultDepthMeters,
        height: asset.defaultHeightMeters
      },
      signedModelUrl: asset.signedModelUrl
    };

    this.stagedFurniture.update((list) => [...list, newItem]);
    this.furnitureFloorLockedMap.update((map) => ({ ...map, [instanceId]: true }));
    this.selectedFurnitureId.set(instanceId);
    this.isDirty.set(true);

    this.sendToEditor('studio:addFurniture', {
      instanceId,
      furnitureAssetId: asset.id,
      roomInstanceId: activeRoom.instanceId,
      signedModelUrl: asset.signedModelUrl,
      transform: initialTransform,
      label: asset.name
    });
  }

  onSelectFurniture(evt: { instanceId: string; focus?: boolean }): void {
    if (!evt.instanceId) return;
    this.selectedFurnitureId.set(evt.instanceId);
    this.sendToEditor('studio:selectFurniture', {
      instanceId: evt.instanceId,
      ...(evt.focus !== undefined ? { focus: evt.focus } : {})
    });
  }

  onUpdateFurnitureTransform(evt: { instanceId: string; transform: RoomTransformDto }): void {
    const existing = this.stagedFurniture().find((f) => f.instanceId === evt.instanceId);
    if (!existing) return;

    const clampedScale = clampFurnitureScale(evt.transform.scale);
    const nextTransform = cloneTransform({
      ...evt.transform,
      scale: clampedScale,
      scaleAxes: null
    });

    this.pushUndoSnapshot();
    this.stagedFurniture.update((list) =>
      list.map((item) =>
        item.instanceId === evt.instanceId ? { ...item, transform: nextTransform } : item
      )
    );
    this.isDirty.set(true);
    const floorLocked = this.furnitureFloorLockedMap()[evt.instanceId] !== false;
    this.sendToEditor('studio:updateFurnitureTransform', {
      instanceId: evt.instanceId,
      transform: nextTransform,
      floorLocked
    });
  }

  onUpdateFurnitureLabel(evt: { instanceId: string; label: string }): void {
    this.stagedFurniture.update((list) =>
      list.map((item) =>
        item.instanceId === evt.instanceId ? { ...item, label: evt.label } : item
      )
    );
    this.isDirty.set(true);
  }

  onToggleFurnitureFloorLock(evt: { instanceId: string; floorLocked: boolean }): void {
    this.furnitureFloorLockedMap.update((map) => ({ ...map, [evt.instanceId]: evt.floorLocked }));
    if (evt.floorLocked) {
      this.sendToEditor('studio:snapFurnitureToFloor', { instanceId: evt.instanceId });
      return;
    }

    const item = this.stagedFurniture().find((f) => f.instanceId === evt.instanceId);
    if (item) {
      this.sendToEditor('studio:updateFurnitureTransform', {
        instanceId: evt.instanceId,
        transform: cloneTransform(item.transform),
        floorLocked: false
      });
    }
  }

  onSnapFurnitureToFloor(instanceId: string): void {
    this.pushUndoSnapshot();
    this.furnitureFloorLockedMap.update((map) => ({ ...map, [instanceId]: true }));
    this.isDirty.set(true);
    this.sendToEditor('studio:snapFurnitureToFloor', { instanceId });
  }

  onRemoveFurniture(instanceId: string): void {
    if (!this.stagedFurniture().some((f) => f.instanceId === instanceId)) return;
    this.pushUndoSnapshot();
    this.stagedFurniture.update((list) => list.filter((f) => f.instanceId !== instanceId));
    this.furnitureFloorLockedMap.update((map) => {
      const next = { ...map };
      delete next[instanceId];
      return next;
    });
    if (this.selectedFurnitureId() === instanceId) {
      this.selectedFurnitureId.set(null);
    }
    this.isDirty.set(true);
    this.sendToEditor('studio:removeFurniture', { instanceId });
  }

  onToggleFurnitureVisible(visible: boolean): void {
    this.furnitureVisible.set(visible);
    this.sendToEditor('studio:setFurnitureVisible', { visible });
  }

  saveAssembly(): void {
    if (this.saving() || this.publishing()) return;
    const propId = this.propertyId();
    if (!propId) return;

    this.saving.set(true);
    this.saveSuccess.set(false);
    this.publishSuccess.set(null);
    this.conflictError.set(null);
    this.error.set(null);
    this.lastConflictVersion = null;
    this.pendingConflictAction = 'save';

    const req = this.buildSaveAssemblyRequest();
    this.scansService.savePropertyAssembly(propId, req).subscribe({
      next: (saved: PropertyAssemblyDto) => {
        this.saving.set(false);
        this.saveSuccess.set(true);
        this.expectedVersion.set(saved.version);
        this.assemblyStatus.set(saved.status || 'Draft');
        this.isDirty.set(false);
        this.triggerSaveSuccessToast();
      },
      error: (err) => {
        this.saving.set(false);
        if (err.status === 409) {
          this.lastConflictVersion = this.extractConflictCurrentVersion(err);
          this.conflictError.set(this.buildConflictMessage());
        } else {
          this.error.set(extractApiErrorMessage(err, 'فشل حفظ مسودة تجميع العقار.'));
          this.autoClearError();
        }
      }
    });
  }

  publishAssembly(): void {
    if (this.saving() || this.publishing()) return;
    const propId = this.propertyId();
    if (!propId) return;

    if (!this.hasVisibleAssemblyRoom()) {
      this.error.set('يجب إضافة غرفة مرئية واحدة على الأقل إلى المشهد قبل نشر الجولة 3D.');
      this.autoClearError();
      return;
    }

    this.publishing.set(true);
    this.saveSuccess.set(false);
    this.publishSuccess.set(null);
    this.conflictError.set(null);
    this.error.set(null);
    this.lastConflictVersion = null;
    this.pendingConflictAction = 'publish';

    const saveFirst$: Observable<PropertyAssemblyDto | null> =
      this.isDirty() || this.expectedVersion() === 0
        ? this.scansService.savePropertyAssembly(propId, this.buildSaveAssemblyRequest())
        : of(null);

    saveFirst$
      .pipe(
        switchMap((saved) => {
          if (saved) {
            this.expectedVersion.set(saved.version);
            this.assemblyStatus.set(saved.status || 'Draft');
            this.isDirty.set(false);
          }
          return this.scansService.publishPropertyAssembly(propId, this.expectedVersion());
        })
      )
      .subscribe({
        next: (res) => {
          this.publishing.set(false);
          this.assemblyStatus.set(res.assemblyStatus || 'Published');
          this.expectedVersion.set(res.version);
          this.isDirty.set(false);
          this.publishSuccess.set('تم نشر الجولة ثلاثية الأبعاد للعقار وتفعيلها للعرض العام بنجاح!');
          if (this.toastTimer) clearTimeout(this.toastTimer);
          this.toastTimer = setTimeout(() => this.publishSuccess.set(null), 5000);
        },
        error: (err) => {
          this.publishing.set(false);
          if (err.status === 409) {
            this.lastConflictVersion = this.extractConflictCurrentVersion(err);
            this.conflictError.set(this.buildConflictMessage());
          } else {
            this.error.set(extractApiErrorMessage(err, 'فشل نشر الجولة ثلاثية الأبعاد للعقار.'));
            this.autoClearError();
          }
        }
      });
  }

  async savePublishAndCopyLink(): Promise<void> {
    if (this.saving() || this.publishing()) return;
    const propId = this.propertyId();
    if (!propId) return;

    if (!this.hasVisibleAssemblyRoom()) {
      this.error.set('يجب إضافة غرفة مرئية واحدة على الأقل إلى المشهد قبل نشر الجولة 3D.');
      this.autoClearError();
      return;
    }

    this.publishing.set(true);
    this.saveSuccess.set(false);
    this.publishSuccess.set(null);
    this.conflictError.set(null);
    this.error.set(null);
    this.shareCopyError.set(null);
    this.linkCopiedToast.set(null);
    this.manualCopyUrl.set(null);
    this.lastConflictVersion = null;
    this.pendingConflictAction = 'savePublishAndCopy';

    try {
      if (this.isDirty() || this.expectedVersion() === 0) {
        const saved = await firstValueFrom(
          this.scansService.savePropertyAssembly(propId, this.buildSaveAssemblyRequest())
        );
        this.expectedVersion.set(saved.version);
        this.assemblyStatus.set(saved.status || 'Draft');
        this.isDirty.set(false);
      }

      const res = await firstValueFrom(
        this.scansService.publishPropertyAssembly(propId, this.expectedVersion())
      );
      this.assemblyStatus.set(res.assemblyStatus || 'Published');
      this.expectedVersion.set(res.version);
      this.isDirty.set(false);
      this.publishSuccess.set('تم نشر الجولة ثلاثية الأبعاد للعقار وتفعيلها للعرض العام بنجاح!');
    } catch (err: any) {
      this.publishing.set(false);
      if (err?.status === 409) {
        this.lastConflictVersion = this.extractConflictCurrentVersion(err);
        this.conflictError.set(this.buildConflictMessage());
      } else {
        this.error.set(extractApiErrorMessage(err, 'فشل حفظ أو نشر الجولة ثلاثية الأبعاد للعقار.'));
        this.autoClearError();
      }
      return;
    }

    try {
      await this.fetchAndCopyShareLink(propId);
    } finally {
      this.publishing.set(false);
    }
  }

  async retryCopyShareLink(): Promise<void> {
    const propId = this.propertyId();
    if (!propId || this.publishing()) return;
    this.shareCopyError.set(null);
    this.manualCopyUrl.set(null);
    this.linkCopiedToast.set(null);
    this.publishing.set(true);
    try {
      await this.fetchAndCopyShareLink(propId);
    } finally {
      this.publishing.set(false);
    }
  }

  refreshVersionAndSaveEdits(): void {
    const propId = this.propertyId();
    if (!propId || !this.isDirty() || this.conflictActionInFlight()) return;

    if (this.lastConflictVersion !== null) {
      this.expectedVersion.set(this.lastConflictVersion);
      this.lastConflictVersion = null;
      this.conflictError.set(null);
      this.retryPendingConflictAction();
      return;
    }

    this.conflictActionInFlight.set(true);
    this.error.set(null);

    this.scansService.getPropertyAssemblyStudio(propId, { limit: 1 }).subscribe({
      next: (page) => {
        this.conflictActionInFlight.set(false);
        const latestVersion = page.studio?.assembly?.version;
        if (typeof latestVersion === 'number' && Number.isFinite(latestVersion)) {
          this.expectedVersion.set(latestVersion);
        }
        this.conflictError.set(null);
        this.retryPendingConflictAction();
      },
      error: (err) => {
        this.conflictActionInFlight.set(false);
        this.error.set(extractApiErrorMessage(err, 'تعذر قراءة أحدث رقم إصدار من الخادم.'));
        this.autoClearError();
      }
    });
  }

  private retryPendingConflictAction(): void {
    if (this.pendingConflictAction === 'savePublishAndCopy') {
      void this.savePublishAndCopyLink();
    } else if (this.pendingConflictAction === 'publish') {
      this.publishAssembly();
    } else {
      this.saveAssembly();
    }
  }

  private extractConflictCurrentVersion(err: any): number | null {
    const raw = err?.error?.currentVersion ?? err?.error?.extensions?.currentVersion;
    return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 ? raw : null;
  }

  private buildConflictMessage(): string {
    if (this.isDirty()) {
      return 'تم تعديل تجميع هذا العقار بواسطة مستخدم آخر. يمكنك تحديث رقم الإصدار والكتابة فوق التعديلات الأحدث، أو تجاهل تعديلاتك وإعادة التحميل.';
    }
    return 'تم تعديل تجميع هذا العقار بواسطة مستخدم آخر. يرجى إعادة تحميل أحدث نسخة.';
  }

  private async fetchAndCopyShareLink(propId: string): Promise<void> {
    try {
      const links = await firstValueFrom(this.propertiesService.getShareLinks(propId));
      const cutoffMs = Date.now() + 60_000;
      const reusable = (links || []).find(
        (l: ShareLinkDto) =>
          l.isActive && (!l.expiresAt || new Date(l.expiresAt).getTime() > cutoffMs)
      );

      const activeLink =
        reusable ?? (await firstValueFrom(this.propertiesService.createShareLink(propId)));

      const shareBase = (API_CONFIG.publicShareBaseUrl || 'https://orcaz.runasp.net').replace(/\/+$/, '');
      const shareUrl = `${shareBase}/v/${activeLink.token}`;
      await this.copyTextWithFallback(shareUrl);
    } catch (err: any) {
      this.shareCopyError.set(
        extractApiErrorMessage(err, 'تم النشر بنجاح، لكن تعذر جلب أو إنشاء رابط المشاركة.')
      );
    }
  }

  private async copyTextWithFallback(shareUrl: string): Promise<void> {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        this.linkCopiedToast.set(shareUrl);
        return;
      }
    } catch {
      // Clipboard write rejected — fall back to inline copyable URL
    }
    this.manualCopyUrl.set(shareUrl);
  }

  // ==========================================
  // SHARED / DUAL-MODE CONTROLS
  // ==========================================

  onCropBoxChange(commit = false): void {
    const minX = Math.min(Number(this.cropMinX()), Number(this.cropMaxX()) - 0.2);
    const maxX = Math.max(Number(this.cropMaxX()), minX + 0.2);
    const minY = Math.min(Number(this.cropMinY()), Number(this.cropMaxY()) - 0.2);
    const maxY = Math.max(Number(this.cropMaxY()), minY + 0.2);
    const minZ = Math.min(Number(this.cropMinZ()), Number(this.cropMaxZ()) - 0.2);
    const maxZ = Math.max(Number(this.cropMaxZ()), minZ + 0.2);

    this.cropMinX.set(minX);
    this.cropMaxX.set(maxX);
    this.cropMinY.set(minY);
    this.cropMaxY.set(maxY);
    this.cropMinZ.set(minZ);
    this.cropMaxZ.set(maxZ);

    const bounds: CropBoxBoundsTuple = [minX, maxX, minY, maxY, minZ, maxZ];

    if (this.studioMode() === 'assembly') {
      const id = this.activeInstanceId();
      const existing = id ? this.assembledRoomsMap().get(id) : undefined;
      if (existing) {
        if (commit) this.pushUndoSnapshot();
        const nextMap = new Map(this.assembledRoomsMap());
        nextMap.set(id, { ...existing, cropBounds: bounds });
        this.assembledRoomsMap.set(nextMap);
        this.isDirty.set(true);
        this.sendToEditor('studio:setRoomCropBox', { instanceId: id, bounds, commit });
      }
      return;
    }

    this.isDirty.set(true);
    this.sendToEditor('studio:setCropBox', { bounds });
    this.persistCurrentRoomToConfig();
  }

  resetCropBox(): void {
    this.cropMinX.set(DEFAULT_OPEN_CROP[0]);
    this.cropMaxX.set(DEFAULT_OPEN_CROP[1]);
    this.cropMinY.set(DEFAULT_OPEN_CROP[2]);
    this.cropMaxY.set(DEFAULT_OPEN_CROP[3]);
    this.cropMinZ.set(DEFAULT_OPEN_CROP[4]);
    this.cropMaxZ.set(DEFAULT_OPEN_CROP[5]);

    if (this.studioMode() === 'assembly') {
      const id = this.activeInstanceId();
      const existing = id ? this.assembledRoomsMap().get(id) : undefined;
      if (existing) {
        this.pushUndoSnapshot();
        const nextMap = new Map(this.assembledRoomsMap());
        nextMap.set(id, { ...existing, cropBounds: null });
        this.assembledRoomsMap.set(nextMap);
        this.isDirty.set(true);
        this.sendToEditor('studio:setRoomCropBox', { instanceId: id, bounds: null, commit: true });
      }
      return;
    }

    this.onCropBoxChange();
  }

  captureEyeLevelSpawn(): void {
    if (this.studioMode() === 'assembly') {
      const id = this.activeInstanceId();
      if (!id) return;
      this.sendToEditor('studio:captureSpawnPose', { instanceId: id });
      return;
    }
    this.sendToEditor('studio:captureSpawnPose');
  }

  calibrateDoorScale(): void {
    if (this.studioMode() === 'assembly') {
      const id = this.activeInstanceId();
      if (!id) return;
      this.sendToEditor('studio:calibrateDoorScale', { doorHeightMeters: 2.1, instanceId: id });
      return;
    }
    this.sendToEditor('studio:calibrateDoorScale', { doorHeightMeters: 2.1 });
  }

  startHotspotPlacement(): void {
    if (this.studioMode() === 'assembly') {
      const others = this.otherAssemblyRooms();
      if (others.length === 0) return;
      if (!this.hotspotTargetInstanceId()) {
        this.hotspotTargetInstanceId.set(others[0].instanceId);
      }
      this.isPlacingHotspot.set(true);
      this.sendToEditor('studio:enableSplatPick');
      return;
    }

    const others = this.otherRooms();
    if (others.length === 0) return;
    if (!this.hotspotTargetRoomId()) {
      this.hotspotTargetRoomId.set(others[0].roomId);
    }
    this.isPlacingHotspot.set(true);
    this.sendToEditor('studio:enableSplatPick');
  }

  cancelHotspotPlacement(): void {
    this.isPlacingHotspot.set(false);
    this.sendToEditor('studio:disableSplatPick');
  }

  private addAssemblyHotspotAtCoords(
    coords: [number, number, number],
    pickedInstanceId?: string | null
  ): void {
    const sourceId =
      pickedInstanceId && this.assembledRoomsMap().has(pickedInstanceId)
        ? pickedInstanceId
        : this.activeInstanceId();
    const targetId = this.hotspotTargetInstanceId();
    const sourceRoom = this.assembledRoomsMap().get(sourceId);
    const targetRoom = this.assembledRoomsMap().get(targetId);

    if (!sourceRoom || !targetId) {
      this.isPlacingHotspot.set(false);
      return;
    }

    const label = this.hotspotTitle().trim() || `الانتقال إلى ${targetRoom?.displayLabel || 'الغرفة الهدف'}`;
    const newHotspot: AssemblyHotspotDto = {
      id: 'hs_' + Math.random().toString(36).substring(2, 9),
      label,
      position: coords,
      targetInstanceId: targetId,
      targetPose: targetRoom?.spawnPose ?? null
    };

    this.pushUndoSnapshot();
    const nextMap = new Map(this.assembledRoomsMap());
    nextMap.set(sourceId, {
      ...sourceRoom,
      hotspots: [...sourceRoom.hotspots, newHotspot]
    });
    this.assembledRoomsMap.set(nextMap);
    this.isDirty.set(true);
    this.isPlacingHotspot.set(false);
    this.hotspotTitle.set('');
  }

  linkDoorway(): void {
    const sourceId = this.activeInstanceId();
    const targetId = this.hotspotTargetInstanceId();
    if (!sourceId || !targetId || sourceId === targetId) return;

    const sourceRoom = this.assembledRoomsMap().get(sourceId);
    const targetRoom = this.assembledRoomsMap().get(targetId);
    if (!sourceRoom || !targetRoom) return;

    const existingOnSource = (sourceRoom.hotspots || []).find(
      (h) => h.id.startsWith('doorway_') && h.targetInstanceId === targetId
    );
    const existingOnTarget = (targetRoom.hotspots || []).find(
      (h) => h.id.startsWith('doorway_') && h.targetInstanceId === sourceId
    );
    const existingHotspot = existingOnSource ?? existingOnTarget;

    if (existingHotspot) {
      const existingPairId =
        extractDoorwayPairId(existingHotspot.id) ?? this.buildNextDoorwayPairId(sourceId, targetId);
      this.pendingDoorwayPrompt.set({ sourceId, targetId, existingPairId });
      return;
    }

    const pairId = this.buildNextDoorwayPairId(sourceId, targetId);
    void this.executeLinkDoorway(sourceId, targetId, pairId);
  }

  confirmUpdateExistingDoorway(): void {
    const prompt = this.pendingDoorwayPrompt();
    if (!prompt) return;
    this.pendingDoorwayPrompt.set(null);
    void this.executeLinkDoorway(prompt.sourceId, prompt.targetId, prompt.existingPairId);
  }

  confirmAddSecondDoorway(): void {
    const prompt = this.pendingDoorwayPrompt();
    if (!prompt) return;
    this.pendingDoorwayPrompt.set(null);
    const nextPairId = this.buildNextDoorwayPairId(prompt.sourceId, prompt.targetId);
    void this.executeLinkDoorway(prompt.sourceId, prompt.targetId, nextPairId);
  }

  cancelDoorwayPrompt(): void {
    this.pendingDoorwayPrompt.set(null);
  }

  async updateStaleDoorwayPair(pairKey: string): Promise<void> {
    const [minId, maxId] = pairKey.split('::');
    if (!minId || !maxId) return;
    const roomA = this.assembledRoomsMap().get(minId);
    const roomB = this.assembledRoomsMap().get(maxId);
    if (!roomA || !roomB) {
      this.removeStalePairKey(pairKey);
      return;
    }

    const pairIds = new Set<string>();
    for (const hs of roomA.hotspots || []) {
      if (hs.id.startsWith('doorway_') && hs.targetInstanceId === maxId) {
        const pid = extractDoorwayPairId(hs.id);
        if (pid) pairIds.add(pid);
      }
    }
    for (const hs of roomB.hotspots || []) {
      if (hs.id.startsWith('doorway_') && hs.targetInstanceId === minId) {
        const pid = extractDoorwayPairId(hs.id);
        if (pid) pairIds.add(pid);
      }
    }

    if (pairIds.size === 0) {
      this.removeStalePairKey(pairKey);
      return;
    }

    this.bridgeBusy.set(true);
    try {
      const res = await this.sendToEditorWithResponse<{
        success?: boolean;
        posA?: [number, number, number];
        posB?: [number, number, number];
        gapMeters?: number;
        isTouching?: boolean;
        error?: string;
      }>('studio:computeDoorwayPair', {
        sourceInstanceId: minId,
        targetInstanceId: maxId
      });

      if (!res?.success || !res.posA || !res.posB) {
        this.error.set(res?.error || 'تعذر إعادة حساب موقع البوابة المزدوجة.');
        this.autoClearError();
        return;
      }

      this.handleDoorwayGapWarning(res.isTouching, res.gapMeters);
      for (const pid of pairIds) {
        this.upsertDoorwayPairHotspots(minId, maxId, pid, res.posA, res.posB);
      }
      this.removeStalePairKey(pairKey);
    } catch (err) {
      this.error.set(extractApiErrorMessage(err, 'تعذر إعادة حساب موقع البوابة المزدوجة.'));
      this.autoClearError();
    } finally {
      this.bridgeBusy.set(false);
    }
  }

  private async executeLinkDoorway(
    sourceId: string,
    targetId: string,
    pairId: string
  ): Promise<void> {
    this.bridgeBusy.set(true);
    try {
      const res = await this.sendToEditorWithResponse<{
        success?: boolean;
        posA?: [number, number, number];
        posB?: [number, number, number];
        gapMeters?: number;
        isTouching?: boolean;
        error?: string;
      }>('studio:computeDoorwayPair', {
        sourceInstanceId: sourceId,
        targetInstanceId: targetId
      });

      if (!res?.success || !res.posA || !res.posB) {
        this.error.set(res?.error || 'تعذر حساب موقع البوابة المزدوجة.');
        this.autoClearError();
        return;
      }

      this.handleDoorwayGapWarning(res.isTouching, res.gapMeters);
      this.upsertDoorwayPairHotspots(sourceId, targetId, pairId, res.posA, res.posB);
      this.removeStalePairKey(getDoorwayPairKey(sourceId, targetId));
    } catch (err) {
      this.error.set(extractApiErrorMessage(err, 'تعذر حساب موقع البوابة المزدوجة.'));
      this.autoClearError();
    } finally {
      this.bridgeBusy.set(false);
    }
  }

  private upsertDoorwayPairHotspots(
    sourceId: string,
    targetId: string,
    pairId: string,
    posA: [number, number, number],
    posB: [number, number, number]
  ): void {
    const currentMap = this.assembledRoomsMap();
    const sourceRoom = currentMap.get(sourceId);
    const targetRoom = currentMap.get(targetId);
    if (!sourceRoom || !targetRoom) return;

    this.pushUndoSnapshot();
    const idA = `doorway_${pairId}_a`;
    const idB = `doorway_${pairId}_b`;

    const hotspotA: AssemblyHotspotDto = {
      id: idA,
      label: `الانتقال إلى ${targetRoom.displayLabel}`,
      position: [...posA] as [number, number, number],
      targetInstanceId: targetId,
      targetPose: null
    };
    const hotspotB: AssemblyHotspotDto = {
      id: idB,
      label: `الانتقال إلى ${sourceRoom.displayLabel}`,
      position: [...posB] as [number, number, number],
      targetInstanceId: sourceId,
      targetPose: null
    };

    const nextMap = new Map(currentMap);
    nextMap.set(sourceId, {
      ...sourceRoom,
      hotspots: [...(sourceRoom.hotspots || []).filter((h) => h.id !== idA && h.id !== idB), hotspotA]
    });
    nextMap.set(targetId, {
      ...targetRoom,
      hotspots: [...(targetRoom.hotspots || []).filter((h) => h.id !== idA && h.id !== idB), hotspotB]
    });
    this.assembledRoomsMap.set(nextMap);
    this.isDirty.set(true);
  }

  private buildNextDoorwayPairId(idA: string, idB: string): string {
    const [minId, maxId] = idA < idB ? [idA, idB] : [idB, idA];
    const base = `${minId}_${maxId}`;
    const used = new Set<string>();
    for (const room of this.assembledRooms()) {
      for (const h of room.hotspots || []) {
        const pid = extractDoorwayPairId(h.id);
        if (pid) used.add(pid);
      }
    }
    let idx = 1;
    while (used.has(`${base}_${idx}`)) {
      idx++;
    }
    return `${base}_${idx}`;
  }

  private handleDoorwayGapWarning(isTouching: boolean | undefined, gapMeters: number | undefined): void {
    if (isTouching === false) {
      const gapText =
        typeof gapMeters === 'number' && Number.isFinite(gapMeters)
          ? ` (فجوة ${gapMeters.toFixed(2)} م)`
          : '';
      this.doorwayGapWarning.set(
        `تنبيه: الغرفتان غير متلامستين${gapText}؛ تم وضع البوابة المزدوجة على أقرب جدارين.`
      );
      if (this.doorwayWarnTimer) clearTimeout(this.doorwayWarnTimer);
      this.doorwayWarnTimer = setTimeout(() => this.doorwayGapWarning.set(null), 5000);
    } else {
      this.doorwayGapWarning.set(null);
    }
  }

  private removeStalePairKey(pairKey: string): void {
    const current = this.staleDoorwayPairs();
    if (!current.has(pairKey)) return;
    const next = new Set(current);
    next.delete(pairKey);
    this.staleDoorwayPairs.set(next);
  }

  removeAssemblyHotspot(hotspotId: string): void {
    const id = this.activeInstanceId();
    const room = this.assembledRoomsMap().get(id);
    if (!room) return;

    const removed = room.hotspots.find((h) => h.id === hotspotId);
    this.pushUndoSnapshot();
    const nextMap = new Map(this.assembledRoomsMap());
    const remainingHotspots = room.hotspots.filter((h) => h.id !== hotspotId);
    nextMap.set(id, {
      ...room,
      hotspots: remainingHotspots
    });
    this.assembledRoomsMap.set(nextMap);
    this.isDirty.set(true);

    if (removed?.id.startsWith('doorway_') && removed.targetInstanceId) {
      const targetId = removed.targetInstanceId;
      const targetRoom = nextMap.get(targetId);
      const stillLinked =
        remainingHotspots.some((h) => h.id.startsWith('doorway_') && h.targetInstanceId === targetId) ||
        (targetRoom?.hotspots || []).some(
          (h) => h.id.startsWith('doorway_') && h.targetInstanceId === id
        );
      if (!stillLinked) {
        this.removeStalePairKey(getDoorwayPairKey(id, targetId));
      }
    }
  }

  // ==========================================
  // LEGACY SINGLE-SCAN MODE (/studio/:scanId)
  // ==========================================

  loadScanPreview(): void {
    const id = this.scanId();
    if (!id) return;

    this.loading.set(true);
    this.error.set(null);
    this.conflictError.set(null);

    this.scansService.getScanPreview(id).subscribe({
      next: (preview) => {
        this.loading.set(false);
        this.scanPreview.set(preview);
        const cfg = preview.sceneConfig;
        this.expectedVersion.set(cfg?.version ?? 0);
        this.eyeHeightMeters.set(cfg?.eyeHeightMeters ?? 1.6);

        const initialDefault =
          cfg?.defaultSceneId ||
          preview.rooms?.[0]?.roomId ||
          '';
        this.defaultSceneId.set(initialDefault);

        const nextStates: Record<string, RoomStudioState> = {};
        const scenesByRoomId = new Map<string, SceneItemDto>();
        for (const s of cfg?.scenes || []) {
          scenesByRoomId.set(s.roomId, s);
        }

        for (const r of preview.rooms || []) {
          const existing = scenesByRoomId.get(r.roomId);
          const hsRaw = existing?.hotspots;
          let cropBounds: CropBoxBoundsTuple = [...DEFAULT_LEGACY_CROP];
          let floorTiltDegrees = 0;
          let links: SceneHotspotDto[] = [];

          if (Array.isArray(hsRaw)) {
            links = hsRaw;
          } else if (hsRaw && typeof hsRaw === 'object') {
            const payload = hsRaw as SceneItemHotspotsPayload;
            if (Array.isArray(payload.cropBounds) && payload.cropBounds.length === 6) {
              cropBounds = payload.cropBounds as CropBoxBoundsTuple;
            }
            if (typeof payload.floorTiltDegrees === 'number') {
              floorTiltDegrees = payload.floorTiltDegrees;
            }
            if (Array.isArray(payload.links)) {
              links = payload.links;
            }
          }

          nextStates[r.roomId] = {
            roomLabel: existing?.roomLabel || r.roomLabel || r.roomId,
            sortOrder: existing?.sortOrder ?? r.sortOrder ?? 0,
            cropBounds,
            floorTiltDegrees,
            cameraPosition: existing?.cameraPosition ?? undefined,
            cameraTarget: existing?.cameraTarget ?? undefined,
            links
          };
        }

        this.roomStates.set(nextStates);
        this.isDirty.set(false);

        if (preview.rooms && preview.rooms.length > 0) {
          const initialRoom = nextStates[initialDefault] ? initialDefault : preview.rooms[0].roomId;
          this.activeRoomId.set(initialRoom);
          this.applyRoomConfigToSliders(initialRoom);
          this.syncActiveRoomToEditor();
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(extractApiErrorMessage(err, 'فشل تحميل بيانات معاينة المسح ثلاثي الأبعاد.'));
      }
    });
  }

  selectRoom(roomId: string): void {
    if (this.activeRoomId() === roomId) return;
    this.persistCurrentRoomToConfig();
    this.activeRoomId.set(roomId);
    this.applyRoomConfigToSliders(roomId);
    this.syncActiveRoomToEditor();
  }

  private applyRoomConfigToSliders(roomId: string): void {
    const st = this.roomStates()[roomId];
    if (st) {
      this.cropMinX.set(st.cropBounds[0]);
      this.cropMaxX.set(st.cropBounds[1]);
      this.cropMinY.set(st.cropBounds[2]);
      this.cropMaxY.set(st.cropBounds[3]);
      this.cropMinZ.set(st.cropBounds[4]);
      this.cropMaxZ.set(st.cropBounds[5]);
      this.floorTilt.set(st.floorTiltDegrees);
      if (st.cameraPosition && st.cameraTarget) {
        this.spawnPose.set([...st.cameraPosition, ...st.cameraTarget]);
      } else {
        this.spawnPose.set(null);
      }
    } else {
      this.cropMinX.set(DEFAULT_LEGACY_CROP[0]);
      this.cropMaxX.set(DEFAULT_LEGACY_CROP[1]);
      this.cropMinY.set(DEFAULT_LEGACY_CROP[2]);
      this.cropMaxY.set(DEFAULT_LEGACY_CROP[3]);
      this.cropMinZ.set(DEFAULT_LEGACY_CROP[4]);
      this.cropMaxZ.set(DEFAULT_LEGACY_CROP[5]);
      this.floorTilt.set(0);
      this.spawnPose.set(null);
    }

    this.refreshHotspotTargetDefault();
  }

  private persistCurrentRoomToConfig(): void {
    const roomId = this.activeRoomId();
    if (!roomId) return;

    const current = { ...this.roomStates() };
    const existing = current[roomId];
    const room = this.scanPreview()?.rooms.find((r) => r.roomId === roomId);

    const pose = this.spawnPose();
    const cameraPosition = pose && pose.length >= 3 ? pose.slice(0, 3) : existing?.cameraPosition;
    const cameraTarget = pose && pose.length >= 6 ? pose.slice(3, 6) : existing?.cameraTarget;

    current[roomId] = {
      roomLabel: room?.roomLabel || existing?.roomLabel || roomId,
      sortOrder: room?.sortOrder ?? existing?.sortOrder ?? 0,
      cropBounds: [
        this.cropMinX(),
        this.cropMaxX(),
        this.cropMinY(),
        this.cropMaxY(),
        this.cropMinZ(),
        this.cropMaxZ()
      ],
      floorTiltDegrees: this.floorTilt(),
      cameraPosition,
      cameraTarget,
      links: existing?.links || []
    };

    this.roomStates.set(current);
  }

  private syncActiveRoomToEditor(): void {
    const roomId = this.activeRoomId();
    const preview = this.scanPreview();
    if (!roomId || !preview) return;

    const room = preview.rooms.find((r) => r.roomId === roomId);
    if (room && room.signedModelUrl) {
      this.sendToEditor('studio:loadSog', { signedModelUrl: room.signedModelUrl });
    }

    const bounds: CropBoxBoundsTuple = [
      this.cropMinX(),
      this.cropMaxX(),
      this.cropMinY(),
      this.cropMaxY(),
      this.cropMinZ(),
      this.cropMaxZ()
    ];
    this.sendToEditor('studio:setCropBox', { bounds });
    this.sendToEditor('studio:setFloorTilt', { degrees: this.floorTilt() });
  }

  onFloorTiltChange(): void {
    this.isDirty.set(true);
    this.sendToEditor('studio:setFloorTilt', { degrees: this.floorTilt() });
    this.persistCurrentRoomToConfig();
  }

  private addHotspotAtCoords(coords: [number, number, number]): void {
    const roomId = this.activeRoomId();
    const targetId = this.hotspotTargetRoomId();
    const targetRoom = this.scanPreview()?.rooms.find((r) => r.roomId === targetId);
    const targetName = targetRoom?.roomLabel || 'الغرفة الهدف';
    const title = this.hotspotTitle() || `الانتقال إلى ${targetName}`;

    const newHotspot: SceneHotspotDto = {
      id: 'hs_' + Math.random().toString(36).substring(2, 9),
      sourceRoomId: roomId,
      targetRoomId: targetId,
      title,
      position: coords
    };

    const current = { ...this.roomStates() };
    const st = current[roomId];
    if (st) {
      current[roomId] = { ...st, links: [...st.links, newHotspot] };
      this.roomStates.set(current);
      this.isDirty.set(true);
    }

    this.isPlacingHotspot.set(false);
    this.hotspotTitle.set('');
  }

  removeHotspot(hotspotId: string): void {
    const roomId = this.activeRoomId();
    const current = { ...this.roomStates() };
    const st = current[roomId];
    if (st) {
      current[roomId] = { ...st, links: st.links.filter((h) => h.id !== hotspotId) };
      this.roomStates.set(current);
      this.isDirty.set(true);
    }
  }

  saveSceneConfig(): void {
    const id = this.scanId();
    if (!id) return;

    this.persistCurrentRoomToConfig();
    const states = this.roomStates();
    const scenes: SceneItemDto[] = Object.entries(states).map(([roomId, st]) => ({
      roomId,
      roomLabel: st.roomLabel,
      sortOrder: st.sortOrder,
      cameraPosition: st.cameraPosition ?? null,
      cameraTarget: st.cameraTarget ?? null,
      hotspots: {
        cropBounds: st.cropBounds,
        floorTiltDegrees: st.floorTiltDegrees,
        links: st.links
      }
    }));

    if (scenes.length === 0) {
      this.error.set('لا توجد غرف متاحة لحفظ إعدادات المشهد.');
      return;
    }

    const defaultId = this.defaultSceneId() || this.activeRoomId() || scenes[0].roomId;

    this.saving.set(true);
    this.saveSuccess.set(false);
    this.conflictError.set(null);
    this.error.set(null);

    this.scansService
      .updateSceneConfig(id, {
        expectedVersion: this.expectedVersion(),
        defaultSceneId: defaultId,
        eyeHeightMeters: Math.min(3.0, Math.max(0.5, this.eyeHeightMeters() || 1.6)),
        scenes
      })
      .subscribe({
        next: (updatedConfig: SceneConfigurationDto) => {
          this.saving.set(false);
          this.saveSuccess.set(true);
          this.expectedVersion.set(updatedConfig.version);
          this.isDirty.set(false);
          this.triggerSaveSuccessToast();
        },
        error: (err) => {
          this.saving.set(false);
          if (err.status === 409) {
            this.conflictError.set(
              'تم تعديل هذا المشهد بواسطة مستخدم آخر. الإصدار المتوقع لم يعد متطابقاً مع قاعدة البيانات.'
            );
          } else {
            this.error.set(extractApiErrorMessage(err, 'فشل حفظ إعدادات المشهد.'));
            this.autoClearError();
          }
        }
      });
  }

  reloadLatestVersion(): void {
    this.conflictError.set(null);
    this.lastConflictVersion = null;
    if (this.studioMode() === 'assembly') {
      this.loadAssemblyStudio();
    } else {
      this.loadScanPreview();
    }
  }

  formatTriangles(count: number): string {
    if (count >= 1_000_000) {
      return `${(count / 1_000_000).toFixed(2)}M`;
    }
    if (count >= 1_000) {
      return `${Math.round(count / 1_000)}K`;
    }
    return String(count);
  }

  getTargetLabelByInstanceId(instanceId: string): string {
    return this.assembledRoomsMap().get(instanceId)?.displayLabel || instanceId;
  }

  private triggerSaveSuccessToast(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.saveSuccess.set(false), 3000);
  }

  private triggerSpawnSavedToast(): void {
    this.spawnSavedToast.set(true);
    if (this.spawnTimer) clearTimeout(this.spawnTimer);
    this.spawnTimer = setTimeout(() => this.spawnSavedToast.set(false), 2500);
  }

  private autoClearError(): void {
    if (this.errorTimer) clearTimeout(this.errorTimer);
    this.errorTimer = setTimeout(() => {
      this.errorTimer = null;
      this.error.set(null);
    }, 5000);
  }

  private sendToEditor(type: string, payload?: unknown): void {
    const iframe = this.editorFrame?.nativeElement;
    if (iframe && iframe.contentWindow) {
      iframe.contentWindow.postMessage({ type, payload }, API_CONFIG.studioBaseUrl);
    }
  }

  private sendToEditorWithResponse<T>(
    type: string,
    payload?: unknown,
    timeoutMs = 10000
  ): Promise<T> {
    const iframe = this.editorFrame?.nativeElement;
    if (!iframe || !iframe.contentWindow) {
      return Promise.reject(new Error('نافذة المحرر ثلاثي الأبعاد غير جاهزة'));
    }

    const id = `req_${++this.bridgeRequestSeq}`;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingBridgeRequests.delete(id);
        reject(new Error(`انتهت مهلة استجابة المحرر للأمر ${type}`));
      }, timeoutMs);

      this.pendingBridgeRequests.set(id, { resolve, reject, timer });
      iframe.contentWindow!.postMessage({ type, id, payload }, API_CONFIG.studioBaseUrl);
    });
  }

  private handleWindowMessage = (event: MessageEvent): void => {
    const data = event.data;
    if (!event.source || !data || typeof data !== 'object' || Array.isArray(data) ||
        typeof data.type !== 'string') return;
    const viewer = this.viewerFrame?.nativeElement.contentWindow;
    if (viewer && event.source === viewer && event.origin === API_CONFIG.viewerBaseUrl) {
      if (data.type !== 'REALESTATE3D_REQUEST_TOKEN' || Object.keys(data).length !== 1) return;
      const token = this.auth.getAccessToken();
      if (token) viewer.postMessage({ type: 'REALESTATE3D_AUTH_TOKEN', token }, API_CONFIG.viewerBaseUrl);
      return;
    }
    if (event.origin !== API_CONFIG.studioBaseUrl || event.source !== this.editorFrame?.nativeElement.contentWindow ||
        (data.payload !== undefined && (!data.payload || typeof data.payload !== 'object' || Array.isArray(data.payload)))) return;
    const vector = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

    switch (data.type) {
      case 'studio:response': {
        const reqId = data.id;
        if (typeof reqId === 'string') {
          const pending = this.pendingBridgeRequests.get(reqId);
          if (pending) {
            clearTimeout(pending.timer);
            this.pendingBridgeRequests.delete(reqId);
            if (typeof data.error === 'string' && data.error) {
              pending.reject(new Error(data.error));
            } else {
              pending.resolve(data.data);
            }
          }
        }
        break;
      }

      case 'studio:ready':
        this.lastSentHotspotsSignature = null;
        this.editorReady.set(true);
        this.hotspotSyncRevision.update((v) => v + 1);
        if (this.studioMode() === 'assembly' && this.assemblyStudio()) {
          this.syncAssemblyToEditor();
        } else if (this.studioMode() === 'legacy') {
          this.syncActiveRoomToEditor();
        }
        break;

      case 'studio:assemblyLoadProgress': {
        const loaded = data.loaded ?? data.payload?.loaded;
        const total = data.total ?? data.payload?.total;
        if (!Number.isInteger(total) || !Number.isInteger(loaded) || loaded < 0 || loaded > total) return;
        if (total > 0) {
          this.assemblyLoadProgress.set({ loaded, total });
        }
        break;
      }

      case 'studio:assemblyLoaded': {
        const totalTriangles = data.totalTriangles ?? data.payload?.totalTriangles;
        if (typeof totalTriangles === 'number' && Number.isFinite(totalTriangles)) {
          this.editorTotalTriangles.set(totalTriangles);
        }
        const roomDimensions = data.roomDimensions ?? data.payload?.roomDimensions;
        if (roomDimensions && typeof roomDimensions === 'object' && !Array.isArray(roomDimensions)) {
          this.applyInboundRoomDimensionsMap(roomDimensions as Record<string, unknown>);
        }
        this.assemblyLoadProgress.set(null);
        break;
      }

      case 'studio:roomDimensionsChanged': {
        const instanceId = data.instanceId ?? data.payload?.instanceId;
        const dimensions = data.dimensions ?? data.payload?.dimensions;
        if (this.studioMode() === 'assembly' && typeof instanceId === 'string') {
          this.applyInboundRoomDimensions(instanceId, dimensions);
        }
        break;
      }

      case 'studio:topDownModeChanged': {
        const enabled = data.enabled ?? data.payload?.enabled;
        if (typeof enabled === 'boolean') {
          this.topDownMode.set(enabled);
        }
        break;
      }

      case 'studio:roomSelected': {
        const instanceId = data.instanceId ?? data.payload?.instanceId;
        if (
          this.studioMode() === 'assembly' &&
          typeof instanceId === 'string' &&
          this.assembledRoomsMap().has(instanceId)
        ) {
          this.selectedFurnitureId.set(null);
          this.activeInstanceId.set(instanceId);
          this.applyAssemblyCropSliders(this.assembledRoomsMap().get(instanceId) ?? null);
          this.refreshHotspotTargetDefault();
        }
        break;
      }

      case 'studio:roomTransformChanged': {
        const instanceId = data.instanceId ?? data.payload?.instanceId;
        const transform = data.transform ?? data.payload?.transform;
        const isFinal = Boolean(data.isFinal ?? data.payload?.isFinal ?? true);
        const dimensions = parseDimensionsPayload(data.dimensions ?? data.payload?.dimensions);
        const validScaleAxes =
          transform?.scaleAxes === undefined ||
          transform?.scaleAxes === null ||
          sanitizeScaleAxes(transform.scaleAxes) !== null;
        if (
          this.studioMode() === 'assembly' &&
          typeof instanceId === 'string' &&
          transform &&
          vector(transform.position) && vector(transform.rotationEulerDeg) &&
          Number.isFinite(transform.scale) && transform.scale > 0 &&
          validScaleAxes &&
          typeof (data.isFinal ?? data.payload?.isFinal ?? true) === 'boolean'
        ) {
          this.applyInboundRoomTransform(instanceId, transform, isFinal, dimensions);
        }
        break;
      }

      case 'studio:splatPicked': {
        const coords = data.coords ?? data.payload?.coords;
        if (vector(coords) && this.isPlacingHotspot()) {
          if (this.studioMode() === 'assembly') {
            const pickedInstanceId = data.instanceId ?? data.payload?.instanceId ?? null;
            this.addAssemblyHotspotAtCoords(coords, pickedInstanceId);
          } else {
            this.addHotspotAtCoords(coords);
          }
        }
        break;
      }

      case 'studio:spawnPoseCaptured': {
        const rawPose = data.pose ?? data.payload?.pose;
        if (!rawPose || !vector(rawPose.position) || !vector(rawPose.target) ||
            !Number.isFinite(rawPose.fov) || !Array.isArray(rawPose.pose) ||
            rawPose.pose.length !== 7 || !rawPose.pose.every(Number.isFinite)) break;

        if (this.studioMode() === 'assembly') {
          const targetInstanceId =
            (data.instanceId ?? data.payload?.instanceId) || this.activeInstanceId();
          const room = this.assembledRoomsMap().get(targetInstanceId);
          if (!room) break;

          const poseArr: number[] | undefined = Array.isArray(rawPose.pose)
            ? rawPose.pose
            : Array.isArray(rawPose)
              ? rawPose
              : undefined;

          const position: [number, number, number] =
            Array.isArray(rawPose.position) && rawPose.position.length === 3
              ? [Number(rawPose.position[0]), Number(rawPose.position[1]), Number(rawPose.position[2])]
              : poseArr && poseArr.length >= 3
                ? [Number(poseArr[0]), Number(poseArr[1]), Number(poseArr[2])]
                : [0, 1.6, 0];

          const target: [number, number, number] =
            Array.isArray(rawPose.target) && rawPose.target.length === 3
              ? [Number(rawPose.target[0]), Number(rawPose.target[1]), Number(rawPose.target[2])]
              : poseArr && poseArr.length >= 6
                ? [Number(poseArr[3]), Number(poseArr[4]), Number(poseArr[5])]
                : [0, 1.5, -1];

          const fov =
            typeof rawPose.fov === 'number' && Number.isFinite(rawPose.fov)
              ? rawPose.fov
              : poseArr && poseArr.length >= 7
                ? Number(poseArr[6])
                : 60;

          const nextMap = new Map(this.assembledRoomsMap());
          nextMap.set(targetInstanceId, {
            ...room,
            spawnPose: { position, target, fov }
          });
          this.assembledRoomsMap.set(nextMap);
          this.isDirty.set(true);
          this.triggerSpawnSavedToast();
        } else {
          const pose = rawPose.pose || rawPose.position;
          this.spawnPose.set(pose);
          this.persistCurrentRoomToConfig();
          this.isDirty.set(true);
          this.triggerSpawnSavedToast();
        }
        break;
      }

      case 'studio:cropBoxChanged':
        if (
          this.studioMode() === 'legacy' &&
          data.bounds &&
          Array.isArray(data.bounds) &&
          data.bounds.length === 6 && data.bounds.every(Number.isFinite)
        ) {
          const current = [
            this.cropMinX(),
            this.cropMaxX(),
            this.cropMinY(),
            this.cropMaxY(),
            this.cropMinZ(),
            this.cropMaxZ()
          ];
          if (data.bounds.every((v: number, idx: number) => v === current[idx])) {
            break;
          }
          this.cropMinX.set(data.bounds[0]);
          this.cropMaxX.set(data.bounds[1]);
          this.cropMinY.set(data.bounds[2]);
          this.cropMaxY.set(data.bounds[3]);
          this.cropMinZ.set(data.bounds[4]);
          this.cropMaxZ.set(data.bounds[5]);
          this.persistCurrentRoomToConfig();
          this.isDirty.set(true);
        }
        break;

      case 'studio:floorTiltChanged':
        if (this.studioMode() === 'legacy' && Number.isFinite(data.degrees)) {
          this.floorTilt.set(data.degrees);
          this.persistCurrentRoomToConfig();
          this.isDirty.set(true);
        }
        break;

      case 'studio:furnitureLoaded': {
        const instanceId = data.instanceId ?? data.payload?.instanceId;
        const transform = data.transform ?? data.payload?.transform;
        if (
          this.studioMode() === 'assembly' &&
          typeof instanceId === 'string' &&
          transform &&
          vector(transform.position) &&
          vector(transform.rotationEulerDeg) &&
          Number.isFinite(transform.scale) &&
          transform.scale > 0
        ) {
          const nextTransform = cloneTransform({
            ...transform,
            scale: clampFurnitureScale(transform.scale),
            scaleAxes: null
          });
          this.stagedFurniture.update((list) =>
            list.map((item) =>
              item.instanceId === instanceId ? { ...item, transform: nextTransform } : item
            )
          );
        }
        break;
      }

      case 'studio:furnitureLoadError': {
        const message = data.message ?? data.payload?.message;
        if (this.studioMode() === 'assembly' && typeof message === 'string' && message.trim()) {
          this.error.set(message);
          this.autoClearError();
        }
        break;
      }

      case 'studio:furnitureSelected': {
        const instanceId = data.instanceId ?? data.payload?.instanceId ?? null;
        const roomInstanceId = data.roomInstanceId ?? data.payload?.roomInstanceId;
        if (this.studioMode() === 'assembly') {
          this.selectedFurnitureId.set(typeof instanceId === 'string' ? instanceId : null);
          if (typeof roomInstanceId === 'string' && this.assembledRoomsMap().has(roomInstanceId)) {
            this.activeInstanceId.set(roomInstanceId);
          }
        }
        break;
      }

      case 'studio:furnitureTransformChanged': {
        const instanceId = data.instanceId ?? data.payload?.instanceId;
        const transform = data.transform ?? data.payload?.transform;
        const floorLocked = data.floorLocked ?? data.payload?.floorLocked;
        if (
          this.studioMode() === 'assembly' &&
          typeof instanceId === 'string' &&
          transform &&
          vector(transform.position) &&
          vector(transform.rotationEulerDeg) &&
          Number.isFinite(transform.scale) &&
          transform.scale > 0
        ) {
          const nextTransform = cloneTransform({
            ...transform,
            scale: clampFurnitureScale(transform.scale),
            scaleAxes: null
          });
          this.stagedFurniture.update((list) =>
            list.map((item) =>
              item.instanceId === instanceId ? { ...item, transform: nextTransform } : item
            )
          );
          if (typeof floorLocked === 'boolean') {
            this.furnitureFloorLockedMap.update((map) => ({ ...map, [instanceId]: floorLocked }));
          }
          this.isDirty.set(true);
        }
        break;
      }
    }
  };
}
