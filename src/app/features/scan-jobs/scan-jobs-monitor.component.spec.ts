import { TestBed, ComponentFixture } from '@angular/core/testing';
import { HttpHeaders, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { ScanJobsMonitorComponent } from './scan-jobs-monitor.component';
import { API_CONFIG } from '../../core/config/api.config';
import {
  CreateScanResponseDto,
  RefreshMultipartPartsResponseDto,
  ScanJobDto,
  ScanRoomJobDto
} from '../../core/models/scan.model';
import { PropertyDto } from '../../core/models/property.model';

describe('ScanJobsMonitorComponent (W2.3b Upload Recovery & W2.6 Paging)', () => {
  let fixture: ComponentFixture<ScanJobsMonitorComponent>;
  let component: ScanJobsMonitorComponent;
  let httpTesting: HttpTestingController;
  let queryParams$: BehaviorSubject<Record<string, string>>;

  const propId = 'prop-1111-1111-1111-111111111111';
  const otherPropId = 'prop-2222-2222-2222-222222222222';
  const scanId = 'scan-aaaa-bbbb-cccc-dddddddddddd';

  const mockProp: PropertyDto = {
    id: propId,
    title: 'شقة المعادي',
    district: 'المعادي',
    city: 'القاهرة',
    listingType: 'Sale',
    price: 3_000_000,
    currency: 'EGP',
    areaSqm: 150,
    floorNumber: 3,
    roomsCount: 3,
    bathroomsCount: 2,
    finishingType: 'FullyFinished',
    status: 'Active',
    assignedAgentId: 'agent-1',
    createdAt: '2026-12-01T00:00:00Z'
  };

  function makeRoom(roomId: string, status: ScanRoomJobDto['status'], rawSizeBytes = 1024): ScanRoomJobDto {
    return {
      id: `rj-${roomId}`,
      scanJobId: scanId,
      roomId,
      roomLabel: `Room ${roomId}`,
      sortOrder: 0,
      rawR2Key: `scans/${scanId}/${roomId}.mp4`,
      rawSizeBytes,
      status
    };
  }

  function makeScan(overrides?: Partial<ScanJobDto>): ScanJobDto {
    return {
      id: scanId,
      propertyId: propId,
      captureMode: 'RoomByRoom',
      enginePolicy: 'AutoGsplatWithMast3rFallback',
      status: 'Uploading',
      attemptCount: 0,
      rawClipsExpired: false,
      createdBy: 'agent-1',
      createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      rooms: [],
      ...overrides
    };
  }

  beforeEach(async () => {
    queryParams$ = new BehaviorSubject<Record<string, string>>({});

    await TestBed.configureTestingModule({
      imports: [ScanJobsMonitorComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParams: queryParams$.asObservable(),
            snapshot: { queryParamMap: convertToParamMap({}) }
          }
        }
      ]
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ScanJobsMonitorComponent);
    component = fixture.componentInstance;

    // Initial ngOnInit loadProperties -> select firstProp -> loadPropertyScans(limit=20)
    fixture.detectChanges();
    const propsReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.list}?pageSize=50`
    );
    propsReq.flush({
      items: [mockProp],
      page: 1,
      pageSize: 50,
      totalPages: 1,
      totalCount: 1,
      hasPreviousPage: false,
      hasNextPage: false
    });

    const initialScansReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(propId)}?limit=20`
    );
    initialScansReq.flush([], {
      headers: new HttpHeaders({
        'X-Has-More': 'false',
        'X-Has-Published-Scan': 'false',
        'X-Has-Completed-Glb': 'false'
      })
    });
    fixture.detectChanges();
  });

  afterEach(() => {
    httpTesting.verify();
    fixture.destroy();
  });

  it('awaits completeUpload with one Rooms entry immediately after each clip uploads and shows saved progress only after ack', async () => {
    const file1 = new File([new Uint8Array(512)], 'room1.mp4', { type: 'video/mp4' });
    const file2 = new File([new Uint8Array(512)], 'room2.mp4', { type: 'video/mp4' });
    component.draftClips.set([
      { roomId: 'r1', roomLabel: 'Room 1', file: file1 },
      { roomId: 'r2', roomLabel: 'Room 2', file: file2 }
    ]);

    const fetchSpy = spyOn(window, 'fetch').and.callFake(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.includes('r1')) {
        return new Response(null, { status: 200, headers: { ETag: '"etag-r1"' } });
      }
      throw new Error('Network error on r2');
    });

    const uploadPromise = component.submitCreateAndUploadScan();
    await Promise.resolve();

    const createReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(propId)}`
    );
    expect(createReq.request.method).toBe('POST');
    const createdResp: CreateScanResponseDto = {
      scanId,
      propertyId: propId,
      status: 'Uploading',
      clips: [
        {
          roomId: 'r1',
          roomLabel: 'Room 1',
          sortOrder: 0,
          rawR2Key: 'raw/r1.mp4',
          uploadId: 'up1',
          partSizeBytes: 15 * 1024 * 1024,
          partCount: 1,
          parts: [{ partNumber: 1, url: 'https://r2.test/r1/p1' }]
        },
        {
          roomId: 'r2',
          roomLabel: 'Room 2',
          sortOrder: 1,
          rawR2Key: 'raw/r2.mp4',
          uploadId: 'up2',
          partSizeBytes: 15 * 1024 * 1024,
          partCount: 1,
          parts: [{ partNumber: 1, url: 'https://r2.test/r2/p1' }]
        }
      ]
    };
    createReq.flush(createdResp);

    // Wait for r1 PUT and r1 completeUpload
    await new Promise((r) => setTimeout(r, 20));
    expect(component.acknowledgedRoomIds().has('r1')).toBe(false);

    const completeR1 = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.uploadComplete(scanId)}`
    );
    expect(completeR1.request.body).toEqual({
      rooms: [{ roomId: 'r1', parts: [{ partNumber: 1, eTag: 'etag-r1' }] }]
    });
    completeR1.flush(
      makeScan({
        status: 'Uploading',
        rooms: [makeRoom('r1', 'Pending', 512), makeRoom('r2', 'Uploading', 512)]
      })
    );

    await uploadPromise;
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(component.acknowledgedRoomIds().has('r1')).toBe(true);
    expect(component.acknowledgedRoomIds().has('r2')).toBe(false);
    expect(component.scan()?.rooms.find((r) => r.roomId === 'r1')?.status).toBe('Pending');
    expect(component.scan()?.rooms.find((r) => r.roomId === 'r2')?.status).toBe('Uploading');
    expect(component.actionMessage()?.type).toBe('error');
  });

  it('reopens by authorized scanId, verifies property, reconciles uncertain Uploading rooms with Parts: [], and skips Pending rooms', async () => {
    // Reject mismatched property
    component.loadScan(scanId, propId);
    const mismatchReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(scanId)}`
    );
    mismatchReq.flush(makeScan({ propertyId: otherPropId }));
    expect(component.scan()).toBeNull();
    expect(component.actionMessage()?.type).toBe('error');

    // Reopen matching scan with 3 Pending rooms and 1 uncertain Uploading room
    component.loadScan(scanId, propId);
    const getReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(scanId)}`
    );
    getReq.flush(
      makeScan({
        rooms: [
          makeRoom('r1', 'Pending', 1000),
          makeRoom('r2', 'Pending', 1000),
          makeRoom('r3', 'Pending', 1000),
          makeRoom('r4', 'Uploading', 2000)
        ]
      })
    );
    httpTesting
      .expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.shareLinks(propId)}`)
      .flush([]);

    await Promise.resolve();

    // Only r4 (Uploading) triggers metadata-only reconciliation (Parts: []); r1-r3 Pending need no PUT
    const reconcileReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.uploadComplete(scanId)}`
    );
    expect(reconcileReq.request.body).toEqual({
      rooms: [{ roomId: 'r4', parts: [] }]
    });
    reconcileReq.flush(
      makeScan({
        status: 'PendingProcessing',
        rooms: [
          makeRoom('r1', 'Pending', 1000),
          makeRoom('r2', 'Pending', 1000),
          makeRoom('r3', 'Pending', 1000),
          makeRoom('r4', 'Pending', 2000)
        ]
      })
    );

    await Promise.resolve();
    expect(component.scan()?.status).toBe('PendingProcessing');
    expect(component.acknowledgedRoomIds().size).toBe(4);
  });

  it('requires size-matched file reselection for unfinished Uploading clips and refreshes explicit PartNumbers in batches <= 100', async () => {
    const partSize = 15 * 1024 * 1024;
    const rawSize205Parts = 204 * partSize + 1;
    const r4 = makeRoom('r4', 'Uploading', rawSize205Parts);

    component.loadScan(scanId, propId);
    httpTesting
      .expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(scanId)}`)
      .flush(makeScan({ rooms: [makeRoom('r1', 'Pending', 500), r4] }));
    httpTesting
      .expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.shareLinks(propId)}`)
      .flush([]);

    await Promise.resolve();

    // Metadata-only reconciliation fails (422: object not yet completed in storage)
    const reconcileReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.uploadComplete(scanId)}`
    );
    reconcileReq.flush({ detail: 'Incomplete object' }, { status: 422, statusText: 'Unprocessable' });
    await Promise.resolve();

    // Reject wrong-size file reselection
    const wrongSizeFile = { name: 'wrong.mp4', size: 999 } as File;
    component.onResumeFileSelected(r4, { target: { files: [wrongSizeFile] } } as unknown as Event);
    expect(component.resumeSelectedFiles()['r4']).toBeUndefined();
    expect(component.resumeErrorByRoom()['r4']).toBeTruthy();

    // Accept matching-size file (does NOT mark room as Pending locally without server verification)
    const matchingFile = {
      name: 'exact.mp4',
      size: rawSize205Parts,
      slice: () => new Blob(['chunk'])
    } as unknown as File;
    component.onResumeFileSelected(r4, { target: { files: [matchingFile] } } as unknown as Event);
    expect(component.resumeSelectedFiles()['r4']).toBe(matchingFile);
    expect(component.scan()?.rooms.find((r) => r.roomId === 'r4')?.status).toBe('Uploading');

    const fetchSpy = spyOn(window, 'fetch').and.callFake(async (url: RequestInfo | URL) => {
      const partNo = Number(String(url).split('part=').pop());
      return new Response(null, { status: 200, headers: { ETag: `"etag-${partNo}"` } });
    });

    const resumePromise = component.resumeRoomUpload(r4);
    await Promise.resolve();

    const makeBatchResponse = (start: number, end: number): RefreshMultipartPartsResponseDto => ({
      scanId,
      clips: [
        {
          roomId: 'r4',
          uploadId: 'upload-r4',
          parts: Array.from({ length: end - start + 1 }, (_, i) => ({
            partNumber: start + i,
            url: `https://r2.test/r4?part=${start + i}`
          }))
        }
      ]
    });

    // Batch 1: parts 1..100
    const req1 = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(scanId)}/multipart-parts`
    );
    expect(req1.request.body.clips[0].roomId).toBe('r4');
    expect(req1.request.body.clips[0].partNumbers.length).toBe(100);
    expect(req1.request.body.clips[0].partNumbers[0]).toBe(1);
    expect(req1.request.body.clips[0].partNumbers[99]).toBe(100);
    req1.flush(makeBatchResponse(1, 100));
    await new Promise((r) => setTimeout(r, 20));

    // Batch 2: parts 101..200
    const req2 = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(scanId)}/multipart-parts`
    );
    expect(req2.request.body.clips[0].partNumbers.length).toBe(100);
    expect(req2.request.body.clips[0].partNumbers[0]).toBe(101);
    expect(req2.request.body.clips[0].partNumbers[99]).toBe(200);
    req2.flush(makeBatchResponse(101, 200));
    await new Promise((r) => setTimeout(r, 20));

    // Batch 3: parts 201..205
    const req3 = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(scanId)}/multipart-parts`
    );
    expect(req3.request.body.clips[0].partNumbers).toEqual([201, 202, 203, 204, 205]);
    req3.flush(makeBatchResponse(201, 205));
    await new Promise((r) => setTimeout(r, 20));

    // Final completeUpload for r4 with all 205 ETags
    const finalComplete = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.uploadComplete(scanId)}`
    );
    expect(finalComplete.request.body.rooms.length).toBe(1);
    expect(finalComplete.request.body.rooms[0].roomId).toBe('r4');
    expect(finalComplete.request.body.rooms[0].parts.length).toBe(205);
    finalComplete.flush(
      makeScan({
        status: 'PendingProcessing',
        rooms: [makeRoom('r1', 'Pending', 500), makeRoom('r4', 'Pending', rawSize205Parts)]
      })
    );

    await resumePromise;
    expect(fetchSpy).toHaveBeenCalledTimes(205);
    expect(component.scan()?.status).toBe('PendingProcessing');
  });

  it('blocks file reselection and refreshMultipartParts after the 48h upload cutoff', () => {
    const expiredCreation = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const r4 = makeRoom('r4', 'Uploading', 1024);
    const expiredScan = makeScan({ createdAt: expiredCreation, rooms: [r4] });
    component.scan.set(expiredScan);

    expect(component.isWithinUploadCutoff(expiredScan)).toBe(false);
    expect(component.isUploadResumptionEligible(expiredScan)).toBe(false);

    const file = new File([new Uint8Array(1024)], 'r4.mp4', { type: 'video/mp4' });
    component.onResumeFileSelected(r4, { target: { files: [file] } } as unknown as Event);
    expect(component.resumeSelectedFiles()['r4']).toBeUndefined();
    httpTesting.expectNone(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(scanId)}/multipart-parts`);
  });

  it('appends older sessions only on user action and ignores stale property responses', () => {
    // Trigger load for propId and switch to otherPropId before propId resolves
    component.onPropertyChange(propId);
    const staleReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(propId)}?limit=20`
    );

    component.onPropertyChange(otherPropId);
    const currentReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(otherPropId)}?limit=20`
    );

    // Flush stale response first -> must be ignored
    staleReq.flush([makeScan({ id: 'stale-scan', propertyId: propId })], {
      headers: new HttpHeaders({ 'X-Has-More': 'true', 'X-Next-Cursor': 'stale-cur' })
    });
    expect(component.propertyScans().length).toBe(0);

    // Flush active property response
    currentReq.flush([makeScan({ id: 'cur-scan-1', propertyId: otherPropId, status: 'ReadyForReview' })], {
      headers: new HttpHeaders({ 'X-Has-More': 'true', 'X-Next-Cursor': 'cur-page-2' })
    });
    httpTesting
      .expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get('cur-scan-1')}`)
      .flush(makeScan({ id: 'cur-scan-1', propertyId: otherPropId, status: 'ReadyForReview' }));
    httpTesting
      .expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.shareLinks(otherPropId)}`)
      .flush([]);

    expect(component.propertyScans().map((s) => s.id)).toEqual(['cur-scan-1']);
    expect(component.scansHasMore()).toBe(true);

    // User clicks Load older
    component.loadOlderPropertyScans();
    const olderReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(otherPropId)}?limit=20&cursor=cur-page-2`
    );
    olderReq.flush([makeScan({ id: 'cur-scan-2', propertyId: otherPropId, status: 'Published' })], {
      headers: new HttpHeaders({ 'X-Has-More': 'false' })
    });

    expect(component.propertyScans().map((s) => s.id)).toEqual(['cur-scan-1', 'cur-scan-2']);
    expect(component.scansHasMore()).toBe(false);
  });

  it('uploads video directly to Google Drive in 8MB chunks with 308 Range resume and completes with driveFileId', async () => {
    const nineMbSize = 9 * 1024 * 1024;
    const mockFile = {
      name: 'living.mp4',
      size: nineMbSize,
      type: 'video/mp4',
      slice: (start: number, end: number) => new Blob([new Uint8Array(Math.max(0, end - start))])
    } as unknown as File;

    component.draftClips.set([{ roomId: 'living', roomLabel: 'الصالة', file: mockFile }]);

    const contentRanges: string[] = [];
    let callIdx = 0;
    const fetchSpy = spyOn(window, 'fetch').and.callFake(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const headers = (init?.headers || {}) as Record<string, string>;
      contentRanges.push(headers['Content-Range']);
      callIdx++;
      if (callIdx === 1) {
        // Simulate partial resume at byte 4,194,303 (4 MB) via HTTP 308
        return new Response(null, {
          status: 308,
          headers: { Range: 'bytes=0-4194303' }
        });
      }
      return new Response(JSON.stringify({ id: 'gdrive-video-999' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    });

    const uploadPromise = component.submitCreateAndUploadScan();
    await Promise.resolve();

    const createReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(propId)}`
    );
    createReq.flush({
      scanId,
      propertyId: propId,
      status: 'Uploading',
      clips: [
        {
          roomId: 'living',
          roomLabel: 'الصالة',
          sortOrder: 0,
          rawR2Key: '',
          uploadId: '',
          partSizeBytes: 0,
          partCount: 0,
          parts: [],
          storageProvider: 'GoogleDrive',
          resumableUploadUrl: 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=abc'
        }
      ]
    } as CreateScanResponseDto);

    const deadline = Date.now() + 2000;
    let completeReqs = httpTesting.match(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.uploadComplete(scanId)}`);
    while (completeReqs.length === 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 10));
      completeReqs = httpTesting.match(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.uploadComplete(scanId)}`);
    }

    expect(completeReqs.length).toBe(1);
    expect(completeReqs[0].request.body).toEqual({
      rooms: [{ roomId: 'living', driveFileId: 'gdrive-video-999', parts: [] }]
    });
    completeReqs[0].flush(
      makeScan({
        status: 'PendingProcessing',
        rooms: [makeRoom('living', 'Pending', nineMbSize)]
      })
    );

    await Promise.resolve();
    const refreshScansReqs = httpTesting.match(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(propId)}?limit=20`
    );
    for (const r of refreshScansReqs) {
      r.flush([makeScan({ id: scanId, status: 'PendingProcessing', rooms: [makeRoom('living', 'Pending', nineMbSize)] })]);
    }
    const getScanReqs = httpTesting.match(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(scanId)}`
    );
    for (const r of getScanReqs) {
      r.flush(makeScan({ id: scanId, status: 'PendingProcessing', rooms: [makeRoom('living', 'Pending', nineMbSize)] }));
    }
    const shareLinkReqs = httpTesting.match(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.shareLinks(propId)}`
    );
    for (const r of shareLinkReqs) r.flush([]);

    await uploadPromise;

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(contentRanges).toEqual([
      `bytes 0-${8 * 1024 * 1024 - 1}/${nineMbSize}`,
      `bytes 4194304-${nineMbSize - 1}/${nineMbSize}`
    ]);
    expect(component.scan()?.status).toBe('PendingProcessing');
  });

  it('renders mixed room statuses, share links, and token modal with zero emojis and closes on Escape', () => {
    const richScan = makeScan({
      status: 'Processing',
      rooms: [
        { ...makeRoom('living', 'Completed', 12_400_000), roomLabel: 'الصالة الرئيسية', engineUsed: 'NerfstudioGsplat', outputSizeBytes: 12_400_000, gaussianCount: 145000 },
        { ...makeRoom('kitchen', 'Failed', 4_200_000), roomLabel: 'المطبخ', errorMessage: 'Insufficient feature overlap' }
      ]
    });
    component.loadScan(scanId, propId);
    httpTesting.expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(scanId)}`).flush(richScan);
    httpTesting.expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.shareLinks(propId)}`).flush([
      { id: 'sl-1', propertyId: propId, token: 'tok-abc-123', isActive: true, viewCount: 142, createdBy: 'agent-1', createdAt: '2026-12-20T00:00:00Z' }
    ]);
    component.showAdvancedTools.set(true);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
    expect(fixture.nativeElement.textContent).toContain('Insufficient feature overlap');

    component.dispatchTokenData.set({ scanId, workerToken: 're3d_tok_test', expiresAt: '2026-12-24T06:00:00Z' });
    component.showTokenModal.set(true);
    fixture.detectChanges();
    expect(component.getPythonSnippet()).toContain('re3d_tok_test');
    expect(fixture.nativeElement.querySelector('pre')?.textContent).toContain('re3d_tok_test');

    component.onEscapeKey();
    expect(component.showTokenModal()).toBeFalse();

    component.showCreateModal.set(true);
    component.onEscapeKey();
    expect(component.showCreateModal()).toBeFalse();
  });
});
