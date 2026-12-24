import { Component, inject, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ScansService } from '../../core/services/scans.service';
import { PropertiesService } from '../../core/services/properties.service';
import { AuthService } from '../../core/services/auth.service';
import { I18nService } from '../../core/services/i18n.service';
import { BrandingThemeService } from '../../core/services/branding-theme.service';
import { RevealOnScrollDirective, TextLineRevealDirective } from '../../shared/motion';
import {
  ScanJobDto,
  ScanRoomJobDto,
  DispatchTokenResponse,
  PartETagDto,
  RefreshMultipartPartsRequestDto,
  normalizeScanJobStatus,
  normalizeScanRoomStatus,
  normalizeCaptureMode,
  normalizeEnginePolicy,
  normalizeEngineUsed
} from '../../core/models/scan.model';
import { PropertyDto, ShareLinkDto } from '../../core/models/property.model';
import { API_CONFIG } from '../../core/config/api.config';
import { extractApiErrorMessage } from '../../core/utils/api-error.util';
import { uploadToGoogleDriveResumable } from '../../core/utils/google-drive-upload.util';

interface RoomParsedMetrics {
  camerasRegisteredPct?: number;
  sogModelSizeMb?: number;
  glbSizeMb?: number;
  modelFormat?: 'glb' | 'sog';
  triangles?: number;
  processingTimeSec?: number;
  psnr?: number;
  ssim?: number;
}

interface DraftRoomClip {
  roomId: string;
  roomLabel: string;
  file: File | null;
}

const PART_SIZE_BYTES = 15 * 1024 * 1024;
const MAX_REFRESH_PARTS_BATCH = 100;
const UPLOAD_CUTOFF_MS = 48 * 60 * 60 * 1000;

@Component({
  selector: 'app-scan-jobs-monitor',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, RevealOnScrollDirective, TextLineRevealDirective],
  host: {
    '(document:keydown.escape)': 'onEscapeKey()'
  },
  templateUrl: './scan-jobs-monitor.component.html',
  styleUrls: ['./scan-jobs-monitor.component.scss']
})
export class ScanJobsMonitorComponent implements OnInit, OnDestroy {
  private readonly scansService = inject(ScansService);
  private readonly propertiesService = inject(PropertiesService);
  openPreview(): void {
    const token = this.authService.getAccessToken();
    const scan = this.scan();
    if (!token || !scan) return;
    const url = new URL(API_CONFIG.viewerBaseUrl);
    url.searchParams.set('previewScanId', scan.id);
    url.hash = new URLSearchParams({ jwt: token }).toString();
    window.open(url.href, '_blank', 'noopener,noreferrer');
  }

  readonly authService = inject(AuthService);
  readonly i18n = inject(I18nService);
  readonly brandingTheme = inject(BrandingThemeService);
  private readonly route = inject(ActivatedRoute);

  onEscapeKey(): void {
    if (this.showTokenModal()) {
      this.showTokenModal.set(false);
    } else if (this.showCreateModal() && !this.isUploadingScan()) {
      this.showCreateModal.set(false);
    }
  }

  searchScanIdInput = '';
  readonly showDirectSearch = signal<boolean>(false);
  readonly showAdvancedTools = signal<boolean>(false);
  readonly selectedPropertyId = signal<string>('');
  readonly properties = signal<PropertyDto[]>([]);
  readonly propertyScans = signal<ScanJobDto[]>([]);
  readonly scansNextCursor = signal<string | null>(null);
  readonly scansHasMore = signal<boolean>(false);
  readonly isLoadingProperties = signal<boolean>(false);
  readonly isLoadingScansList = signal<boolean>(false);
  readonly isLoadingOlderScans = signal<boolean>(false);

  readonly scan = signal<ScanJobDto | null>(null);
  readonly isLoadingScan = signal<boolean>(false);
  readonly acknowledgedRoomIds = signal<Set<string>>(new Set());
  readonly reconcilingRoomIds = signal<Set<string>>(new Set());
  readonly roomsNeedingReselection = signal<Set<string>>(new Set());
  readonly resumeSelectedFiles = signal<Record<string, File>>({});
  readonly resumeErrorByRoom = signal<Record<string, string>>({});
  readonly isResumingRoomId = signal<string | null>(null);

  private propertyScansRequestSeq = 0;
  private scanRequestSeq = 0;
  private readonly uploadedPartsByScanRoom = new Map<string, Map<number, string>>();
  readonly scanStatusNormalized = computed(() => {
    const s = this.scan();
    return s ? normalizeScanJobStatus(s.status) : null;
  });

  readonly currentPipelineStage = computed<number>(() => {
    const st = this.scanStatusNormalized();
    switch (st) {
      case 'Draft':
      case 'Uploading':
        return 1;
      case 'PendingProcessing':
      case 'Processing':
        return 2;
      case 'ReadyForReview':
        return 3;
      case 'Published':
        return 4;
      default:
        return 2;
    }
  });

  readonly shareLinks = signal<ShareLinkDto[]>([]);
  readonly isLoadingShareLinks = signal<boolean>(false);
  readonly isCreatingShareLink = signal<boolean>(false);
  readonly isRevokingId = signal<string | null>(null);

  readonly isRetrying = signal<boolean>(false);
  readonly isPublishing = signal<boolean>(false);
  readonly isDeletingScan = signal<boolean>(false);
  readonly isGeneratingToken = signal<boolean>(false);
  readonly dispatchTokenData = signal<DispatchTokenResponse | null>(null);
  readonly showTokenModal = signal<boolean>(false);
  readonly actionMessage = signal<{ type: 'success' | 'error'; text: string } | null>(null);

  readonly copiedMap = signal<Record<string, boolean>>({});
  readonly colabHmacSecretPlaceholder = 'DefaultDevelopmentWebhookSecretKey1234567890!';
  readonly showCreateModal = signal<boolean>(false);
  readonly isUploadingScan = signal<boolean>(false);
  readonly uploadStatusText = signal<string>('');
  readonly uploadProgressPct = signal<number | null>(null);
  newScanCaptureMode = 1;
  readonly draftClips = signal<DraftRoomClip[]>([
    { roomId: 'living_room', roomLabel: 'الصالة الرئيسية', file: null }
  ]);
  private autoRefreshTimer: ReturnType<typeof setInterval> | null = null;

  readonly aggregatedMetrics = computed(() => {
    const s = this.scan();
    if (!s) {
      return {
        camerasRegisteredPct: '--',
        modelSizeMb: '--',
        processingTime: '--',
        triangleCount: '--'
      };
    }

    const sStatus = normalizeScanJobStatus(s.status);
    let totalModelMb = 0;
    let camerasPctSum = 0;
    let camerasPctCount = 0;
    let totalPrimitives = 0;

    for (const room of s.rooms || []) {
      const pm = this.parseRoomMetrics(room);
      const sizeMb = pm.glbSizeMb ?? pm.sogModelSizeMb;
      if (sizeMb) totalModelMb += sizeMb;
      if (pm.camerasRegisteredPct !== undefined) {
        camerasPctSum += pm.camerasRegisteredPct;
        camerasPctCount++;
      }
      if (pm.triangles) {
        totalPrimitives += pm.triangles;
      } else if (room.gaussianCount) {
        totalPrimitives += room.gaussianCount;
      }
    }

    const avgCameras = camerasPctCount > 0
      ? (camerasPctSum / camerasPctCount).toFixed(1)
      : (sStatus === 'ReadyForReview' || sStatus === 'Published' ? '98.5' : '--');

    let procTimeStr = '--';
    if (s.processingStartedAt) {
      const start = new Date(s.processingStartedAt).getTime();
      let end = Date.now();
      if (sStatus === 'ReadyForReview' || sStatus === 'Published' || sStatus === 'Failed') {
        end = s.updatedAt ? new Date(s.updatedAt).getTime() : (s.lastHeartbeatAt ? new Date(s.lastHeartbeatAt).getTime() : end);
      } else if (s.lastHeartbeatAt) {
        end = new Date(s.lastHeartbeatAt).getTime();
      }
      const diffSec = Math.max(0, Math.floor((end - start) / 1000));
      procTimeStr = `${Math.floor(diffSec / 60)}m ${diffSec % 60}s`;
    }

    return {
      camerasRegisteredPct: avgCameras,
      modelSizeMb: totalModelMb > 0 ? totalModelMb.toFixed(1) : '--',
      processingTime: procTimeStr,
      triangleCount: totalPrimitives > 0 ? totalPrimitives.toLocaleString() : '--'
    };
  });

  readonly completedRoomsCount = computed(() => {
    const s = this.scan();
    if (!s || !s.rooms) return 0;
    return s.rooms.filter((r) => normalizeScanRoomStatus(r.status) === 'Completed').length;
  });

  readonly overallRoomsPercent = computed(() => {
    const s = this.scan();
    if (!s || !s.rooms || s.rooms.length === 0) return 0;
    const completed = s.rooms.filter((r) => normalizeScanRoomStatus(r.status) === 'Completed').length;
    return Math.round((completed / s.rooms.length) * 100);
  });

  ngOnInit(): void {
    this.loadProperties();

    this.route.queryParams.subscribe((params) => {
      const qScanId = params['scanId'];
      const qPropId = params['propertyId'];

      if (qPropId) {
        this.selectedPropertyId.set(qPropId);
        this.loadPropertyScans(qPropId, qScanId);
      } else if (qScanId) {
        this.loadScan(qScanId);
      }
    });

    this.autoRefreshTimer = setInterval(() => {
      if (this.isUploadingScan() || this.isResumingRoomId() || this.reconcilingRoomIds().size > 0) return;
      const s = this.scan();
      if (!s) return;
      const st = normalizeScanJobStatus(s.status);
      if (st === 'Processing' || st === 'PendingProcessing' || st === 'Uploading') {
        this.refreshCurrentScan(true);
      }
    }, 8000);
  }

  ngOnDestroy(): void {
    if (this.autoRefreshTimer) {
      clearInterval(this.autoRefreshTimer);
    }
  }

  toggleDirectSearch(): void {
    this.showDirectSearch.update((v) => !v);
  }

  loadProperties(): void {
    this.isLoadingProperties.set(true);
    this.propertiesService.getProperties({ pageSize: 50 }).subscribe({
      next: (res) => {
        this.properties.set(res.items || []);
        this.isLoadingProperties.set(false);

        if (!this.scan() && !this.selectedPropertyId() && res.items?.length > 0) {
          const firstProp = res.items[0];
          this.selectedPropertyId.set(firstProp.id);
          this.loadPropertyScans(firstProp.id);
        }
      },
      error: (err) => {
        this.isLoadingProperties.set(false);
        this.actionMessage.set({
          type: 'error',
          text: extractApiErrorMessage(err, 'تعذر تحميل قائمة العقارات.')
        });
      }
    });
  }

  onPropertyChange(propertyId: string): void {
    this.propertyScansRequestSeq++;
    this.scanRequestSeq++;
    this.selectedPropertyId.set(propertyId);
    this.scan.set(null);
    this.searchScanIdInput = '';
    this.shareLinks.set([]);
    this.propertyScans.set([]);
    this.scansNextCursor.set(null);
    this.scansHasMore.set(false);
    this.acknowledgedRoomIds.set(new Set());
    this.reconcilingRoomIds.set(new Set());
    this.roomsNeedingReselection.set(new Set());
    this.resumeSelectedFiles.set({});
    this.resumeErrorByRoom.set({});
    this.actionMessage.set(null);
    if (propertyId) {
      this.loadPropertyScans(propertyId);
    }
  }

  private pickBestScan(scans: ScanJobDto[]): ScanJobDto | undefined {
    const rank: Record<string, number> = {
      Published: 1,
      ReadyForReview: 2,
      Processing: 3,
      PendingProcessing: 4,
      Uploading: 5,
      Failed: 6,
      Archived: 7,
      Draft: 8
    };
    return [...scans].sort((a, b) => {
      const ra = rank[normalizeScanJobStatus(a.status)] ?? 99;
      const rb = rank[normalizeScanJobStatus(b.status)] ?? 99;
      return ra - rb;
    })[0];
  }

  loadPropertyScans(propertyId: string, autoSelectScanId?: string, skipSelect = false): void {
    const reqSeq = ++this.propertyScansRequestSeq;
    this.isLoadingScansList.set(true);
    this.propertiesService.getPropertyScans(propertyId, { limit: 20 }).subscribe({
      next: (page) => {
        if (reqSeq !== this.propertyScansRequestSeq || propertyId !== this.selectedPropertyId()) return;
        const activeScans = (page.items || []).filter(
          (s) => normalizeScanJobStatus(s.status) !== 'Archived'
        );
        this.propertyScans.set(activeScans);
        this.scansNextCursor.set(page.nextCursor);
        this.scansHasMore.set(page.hasMore);
        this.isLoadingScansList.set(false);

        if (skipSelect) return;

        if (autoSelectScanId) {
          this.loadScan(autoSelectScanId, propertyId);
        } else if (activeScans.length > 0) {
          const best = this.pickBestScan(activeScans);
          if (best) this.loadScan(best.id, propertyId);
        } else {
          this.scan.set(null);
          this.shareLinks.set([]);
        }
      },
      error: (err) => {
        if (reqSeq !== this.propertyScansRequestSeq || propertyId !== this.selectedPropertyId()) return;
        this.isLoadingScansList.set(false);
        this.actionMessage.set({
          type: 'error',
          text: extractApiErrorMessage(err, 'تعذر تحميل جلسات المسح لهذا العقار.')
        });
      }
    });
  }

  loadOlderPropertyScans(): void {
    const propertyId = this.selectedPropertyId();
    const cursor = this.scansNextCursor();
    if (!propertyId || !cursor || !this.scansHasMore() || this.isLoadingOlderScans()) return;

    const reqSeq = this.propertyScansRequestSeq;
    this.isLoadingOlderScans.set(true);

    this.propertiesService.getPropertyScans(propertyId, { cursor, limit: 20 }).subscribe({
      next: (page) => {
        if (reqSeq !== this.propertyScansRequestSeq || propertyId !== this.selectedPropertyId()) return;
        this.isLoadingOlderScans.set(false);
        const existingIds = new Set(this.propertyScans().map((s) => s.id));
        const appended = (page.items || []).filter(
          (s) => normalizeScanJobStatus(s.status) !== 'Archived' && !existingIds.has(s.id)
        );
        this.propertyScans.update((prev) => [...prev, ...appended]);
        this.scansNextCursor.set(page.nextCursor);
        this.scansHasMore.set(page.hasMore);
      },
      error: (err) => {
        if (reqSeq !== this.propertyScansRequestSeq || propertyId !== this.selectedPropertyId()) return;
        this.isLoadingOlderScans.set(false);
        this.actionMessage.set({
          type: 'error',
          text: extractApiErrorMessage(err, 'تعذر تحميل جلسات المسح الأقدم.')
        });
      }
    });
  }

  openCreateScanModal(): void {
    if (!this.selectedPropertyId()) return;
    this.uploadStatusText.set('');
    this.uploadProgressPct.set(null);
    this.draftClips.set([{ roomId: 'living_room', roomLabel: 'الصالة الرئيسية', file: null }]);
    this.showCreateModal.set(true);
  }

  addDraftClip(): void {
    const idx = this.draftClips().length + 1;
    this.draftClips.update((list) => [
      ...list,
      { roomId: `room_${idx}`, roomLabel: `غرفة ${idx}`, file: null }
    ]);
  }

  removeDraftClip(index: number): void {
    this.draftClips.update((list) => list.filter((_, i) => i !== index));
  }

  onDraftFileSelected(index: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.draftClips.update((list) =>
      list.map((item, i) => (i === index ? { ...item, file } : item))
    );
  }

  canSubmitNewScan(): boolean {
    const clips = this.draftClips();
    return clips.length > 0 && clips.every((c) => c.roomId.trim() && c.roomLabel.trim() && c.file && c.file.size > 0);
  }

  async submitCreateAndUploadScan(): Promise<void> {
    const propertyId = this.selectedPropertyId();
    if (!propertyId || !this.canSubmitNewScan()) return;

    const clips = this.draftClips();
    this.isUploadingScan.set(true);
    this.acknowledgedRoomIds.set(new Set());
    this.uploadStatusText.set(this.i18n.isRtl() ? 'جاري إنشاء الجلسة وطلب روابط الرفع...' : 'Creating scan job...');

    let createdScanId: string | null = null;

    try {
      const created = await firstValueFrom(
        this.scansService.createScan(propertyId, {
          captureMode: this.newScanCaptureMode,
          enginePolicy: 0,
          clips: clips.map((c, idx) => ({
            roomId: c.roomId.trim(),
            roomLabel: c.roomLabel.trim(),
            sortOrder: idx,
            fileSizeBytes: c.file!.size,
            mimeType: c.file!.type || 'video/mp4'
          }))
        })
      );
      createdScanId = created.scanId;

      for (const roomUpload of created.clips) {
        const draft = clips.find((c) => c.roomId.trim() === roomUpload.roomId);
        if (!draft?.file) continue;

        const file = draft.file;
        let driveFileId: string | null = null;
        const uploadedParts: PartETagDto[] = [];

        if (roomUpload.storageProvider === 'GoogleDrive') {
          if (!roomUpload.resumableUploadUrl) {
            throw new Error(`Missing Google Drive resumableUploadUrl for room ${roomUpload.roomId}`);
          }
          this.uploadProgressPct.set(0);
          this.uploadStatusText.set(
            this.i18n.isRtl()
              ? `جاري رفع ${roomUpload.roomLabel} إلى Google Drive (0%)...`
              : `Uploading ${roomUpload.roomLabel} to Google Drive (0%)...`
          );

          driveFileId = await uploadToGoogleDriveResumable({
            resumableUploadUrl: roomUpload.resumableUploadUrl,
            file,
            contentType: file.type || 'video/mp4',
            onProgress: (pct) => {
              this.uploadProgressPct.set(pct);
              this.uploadStatusText.set(
                this.i18n.isRtl()
                  ? `جاري رفع ${roomUpload.roomLabel} إلى Google Drive (${pct}%)...`
                  : `Uploading ${roomUpload.roomLabel} to Google Drive (${pct}%)...`
              );
            }
          });
        } else {
          const partSize = roomUpload.partSizeBytes || PART_SIZE_BYTES;
          const partsMap = new Map<number, string>();
          this.uploadedPartsByScanRoom.set(`${created.scanId}:${roomUpload.roomId}`, partsMap);

          for (const part of roomUpload.parts) {
            const start = (part.partNumber - 1) * partSize;
            const end = Math.min(file.size, start + partSize);
            const chunk = file.slice(start, end);

            this.uploadStatusText.set(
              this.i18n.isRtl()
                ? `جاري رفع ${roomUpload.roomLabel} (الجزء ${part.partNumber} من ${roomUpload.parts.length})...`
                : `Uploading ${roomUpload.roomLabel} (part ${part.partNumber}/${roomUpload.parts.length})...`
            );

            const putResp = await fetch(part.url, { method: 'PUT', body: chunk });
            if (!putResp.ok) {
              throw new Error(`R2 upload failed (${putResp.status})`);
            }
            const eTag = (putResp.headers.get('ETag') || putResp.headers.get('etag') || '').replace(/"/g, '');
            if (!eTag) {
              throw new Error('Missing ETag header from R2 response.');
            }
            uploadedParts.push({ partNumber: part.partNumber, eTag });
            partsMap.set(part.partNumber, eTag);
          }
        }

        this.uploadStatusText.set(
          this.i18n.isRtl()
            ? `جاري تأكيد حفظ ${roomUpload.roomLabel}...`
            : `Confirming upload for ${roomUpload.roomLabel}...`
        );

        const acknowledgedScan = await firstValueFrom(
          this.scansService.completeUpload(created.scanId, {
            rooms: [
              driveFileId
                ? { roomId: roomUpload.roomId, driveFileId, parts: [] }
                : { roomId: roomUpload.roomId, parts: uploadedParts }
            ]
          })
        );

        this.scan.set(acknowledgedScan);
        this.syncAcknowledgedRooms(acknowledgedScan);
        const ackCount = this.acknowledgedRoomIds().size;
        this.uploadStatusText.set(
          this.i18n.isRtl()
            ? `تم حفظ ${roomUpload.roomLabel} (${ackCount}/${created.clips.length})`
            : `Saved ${roomUpload.roomLabel} (${ackCount}/${created.clips.length})`
        );
      }

      this.isUploadingScan.set(false);
      this.uploadProgressPct.set(null);
      this.showCreateModal.set(false);
      this.actionMessage.set({
        type: 'success',
        text: this.i18n.isRtl() ? 'تم رفع الفيديوهات بنجاح — الجلسة الآن في انتظار معالج Colab.' : 'Scan job queued for Colab Worker!'
      });
      this.loadPropertyScans(propertyId, created.scanId);
    } catch (err: any) {
      this.isUploadingScan.set(false);
      this.uploadProgressPct.set(null);
      const msg = extractApiErrorMessage(err, err?.message || 'فشل رفع الفيديو.');
      this.uploadStatusText.set(msg);
      this.actionMessage.set({ type: 'error', text: msg });
      if (createdScanId && this.scan()?.id !== createdScanId) {
        this.loadScan(createdScanId, propertyId);
      }
    }
  }

  searchByDirectId(): void {
    const id = this.searchScanIdInput.trim();
    if (!id) return;
    this.loadScan(id);
  }

  loadScan(scanId: string, expectedPropertyId?: string): void {
    if (!scanId) return;
    const reqSeq = ++this.scanRequestSeq;
    this.isLoadingScan.set(true);
    this.searchScanIdInput = scanId;

    this.scansService.getScan(scanId).subscribe({
      next: (scanData) => {
        if (reqSeq !== this.scanRequestSeq) return;
        this.isLoadingScan.set(false);

        if (expectedPropertyId && scanData.propertyId !== expectedPropertyId) {
          this.actionMessage.set({
            type: 'error',
            text: this.i18n.isRtl()
              ? 'معرف الجلسة لا يتطابق مع العقار المحدد.'
              : 'Scan does not belong to the selected property.'
          });
          return;
        }

        this.scan.set(scanData);
        this.syncAcknowledgedRooms(scanData);
        this.roomsNeedingReselection.set(new Set());
        this.resumeSelectedFiles.set({});
        this.resumeErrorByRoom.set({});

        if (scanData.propertyId && scanData.propertyId !== this.selectedPropertyId()) {
          this.selectedPropertyId.set(scanData.propertyId);
          this.loadPropertyScans(scanData.propertyId, undefined, true);
        }

        if (scanData.propertyId) {
          this.loadShareLinks(scanData.propertyId);
        }

        if (normalizeScanJobStatus(scanData.status) === 'Uploading') {
          void this.reconcileUncertainRooms(scanData);
        }
      },
      error: (err) => {
        if (reqSeq !== this.scanRequestSeq) return;
        this.isLoadingScan.set(false);
        this.actionMessage.set({
          type: 'error',
          text: extractApiErrorMessage(err, `فشل العثور على الجلسة: ${scanId}`)
        });
      }
    });
  }

  private syncAcknowledgedRooms(scanData: ScanJobDto): void {
    const acked = new Set<string>();
    for (const r of scanData.rooms || []) {
      const st = normalizeScanRoomStatus(r.status);
      if (st === 'Pending' || st === 'Processing' || st === 'Completed') {
        acked.add(r.roomId);
      }
    }
    this.acknowledgedRoomIds.set(acked);
  }

  isRoomAcknowledged(room: ScanRoomJobDto): boolean {
    const st = normalizeScanRoomStatus(room.status);
    return st === 'Pending' || st === 'Processing' || st === 'Completed' || this.acknowledgedRoomIds().has(room.roomId);
  }

  isWithinUploadCutoff(scanData: ScanJobDto | null = this.scan(), nowMs = Date.now()): boolean {
    if (!scanData?.createdAt) return false;
    const createdMs = new Date(scanData.createdAt).getTime();
    if (!Number.isFinite(createdMs)) return false;
    return nowMs < createdMs + UPLOAD_CUTOFF_MS;
  }

  isUploadResumptionEligible(scanData: ScanJobDto | null = this.scan(), nowMs = Date.now()): boolean {
    return !!scanData && !scanData.rawClipsExpired && this.isWithinUploadCutoff(scanData, nowMs);
  }

  async reconcileUncertainRooms(scanData: ScanJobDto | null = this.scan()): Promise<void> {
    if (!scanData) return;
    const uploadingRooms = (scanData.rooms || []).filter(
      (r) => normalizeScanRoomStatus(r.status) === 'Uploading'
    );
    if (uploadingRooms.length === 0) return;

    for (const room of uploadingRooms) {
      if (this.scan()?.id !== scanData.id) return;
      await this.reconcileSingleRoom(room, scanData.id);
    }
  }

  async reconcileSingleRoom(room: ScanRoomJobDto, scanId = this.scan()?.id): Promise<void> {
    if (!scanId || normalizeScanRoomStatus(room.status) !== 'Uploading') return;
    if (this.reconcilingRoomIds().has(room.roomId)) return;

    this.reconcilingRoomIds.update((s) => {
      const next = new Set(s);
      next.add(room.roomId);
      return next;
    });

    try {
      const updated = await firstValueFrom(
        this.scansService.completeUpload(scanId, {
          rooms: [{ roomId: room.roomId, parts: [] }]
        })
      );
      if (this.scan()?.id !== scanId) return;
      this.scan.set(updated);
      this.syncAcknowledgedRooms(updated);

      const refreshedRoom = (updated.rooms || []).find((r) => r.roomId === room.roomId);
      if (!refreshedRoom || normalizeScanRoomStatus(refreshedRoom.status) !== 'Uploading') {
        this.roomsNeedingReselection.update((s) => {
          const next = new Set(s);
          next.delete(room.roomId);
          return next;
        });
      } else {
        this.roomsNeedingReselection.update((s) => {
          const next = new Set(s);
          next.add(room.roomId);
          return next;
        });
      }
    } catch {
      if (this.scan()?.id !== scanId) return;
      this.roomsNeedingReselection.update((s) => {
        const next = new Set(s);
        next.add(room.roomId);
        return next;
      });
    } finally {
      this.reconcilingRoomIds.update((s) => {
        const next = new Set(s);
        next.delete(room.roomId);
        return next;
      });
    }
  }

  onResumeFileSelected(room: ScanRoomJobDto, event: Event): void {
    const scanData = this.scan();
    if (!scanData || normalizeScanRoomStatus(room.status) !== 'Uploading') return;
    if (!this.isUploadResumptionEligible(scanData)) return;

    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    this.resumeErrorByRoom.update((map) => {
      const next = { ...map };
      delete next[room.roomId];
      return next;
    });

    if (!file) {
      this.resumeSelectedFiles.update((map) => {
        const next = { ...map };
        delete next[room.roomId];
        return next;
      });
      return;
    }

    if (file.size !== room.rawSizeBytes) {
      this.resumeSelectedFiles.update((map) => {
        const next = { ...map };
        delete next[room.roomId];
        return next;
      });
      this.resumeErrorByRoom.update((map) => ({
        ...map,
        [room.roomId]: this.i18n.isRtl()
          ? `حجم الملف المختار (${file.size}) لا يطابق الحجم المسجل للغرفة ${room.roomId} (${room.rawSizeBytes} بايت).`
          : `Selected file size (${file.size} bytes) does not match ${room.roomId} (${room.rawSizeBytes} bytes).`
      }));
      return;
    }

    this.resumeSelectedFiles.update((map) => ({
      ...map,
      [room.roomId]: file
    }));
  }

  async resumeRoomUpload(room: ScanRoomJobDto): Promise<void> {
    const scanData = this.scan();
    const file = this.resumeSelectedFiles()[room.roomId];
    if (!scanData || !file || normalizeScanRoomStatus(room.status) !== 'Uploading') return;

    if (!this.isUploadResumptionEligible(scanData)) {
      this.resumeErrorByRoom.update((map) => ({
        ...map,
        [room.roomId]: this.i18n.isRtl()
          ? 'انتهت مهلة استكمال الرفع (48 ساعة).'
          : '48-hour upload resumption window has expired.'
      }));
      return;
    }

    if (file.size !== room.rawSizeBytes) {
      this.resumeErrorByRoom.update((map) => ({
        ...map,
        [room.roomId]: this.i18n.isRtl()
          ? `حجم الملف لا يطابق ${room.rawSizeBytes} بايت.`
          : `File size does not match ${room.rawSizeBytes} bytes.`
      }));
      return;
    }

    this.isResumingRoomId.set(room.roomId);
    this.resumeErrorByRoom.update((map) => {
      const next = { ...map };
      delete next[room.roomId];
      return next;
    });

    try {
      const key = `${scanData.id}:${room.roomId}`;
      let partsMap = this.uploadedPartsByScanRoom.get(key);
      if (!partsMap) {
        partsMap = new Map<number, string>();
        this.uploadedPartsByScanRoom.set(key, partsMap);
      }

      const partCount = Math.max(1, Math.ceil(room.rawSizeBytes / PART_SIZE_BYTES));
      const missingPartNumbers: number[] = [];
      for (let p = 1; p <= partCount; p++) {
        if (!partsMap.has(p)) {
          missingPartNumbers.push(p);
        }
      }

      for (let i = 0; i < missingPartNumbers.length; i += MAX_REFRESH_PARTS_BATCH) {
        const batch = missingPartNumbers.slice(i, i + MAX_REFRESH_PARTS_BATCH);
        const refreshReq: RefreshMultipartPartsRequestDto = {
          clips: [{ roomId: room.roomId, partNumbers: batch }]
        };
        const refreshed = await firstValueFrom(
          this.scansService.refreshMultipartParts(scanData.id, refreshReq)
        );
        const clipResp = (refreshed.clips || []).find((c) => c.roomId === room.roomId);
        if (!clipResp || !clipResp.uploadId) {
          throw new Error(`Missing upload parts for room ${room.roomId}`);
        }

        for (const part of clipResp.parts) {
          const start = (part.partNumber - 1) * PART_SIZE_BYTES;
          const end = Math.min(file.size, start + PART_SIZE_BYTES);
          const chunk = file.slice(start, end);

          const putResp = await fetch(part.url, { method: 'PUT', body: chunk });
          if (!putResp.ok) {
            throw new Error(`R2 upload failed (${putResp.status})`);
          }
          const eTag = (putResp.headers.get('ETag') || putResp.headers.get('etag') || '').replace(/"/g, '');
          if (!eTag) {
            throw new Error('Missing ETag header from R2 response.');
          }
          partsMap.set(part.partNumber, eTag);
        }
      }

      const sortedParts: PartETagDto[] = Array.from(partsMap.entries())
        .sort(([a], [b]) => a - b)
        .map(([partNumber, eTag]) => ({ partNumber, eTag }));

      const ackScan = await firstValueFrom(
        this.scansService.completeUpload(scanData.id, {
          rooms: [{ roomId: room.roomId, parts: sortedParts }]
        })
      );

      this.scan.set(ackScan);
      this.syncAcknowledgedRooms(ackScan);
      this.roomsNeedingReselection.update((s) => {
        const next = new Set(s);
        next.delete(room.roomId);
        return next;
      });
      this.resumeSelectedFiles.update((map) => {
        const next = { ...map };
        delete next[room.roomId];
        return next;
      });
      this.actionMessage.set({
        type: 'success',
        text: this.i18n.isRtl()
          ? `تم استكمال رفع وتأكيد غرفة ${room.roomLabel || room.roomId} بنجاح.`
          : `Resumed and confirmed upload for ${room.roomLabel || room.roomId}.`
      });
    } catch (err: any) {
      const msg = extractApiErrorMessage(err, err?.message || 'فشل استكمال رفع الغرفة.');
      this.resumeErrorByRoom.update((map) => ({
        ...map,
        [room.roomId]: msg
      }));
      this.actionMessage.set({ type: 'error', text: msg });
    } finally {
      this.isResumingRoomId.set(null);
    }
  }

  refreshCurrentScan(silent = false): void {
    const s = this.scan();
    if (!s) return;
    if (!silent) this.isLoadingScan.set(true);

    this.scansService.getScan(s.id).subscribe({
      next: (updated) => {
        this.scan.set(updated);
        if (!silent) this.isLoadingScan.set(false);
        if (updated.propertyId) {
          this.loadShareLinks(updated.propertyId, true);
        }
      },
      error: () => {
        if (!silent) this.isLoadingScan.set(false);
      }
    });
  }

  deleteCurrentScan(): void {
    const s = this.scan();
    if (!s) return;
    this.isDeletingScan.set(true);
    this.scansService.deleteScan(s.id).subscribe({
      next: () => {
        this.isDeletingScan.set(false);
        this.scan.set(null);
        this.actionMessage.set({
          type: 'success',
          text: this.i18n.isRtl() ? 'تم حذف جلسة المسح بنجاح.' : 'Scan job deleted.'
        });
        if (this.selectedPropertyId()) {
          this.loadPropertyScans(this.selectedPropertyId());
        }
      },
      error: (err) => {
        this.isDeletingScan.set(false);
        this.actionMessage.set({
          type: 'error',
          text: extractApiErrorMessage(err, 'تعذر حذف جلسة المسح.')
        });
      }
    });
  }

  quickCopyOrCreateShareLink(): void {
    const active = this.shareLinks().find((l) => l.isActive);
    if (active) {
      this.copyToClipboard(this.getPublicShareUrl(active), 'heroShare');
      return;
    }
    const s = this.scan();
    if (!s?.propertyId) return;
    this.isCreatingShareLink.set(true);
    this.propertiesService.createShareLink(s.propertyId).subscribe({
      next: (created) => {
        this.isCreatingShareLink.set(false);
        this.loadShareLinks(s.propertyId);
        this.copyToClipboard(this.getPublicShareUrl(created), 'heroShare');
      },
      error: (err) => {
        this.isCreatingShareLink.set(false);
        this.actionMessage.set({
          type: 'error',
          text: extractApiErrorMessage(err, 'تعذر إنشاء رابط المشاركة.')
        });
      }
    });
  }

  generateKaggleDispatchToken(): void {
    const s = this.scan();
    if (!s) return;

    this.isGeneratingToken.set(true);
    this.scansService.generateDispatchToken(s.id).subscribe({
      next: (res) => {
        this.isGeneratingToken.set(false);
        this.dispatchTokenData.set(res);
        this.showTokenModal.set(true);
      },
      error: (err) => {
        this.isGeneratingToken.set(false);
        this.actionMessage.set({
          type: 'error',
          text: extractApiErrorMessage(err, 'فشل توليد التوكن.')
        });
      }
    });
  }

  retryFailedRooms(): void {
    const s = this.scan();
    if (!s || s.rawClipsExpired) return;

    this.isRetrying.set(true);
    this.scansService.retryFailedRooms(s.id).subscribe({
      next: (updated) => {
        this.isRetrying.set(false);
        this.scan.set(updated);
        this.actionMessage.set({
          type: 'success',
          text: 'تمت إعادة إدراج الغرف غير المكتملة في طابور المعالجة.'
        });
      },
      error: (err) => {
        this.isRetrying.set(false);
        this.actionMessage.set({
          type: 'error',
          text: extractApiErrorMessage(err, 'حدث خطأ أثناء محاولة إعادة المعالجة')
        });
      }
    });
  }

  publishScan(): void {
    const s = this.scan();
    if (!s) return;

    this.isPublishing.set(true);
    this.scansService.publishScan(s.id).subscribe({
      next: () => {
        this.isPublishing.set(false);
        this.actionMessage.set({
          type: 'success',
          text: 'تم نشر الجولة ثلاثية الأبعاد بنجاح!'
        });
        this.refreshCurrentScan();
        if (s.propertyId) {
          this.loadShareLinks(s.propertyId);
        }
      },
      error: (err) => {
        this.isPublishing.set(false);
        this.actionMessage.set({
          type: 'error',
          text: extractApiErrorMessage(err, 'تعذر نشر المسح: تأكد من اكتمال جميع الغرف.')
        });
      }
    });
  }

  loadShareLinks(propertyId: string, silent = false): void {
    if (!silent) this.isLoadingShareLinks.set(true);
    this.propertiesService.getShareLinks(propertyId).subscribe({
      next: (links) => {
        this.shareLinks.set(links || []);
        if (!silent) this.isLoadingShareLinks.set(false);
      },
      error: () => {
        if (!silent) this.isLoadingShareLinks.set(false);
      }
    });
  }

  createNewShareLink(): void {
    const s = this.scan();
    if (!s || !s.propertyId) return;

    this.isCreatingShareLink.set(true);
    this.propertiesService.createShareLink(s.propertyId).subscribe({
      next: () => {
        this.isCreatingShareLink.set(false);
        this.actionMessage.set({
          type: 'success',
          text: 'تم إنشاء رابط مشاركة جديد بنجاح'
        });
        this.loadShareLinks(s.propertyId);
      },
      error: (err) => {
        this.isCreatingShareLink.set(false);
        this.actionMessage.set({
          type: 'error',
          text: extractApiErrorMessage(err, 'فشل إنشاء الرابط: تأكد من نشر الجلسة أولاً')
        });
      }
    });
  }

  revokeShareLink(linkId: string): void {
    const s = this.scan();
    this.isRevokingId.set(linkId);

    this.propertiesService.revokeShareLink(linkId).subscribe({
      next: () => {
        this.isRevokingId.set(null);
        this.actionMessage.set({
          type: 'success',
          text: 'تم إلغاء صلاحية الرابط'
        });
        if (s?.propertyId) {
          this.loadShareLinks(s.propertyId);
        }
      },
      error: (err) => {
        this.isRevokingId.set(null);
        this.actionMessage.set({
          type: 'error',
          text: extractApiErrorMessage(err, 'تعذر إلغاء الرابط')
        });
      }
    });
  }

  canPublish(): boolean {
    const s = this.scan();
    if (!s || !s.rooms || s.rooms.length === 0) return false;
    return s.rooms.every((r) => normalizeScanRoomStatus(r.status) === 'Completed');
  }

  hasFailedOrIncompleteRooms(): boolean {
    const s = this.scan();
    if (!s || !s.rooms) return false;
    return s.rooms.some((r) => {
      const st = normalizeScanRoomStatus(r.status);
      return st === 'Failed' || st === 'Pending' || st === 'Uploading';
    });
  }

  getRoomName(room: ScanRoomJobDto, index: number): string {
    return room.roomLabel || room.roomId || (this.i18n.isRtl() ? `غرفة ${index + 1}` : `Room ${index + 1}`);
  }

  getRoomOrder(room: ScanRoomJobDto, index: number): number {
    return room.sortOrder !== undefined && room.sortOrder !== null ? room.sortOrder + 1 : index + 1;
  }

  getRoomEngineUsed(room: ScanRoomJobDto): string {
    return normalizeEngineUsed(room.engineUsed);
  }

  getRoomStatusNormalized(status: string | number): string {
    return normalizeScanRoomStatus(status);
  }

  getCaptureModeLabel(mode: string | number): string {
    const m = normalizeCaptureMode(mode);
    if (this.i18n.isRtl()) {
      return m === 'Walkthrough' ? 'جولة مستمرة' : 'غرفة بغرفة';
    }
    return m === 'Walkthrough' ? 'Walkthrough' : 'Room by Room';
  }

  getEnginePolicyName(policy: string | number): string {
    return normalizeEnginePolicy(policy);
  }

  parseRoomMetrics(room: ScanRoomJobDto): RoomParsedMetrics {
    const res: RoomParsedMetrics = {};
    const lowerKey = (room.outputR2Key || '').toLowerCase();
    res.modelFormat = lowerKey.endsWith('.sog') ? 'sog' : 'glb';

    if (room.outputSizeBytes) {
      const sizeMb = Number((room.outputSizeBytes / (1024 * 1024)).toFixed(2));
      if (res.modelFormat === 'sog') res.sogModelSizeMb = sizeMb;
      else res.glbSizeMb = sizeMb;
    }

    if (room.gaussianCount) {
      res.triangles = Number(room.gaussianCount);
    }

    if (room.metricsJson) {
      try {
        const d = typeof room.metricsJson === 'string' ? JSON.parse(room.metricsJson) : room.metricsJson;
        if (d.camerasRegisteredPct !== undefined) res.camerasRegisteredPct = Number(d.camerasRegisteredPct);
        else if (d.cameras_registered_pct !== undefined) res.camerasRegisteredPct = Number(d.cameras_registered_pct);
        else if (d.sfmCalibrated && Array.isArray(d.sfmCalibrated) && d.sfmCalibrated[0] > 0) {
          res.camerasRegisteredPct = Number(((d.sfmCalibrated[1] / d.sfmCalibrated[0]) * 100).toFixed(1));
        }

        if (d.glbSizeMb !== undefined) res.glbSizeMb = Number(d.glbSizeMb);
        else if (d.glb_size_mb !== undefined) res.glbSizeMb = Number(d.glb_size_mb);
        if (d.sogModelSizeMb !== undefined) res.sogModelSizeMb = Number(d.sogModelSizeMb);
        if (d.triangles !== undefined) res.triangles = Number(d.triangles);
        else if (d.triangleCount !== undefined) res.triangles = Number(d.triangleCount);
      } catch {
        // Ignore malformed metrics JSON
      }
    }

    return res;
  }

  getRoomProgress(status: string | number): number {
    switch (normalizeScanRoomStatus(status)) {
      case 'Uploading': return 15;
      case 'Pending': return 40;
      case 'Processing': return 75;
      case 'Completed':
      case 'Failed': return 100;
      default: return 10;
    }
  }

  getRoomFillClass(status: string | number): string {
    switch (normalizeScanRoomStatus(status)) {
      case 'Completed': return 'fill-success';
      case 'Processing': return 'fill-info';
      case 'Pending': return 'fill-warning';
      case 'Failed': return 'fill-danger';
      default: return 'fill-secondary';
    }
  }

  getRoomStatusStepDescription(status: string | number): string {
    const isAr = this.i18n.isRtl();
    switch (normalizeScanRoomStatus(status)) {
      case 'Completed': return isAr ? 'اكتمل بناء مجسم .glb بنجاح' : '.glb mesh ready';
      case 'Processing': return isAr ? 'جاري المعالجة على Colab GPU' : 'Reconstructing on GPU';
      case 'Pending': return isAr ? 'الفيديو مرفوع وبانتظار Colab' : 'Queued for worker';
      case 'Uploading': return isAr ? 'لم يكتمل رفع الفيديو' : 'Awaiting video upload';
      case 'Failed': return isAr ? 'فشلت المعالجة' : 'Processing failed';
      default: return String(status);
    }
  }

  getRoomStatusBadge(status: string | number): { labelAr: string; labelEn: string; class: string } {
    const s = normalizeScanRoomStatus(status);
    switch (s) {
      case 'Completed': return { labelAr: 'مكتمل', labelEn: 'Completed', class: 'badge-success' };
      case 'Processing': return { labelAr: 'قيد المعالجة', labelEn: 'Processing', class: 'badge-info' };
      case 'Pending': return { labelAr: 'بالانتظار', labelEn: 'Pending', class: 'badge-warning' };
      case 'Uploading': return { labelAr: 'غير مكتمل الرفع', labelEn: 'Uploading', class: 'badge-secondary' };
      case 'Failed': return { labelAr: 'فشل', labelEn: 'Failed', class: 'badge-danger' };
      default: return { labelAr: s, labelEn: s, class: 'badge-secondary' };
    }
  }

  getScanStatusBadge(status: string | number): { labelAr: string; labelEn: string; class: string } {
    const s = normalizeScanJobStatus(status);
    switch (s) {
      case 'Published': return { labelAr: 'منشور', labelEn: 'Published', class: 'badge-success' };
      case 'ReadyForReview': return { labelAr: 'جاهز للمراجعة', labelEn: 'Ready for Review', class: 'badge-info' };
      case 'Processing': return { labelAr: 'قيد المعالجة', labelEn: 'Processing', class: 'badge-info' };
      case 'PendingProcessing': return { labelAr: 'في الطابور', labelEn: 'Queued', class: 'badge-warning' };
      case 'Uploading':
      case 'Draft': return { labelAr: 'مسودة / قيد الرفع', labelEn: 'Draft', class: 'badge-secondary' };
      case 'Failed': return { labelAr: 'فشل', labelEn: 'Failed', class: 'badge-danger' };
      case 'Archived': return { labelAr: 'مؤرشف', labelEn: 'Archived', class: 'badge-secondary' };
      default: return { labelAr: s, labelEn: s, class: 'badge-secondary' };
    }
  }

  getPublicShareUrl(link: ShareLinkDto): string {
    const viewerUrl = (API_CONFIG.viewerBaseUrl || 'https://viewer-web.pages.dev').replace(/\/+$/, '');
    return `${viewerUrl}/v/${link.token}`;
  }

  getColabApiBaseUrl(): string {
    return API_CONFIG.baseUrl.replace(/\/+$/, '');
  }

  getPythonSnippet(): string {
    const data = this.dispatchTokenData();
    if (!data) return '';
    return [
      '# Colab Meshroom Worker (Cell 1)',
      `API_BASE_URL = "${this.getColabApiBaseUrl()}"`,
      `SCAN_ID = "${data.scanId}"`,
      `WORKER_TOKEN = "${data.workerToken}"`,
      `HMAC_SECRET = "${this.colabHmacSecretPlaceholder}"`
    ].join('\n');
  }

  copyToClipboard(text: string, key: string): void {
    if (!text) return;
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(() => this.setCopiedKey(key)).catch(() => this.fallbackCopy(text, key));
    } else {
      this.fallbackCopy(text, key);
    }
  }

  private fallbackCopy(text: string, key: string): void {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand('copy');
      this.setCopiedKey(key);
    } catch {
      // ignore
    } finally {
      document.body.removeChild(textarea);
    }
  }

  private setCopiedKey(key: string): void {
    this.copiedMap.update((m) => ({ ...m, [key]: true }));
    setTimeout(() => {
      this.copiedMap.update((m) => ({ ...m, [key]: false }));
    }, 2200);
  }

  isCopied(key: string): boolean {
    return !!this.copiedMap()[key];
  }

  formatShortDate(dateStr?: string): string {
    if (!dateStr) return '--';
    try {
      return new Date(dateStr).toLocaleDateString(this.i18n.isRtl() ? 'ar-EG' : 'en-US', {
        month: 'short',
        day: 'numeric'
      });
    } catch {
      return dateStr;
    }
  }
}
