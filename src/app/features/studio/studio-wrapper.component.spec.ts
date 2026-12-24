import { AuthService } from '../../core/services/auth.service';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { HttpHeaders, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { StudioWrapperComponent } from './studio-wrapper.component';
import { RoomMetricInspectorComponent } from './room-metric-inspector.component';
import { RoomDockPanelComponent } from './room-dock-panel.component';
import { API_CONFIG } from '../../core/config/api.config';
import { PropertyAssemblyStudioDto } from '../../core/models/scan.model';
import { By } from '@angular/platform-browser';

describe('StudioWrapperComponent (Property Assembly Studio)', () => {
  let fixture: ComponentFixture<StudioWrapperComponent>;
  let component: StudioWrapperComponent;
  let httpTesting: HttpTestingController;
  let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  const propertyId = 'prop-1111-2222-3333-444444444444';
  const scan1Id = 'scan-1111-1111-1111-111111111111';
  const scan2Id = 'scan-2222-2222-2222-222222222222';

  function createStudioPayload(overrides?: Partial<PropertyAssemblyStudioDto>): PropertyAssemblyStudioDto {
    return {
      propertyId,
      propertyTitle: 'شقة التجمع الخامس',
      district: 'التجمع الخامس',
      city: 'القاهرة',
      assembly: {
        propertyId,
        status: 'Draft',
        version: 0,
        defaultInstanceId: '',
        eyeHeightMeters: 1.6,
        rooms: []
      },
      sessions: [
        {
          scanJobId: scan1Id,
          captureMode: 'RoomByRoom',
          status: 'ReadyForReview',
          createdAt: '2026-11-26T10:00:00Z',
          completedGlbRoomsCount: 2,
          rooms: [
            {
              scanJobId: scan1Id,
              roomId: 'living_room',
              roomLabel: 'الصالة',
              sortOrder: 0,
              status: 'Completed',
              outputR2Key: 'scans/1/living_room.glb',
              signedModelUrl: 'https://cdn.test/living_1.glb',
              gaussianCount: 450_000,
              isGlb: true,
              isSelectable: true
            },
            {
              scanJobId: scan1Id,
              roomId: 'hallway',
              roomLabel: 'الممر',
              sortOrder: 1,
              status: 'Completed',
              outputR2Key: 'scans/1/hallway.sog',
              signedModelUrl: 'https://cdn.test/hallway.sog',
              gaussianCount: 100_000,
              isGlb: false,
              isSelectable: false
            }
          ]
        },
        {
          scanJobId: scan2Id,
          captureMode: 'RoomByRoom',
          status: 'ReadyForReview',
          createdAt: '2026-11-27T10:00:00Z',
          completedGlbRoomsCount: 2,
          rooms: [
            {
              scanJobId: scan2Id,
              roomId: 'living_room',
              roomLabel: 'الصالة',
              sortOrder: 0,
              status: 'Completed',
              outputR2Key: 'scans/2/living_room.glb',
              signedModelUrl: 'https://cdn.test/living_2.glb',
              gaussianCount: 500_000,
              isGlb: true,
              isSelectable: true
            },
            {
              scanJobId: scan2Id,
              roomId: 'kitchen',
              roomLabel: 'المطبخ',
              sortOrder: 1,
              status: 'Completed',
              outputR2Key: 'scans/2/kitchen.glb',
              signedModelUrl: 'https://cdn.test/kitchen.glb',
              gaussianCount: 1_200_000,
              isGlb: true,
              isSelectable: true
            }
          ]
        }
      ],
      ...overrides
    };
  }

  beforeEach(async () => {
    paramMap$ = new BehaviorSubject(convertToParamMap({ propertyId }));

    await TestBed.configureTestingModule({
      imports: [StudioWrapperComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMap$.asObservable(),
            snapshot: { queryParamMap: convertToParamMap({}) }
          }
        }
      ]
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StudioWrapperComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    httpTesting.verify();
    fixture.destroy();
  });

  function bootstrapAssembly(
    payload = createStudioPayload(),
    headers?: Record<string, string>
  ): void {
    fixture.detectChanges();
    const req = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}?limit=20`
    );
    expect(req.request.method).toBe('GET');
    req.flush(payload, headers ? { headers: new HttpHeaders(headers) } : undefined);
    fixture.detectChanges();
  }

  it('should cherry-pick rooms across 2 sessions including duplicate roomId with unique instanceIds and editable labels', () => {
    bootstrapAssembly();

    const s1 = component.sessions()[0];
    const s2 = component.sessions()[1];
    expect(s1.rooms[1].isSelectable).toBe(false);

    // Add living_room from session 1 and duplicate roomId living_room from session 2
    component.addRoomFromSession(s1, s1.rooms[0]);
    component.addRoomFromSession(s2, s2.rooms[0]);

    const rooms = component.assembledRooms();
    expect(rooms.length).toBe(2);
    expect(rooms[0].instanceId).not.toBe(rooms[1].instanceId);
    expect(rooms[0].sourceScanId).toBe(scan1Id);
    expect(rooms[1].sourceScanId).toBe(scan2Id);
    expect(rooms[0].displayLabel).toBe('الصالة');
    expect(rooms[1].displayLabel).toBe('الصالة (2)');

    component.updateRoomDisplayLabel(rooms[1].instanceId, 'صالة الضيوف');
    expect(component.assembledRoomsMap().get(rooms[1].instanceId)?.displayLabel).toBe('صالة الضيوف');
    expect(component.isDirty()).toBe(true);
  });

  it('should trigger budget warning when triangles exceed 2M or rooms exceed 8', () => {
    bootstrapAssembly();
    const s1 = component.sessions()[0];
    const s2 = component.sessions()[1];

    // 450k + 500k = 950k <= 2M -> within budget
    component.addRoomFromSession(s1, s1.rooms[0]);
    component.addRoomFromSession(s2, s2.rooms[0]);
    expect(component.isOverBudget()).toBe(false);

    // + 1.2M = 2.15M > 2M -> triangle budget exceeded
    component.addRoomFromSession(s2, s2.rooms[1]);
    expect(component.estimatedTriangles()).toBe(2_150_000);
    expect(component.isTriangleBudgetExceeded()).toBe(true);
    expect(component.isOverBudget()).toBe(true);

    // Also verify room count budget (> 8 rooms)
    for (let i = 0; i < 6; i++) {
      component.addRoomFromSession(s1, { ...s1.rooms[0], gaussianCount: 1000 });
    }
    expect(component.assembledRooms().length).toBe(9);
    expect(component.isRoomBudgetExceeded()).toBe(true);
  });

  it('should sync transforms bidirectionally between numeric inputs and iframe postMessage events', () => {
    bootstrapAssembly();
    const s1 = component.sessions()[0];
    component.addRoomFromSession(s1, s1.rooms[0]);
    const instId = component.activeInstanceId();

    const postSpy = jasmine.createSpy('postMessage');
    const peer = component.editorFrame!.nativeElement.contentWindow!;
    spyOn(peer, 'postMessage').and.callFake(postSpy);

    // Numeric input -> outbound studio:setRoomTransform
    component.onTransformPositionChange(0, 3.25);
    component.onTransformRotationChange(1, 90);
    component.onTransformScaleChange(1.15);

    const updated = component.assembledRoomsMap().get(instId)!;
    expect(updated.transform.position[0]).toBe(3.25);
    expect(updated.transform.rotationEulerDeg[1]).toBe(90);
    expect(updated.transform.scale).toBe(1.15);
    expect(postSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({ type: 'studio:setRoomTransform' }),
      API_CONFIG.studioBaseUrl
    );

    // Inbound studio:roomTransformChanged -> updates state without echoing back
    postSpy.calls.reset();
    window.dispatchEvent(
      new MessageEvent('message', {
        source: peer,
        origin: API_CONFIG.studioBaseUrl,
        data: {
          type: 'studio:roomTransformChanged',
          instanceId: instId,
          transform: { position: [5, 0, -2], rotationEulerDeg: [1.5, 45, 0], scale: 1.05 },
          isFinal: true
        }
      })
    );

    const synced = component.assembledRoomsMap().get(instId)!;
    expect(synced.transform.position).toEqual([5, 0, -2]);
    expect(synced.transform.rotationEulerDeg).toEqual([1.5, 45, 0]);
    expect(synced.transform.scale).toBe(1.05);
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('should enforce unsaved-changes guard and handle 409 Conflict on save', () => {
    bootstrapAssembly();
    expect(component.canDeactivate()).toBe(true);

    const s1 = component.sessions()[0];
    component.addRoomFromSession(s1, s1.rooms[0]);
    expect(component.isDirty()).toBe(true);

    const confirmSpy = spyOn(window, 'confirm').and.returnValue(false);
    expect(component.canDeactivate()).toBe(false);
    expect(confirmSpy).toHaveBeenCalled();

    const unloadEvent = new Event('beforeunload', { cancelable: true });
    component.onBeforeUnload(unloadEvent as BeforeUnloadEvent);
    expect(unloadEvent.defaultPrevented).toBe(true);

    // Save -> 409 Conflict
    component.saveAssembly();
    const saveReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}`
    );
    expect(saveReq.request.method).toBe('PUT');
    saveReq.flush(
      { detail: 'Version mismatch' },
      { status: 409, statusText: 'Conflict' }
    );
    expect(component.conflictError()).toBeTruthy();
    expect(component.isDirty()).toBe(true);

    // Reload -> resolves conflict and clears dirty flag
    component.reloadLatestVersion();
    const reloadReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}?limit=20`
    );
    reloadReq.flush(createStudioPayload());
    expect(component.conflictError()).toBeNull();
    expect(component.isDirty()).toBe(false);
  });

  it('preserves unsaved assembly edits, selections, and instances while appending older catalog pages (W2.7)', () => {
    const olderScanId = 'scan-0000-older-0000-000000000000';
    bootstrapAssembly(createStudioPayload(), {
      'X-Has-More': 'true',
      'X-Next-Cursor': 'a_cursor_page_2'
    });

    const s1 = component.sessions()[0];
    component.addRoomFromSession(s1, s1.rooms[0]);
    const instId = component.activeInstanceId();
    component.onTransformPositionChange(0, 7.5);
    component.updateRoomDisplayLabel(instId, 'صالة معدلة');
    expect(component.isDirty()).toBe(true);
    expect(component.sessionsHasMore()).toBe(true);

    // User clicks "Load older"
    component.loadOlderAssemblySessions();
    const olderReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}?limit=20&cursor=a_cursor_page_2`
    );
    olderReq.flush(
      createStudioPayload({
        sessions: [
          {
            scanJobId: olderScanId,
            captureMode: 'RoomByRoom',
            status: 'Published',
            createdAt: '2026-10-01T10:00:00Z',
            completedGlbRoomsCount: 1,
            rooms: [
              {
                scanJobId: olderScanId,
                roomId: 'bedroom',
                roomLabel: 'غرفة النوم',
                sortOrder: 0,
                status: 'Completed',
                outputR2Key: 'scans/0/bedroom.glb',
                signedModelUrl: 'https://cdn.test/bedroom_0.glb',
                gaussianCount: 300_000,
                isGlb: true,
                isSelectable: true
              }
            ]
          }
        ]
      }),
      { headers: new HttpHeaders({ 'X-Has-More': 'false' }) }
    );

    // Older session appended, local unsaved edits and active selection preserved
    expect(component.sessions().map((s) => s.scanJobId)).toEqual([scan1Id, scan2Id, olderScanId]);
    expect(component.sessionsHasMore()).toBe(false);
    expect(component.activeInstanceId()).toBe(instId);
    expect(component.isDirty()).toBe(true);
    const edited = component.assembledRoomsMap().get(instId)!;
    expect(edited.displayLabel).toBe('صالة معدلة');
    expect(edited.transform.position[0]).toBe(7.5);
  });

  it('retains local edits and version for reconciliation on 409 save conflict after catalog paging (W2.8c)', () => {
    const olderScanId = 'scan-older-w28c';
    bootstrapAssembly(createStudioPayload(), {
      'X-Has-More': 'true',
      'X-Next-Cursor': 'w28c_cursor'
    });

    const s1 = component.sessions()[0];
    component.addRoomFromSession(s1, s1.rooms[0]);
    const inst1 = component.activeInstanceId();
    component.onTransformPositionChange(1, 2.25);

    component.loadOlderAssemblySessions();
    const olderReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}?limit=20&cursor=w28c_cursor`
    );
    olderReq.flush(
      createStudioPayload({
        sessions: [
          {
            scanJobId: olderScanId,
            captureMode: 'RoomByRoom',
            status: 'ReadyForReview',
            createdAt: '2026-09-01T10:00:00Z',
            completedGlbRoomsCount: 1,
            rooms: [
              {
                scanJobId: olderScanId,
                roomId: 'living_room',
                roomLabel: 'الصالة القديمة',
                sortOrder: 0,
                status: 'Completed',
                outputR2Key: 'scans/old/living.glb',
                signedModelUrl: 'https://cdn.test/old_living.glb',
                gaussianCount: 250_000,
                isGlb: true,
                isSelectable: true
              }
            ]
          }
        ]
      })
    );

    const olderSession = component.sessions().find((s) => s.scanJobId === olderScanId)!;
    component.addRoomFromSession(olderSession, olderSession.rooms[0]);
    expect(component.assembledRooms().length).toBe(2);

    component.saveAssembly();
    const saveReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}`
    );
    expect(saveReq.request.body.expectedVersion).toBe(0);
    saveReq.flush({ detail: 'Assembly version conflict' }, { status: 409, statusText: 'Conflict' });

    expect(component.conflictError()).toBeTruthy();
    expect(component.isDirty()).toBe(true);
    expect(component.expectedVersion()).toBe(0);
    expect(component.assembledRooms().length).toBe(2);
    expect(component.assembledRoomsMap().get(inst1)?.transform.position[1]).toBe(2.25);
  });

  it('should issue only 1 HTTP request when /studio opens in picker mode (CRIT-04 fix)', () => {
    paramMap$.next(convertToParamMap({}));
    fixture.detectChanges();

    const propsReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.list}?pageSize=20`
    );
    expect(propsReq.request.method).toBe('GET');
    propsReq.flush({
      items: [],
      page: 1,
      pageSize: 20,
      totalPages: 1,
      totalCount: 0,
      hasPreviousPage: false,
      hasNextPage: false
    });

    expect(component.studioMode()).toBe('picker');
  });

  it('rejects opaque, wrong port and sibling frames and separates viewer authorization', () => {
    bootstrapAssembly();
    component.previewOpen.set(true);
    fixture.detectChanges();
    const editor = component.editorFrame!.nativeElement.contentWindow!;
    const viewer = component.viewerFrame!.nativeElement.contentWindow!;
    const reply: jasmine.Spy = spyOn(viewer, 'postMessage');
    spyOn(TestBed.inject(AuthService), 'getAccessToken').and.returnValue('staff');
    const request = (source: Window, origin: string, data = { type: 'REALESTATE3D_REQUEST_TOKEN' }) =>
      window.dispatchEvent(new MessageEvent('message', { source, origin, data }));
    request(editor, API_CONFIG.viewerBaseUrl);
    request(viewer, 'null');
    request(viewer, API_CONFIG.viewerBaseUrl + ':8443');
    request(viewer, API_CONFIG.studioBaseUrl, { type: 'studio:ready' });
    expect(reply).not.toHaveBeenCalled();
    request(viewer, API_CONFIG.viewerBaseUrl);
    expect(reply).toHaveBeenCalledOnceWith({ type: 'REALESTATE3D_AUTH_TOKEN', token: 'staff' }, API_CONFIG.viewerBaseUrl);
  });

  // =========================================================================
  // Precision Studio Assembly Specs
  // =========================================================================

  function flushMicrotasks(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  function dispatchFromEditor(data: Record<string, unknown>): void {
    const peer = component.editorFrame!.nativeElement.contentWindow!;
    window.dispatchEvent(
      new MessageEvent('message', {
        source: peer,
        origin: API_CONFIG.studioBaseUrl,
        data
      })
    );
  }

  function mockEditorBridge(
    handler: (type: string, payload: any, id?: string) => unknown
  ): jasmine.Spy {
    const peer = component.editorFrame!.nativeElement.contentWindow!;
    return spyOn(peer, 'postMessage').and.callFake((msg: any) => {
      if (msg && typeof msg.type === 'string' && typeof msg.id === 'string') {
        const result = handler(msg.type, msg.payload, msg.id);
        queueMicrotask(() => {
          dispatchFromEditor({
            type: 'studio:response',
            id: msg.id,
            data: result
          });
        });
      }
    });
  }

  it('preserves scaleAxes and realWidth/Depth/HeightMeters across load, inbound events, and PUT save round-trip', () => {
    const payload = createStudioPayload({
      assembly: {
        propertyId,
        status: 'Draft',
        version: 3,
        defaultInstanceId: 'inst-1',
        eyeHeightMeters: 1.6,
        rooms: [
          {
            instanceId: 'inst-1',
            sourceScanId: scan1Id,
            roomId: 'living_room',
            displayLabel: 'الصالة',
            sortOrder: 0,
            signedModelUrl: 'https://cdn.test/living_1.glb',
            gaussianCount: 450_000,
            transform: {
              position: [1, 0, 2],
              rotationEulerDeg: [0, 90, 0],
              scale: 1.2,
              scaleAxes: [1.5, 1.2, 0.9]
            },
            cropBounds: null,
            spawnPose: null,
            hotspots: [],
            visible: true,
            realWidthMeters: 4.5,
            realDepthMeters: 3.6,
            realHeightMeters: 2.7
          }
        ]
      }
    });

    bootstrapAssembly(payload);
    const loadedRoom = component.assembledRoomsMap().get('inst-1')!;
    expect(loadedRoom.transform.scaleAxes).toEqual([1.5, 1.2, 0.9]);
    expect(component.activeRoomDimensions()).toEqual({ width: 4.5, depth: 3.6, height: 2.7 });
    expect(component.isDirty()).toBe(false);

    // studio:assemblyLoaded updates dimensions without marking dirty
    dispatchFromEditor({
      type: 'studio:assemblyLoaded',
      loadedCount: 1,
      failedInstanceIds: [],
      totalTriangles: 450_000,
      roomDimensions: { 'inst-1': { width: 4.8, depth: 3.9, height: 2.8 } }
    });
    expect(component.activeRoomDimensions()).toEqual({ width: 4.8, depth: 3.9, height: 2.8 });
    expect(component.isDirty()).toBe(false);

    // studio:roomDimensionsChanged updates dimensions without marking dirty
    dispatchFromEditor({
      type: 'studio:roomDimensionsChanged',
      instanceId: 'inst-1',
      dimensions: { width: 4.6, depth: 3.7, height: 2.75 }
    });
    expect(component.activeRoomDimensions()).toEqual({ width: 4.6, depth: 3.7, height: 2.75 });
    expect(component.isDirty()).toBe(false);

    // studio:roomTransformChanged preserves scaleAxes and dimensions
    dispatchFromEditor({
      type: 'studio:roomTransformChanged',
      instanceId: 'inst-1',
      transform: {
        position: [1.5, 0, 2.5],
        rotationEulerDeg: [0, 90, 0],
        scale: 1.25,
        scaleAxes: [1.6, 1.25, 0.9]
      },
      dimensions: { width: 4.9, depth: 3.8, height: 2.85 },
      isFinal: true
    });
    expect(component.isDirty()).toBe(true);

    component.saveAssembly();
    const saveReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}`
    );
    expect(saveReq.request.body.rooms[0].transform.scaleAxes).toEqual([1.6, 1.25, 0.9]);
    expect(saveReq.request.body.rooms[0].realWidthMeters).toBe(4.9);
    expect(saveReq.request.body.rooms[0].realDepthMeters).toBe(3.8);
    expect(saveReq.request.body.rooms[0].realHeightMeters).toBe(2.85);
    saveReq.flush({ ...payload.assembly, version: 4 });
  });

  it('validates metric dimensions [0.05, 500] m, respects Lock Aspect Ratio, and supports Y = 0 floor leveling', async () => {
    bootstrapAssembly();
    const s1 = component.sessions()[0];
    component.addRoomFromSession(s1, s1.rooms[0]);
    const instId = component.activeInstanceId();

    dispatchFromEditor({
      type: 'studio:roomDimensionsChanged',
      instanceId: instId,
      dimensions: { width: 4.0, depth: 3.0, height: 2.8 }
    });
    fixture.detectChanges();

    const inspectorDe = fixture.debugElement.query(By.directive(RoomMetricInspectorComponent));
    const inspector = inspectorDe.componentInstance as RoomMetricInspectorComponent;

    expect(inspector.lockAspectRatio()).toBe(true);
    expect(inspector.validateMeterString('0')).toBeTruthy();
    expect(inspector.validateMeterString('-2')).toBeTruthy();
    expect(inspector.validateMeterString('0.01')).toBeTruthy();
    expect(inspector.validateMeterString('501')).toBeTruthy();
    expect(inspector.validateMeterString('abc')).toBeTruthy();
    expect(inspector.validateMeterString('3.5')).toBeNull();

    // Invalid width disables apply
    inspector.onWidthInput('0');
    fixture.detectChanges();
    expect(inspector.widthError()).toBeTruthy();
    expect(inspector.canApply()).toBe(false);

    const postSpy = mockEditorBridge((type) => {
      if (type === 'studio:setRoomMetricDimensions') {
        return {
          success: true,
          instanceId: instId,
          transform: { position: [0, 0, 0], rotationEulerDeg: [0, 0, 0], scale: 1.5, scaleAxes: [1.5, 1.5, 1.5] },
          dimensions: { width: 6.0, depth: 4.5, height: 4.2 }
        };
      }
      if (type === 'studio:alignFloorY') {
        return {
          success: true,
          instanceId: instId,
          rooms: [
            {
              instanceId: instId,
              transform: { position: [0, 0, 0], rotationEulerDeg: [0, 0, 0], scale: 1.5, scaleAxes: [1.5, 1.5, 1.5] },
              dimensions: { width: 6.0, depth: 4.5, height: 4.2 },
              worldMinY: 0
            }
          ],
          transform: { position: [0, 0, 0], rotationEulerDeg: [0, 0, 0], scale: 1.5, scaleAxes: [1.5, 1.5, 1.5] },
          worldMinY: 0
        };
      }
      return { success: true };
    });

    // Lock ON: editing width sends only widthMeters + lockAspectRatio: true
    inspector.onWidthInput('6.0');
    fixture.detectChanges();
    expect(inspector.canApply()).toBe(true);
    inspector.applyDimensions();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(postSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({
        type: 'studio:setRoomMetricDimensions',
        payload: { instanceId: instId, widthMeters: 6, lockAspectRatio: true }
      }),
      API_CONFIG.studioBaseUrl
    );

    // Lock OFF: editing width + depth (optional height blank) sends both without heightMeters
    inspector.onLockAspectRatioToggle(false);
    inspector.onWidthInput('5.0');
    inspector.onDepthInput('3.5');
    inspector.onHeightInput('');
    fixture.detectChanges();
    inspector.applyDimensions();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(postSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({
        type: 'studio:setRoomMetricDimensions',
        payload: { instanceId: instId, widthMeters: 5, depthMeters: 3.5, lockAspectRatio: false }
      }),
      API_CONFIG.studioBaseUrl
    );

    // Level selected & Level all
    await component.onAlignSelectedFloor(instId);
    expect(postSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({
        type: 'studio:alignFloorY',
        payload: { instanceId: instId, targetFloorY: 0 }
      }),
      API_CONFIG.studioBaseUrl
    );

    await component.onAlignAllFloors();
    expect(postSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({
        type: 'studio:alignFloorY',
        payload: { levelAll: true, targetFloorY: 0 }
      }),
      API_CONFIG.studioBaseUrl
    );
  });

  it('prevents self-docking, warns on non-orthogonal Yaw with 1-click 90° snap, and docks room', async () => {
    bootstrapAssembly();
    const s1 = component.sessions()[0];
    const s2 = component.sessions()[1];
    component.addRoomFromSession(s1, s1.rooms[0]);
    const room1Id = component.activeInstanceId();
    component.addRoomFromSession(s2, s2.rooms[1]);
    const room2Id = component.activeInstanceId();
    fixture.detectChanges();

    const dockDe = fixture.debugElement.query(By.directive(RoomDockPanelComponent));
    const dockPanel = dockDe.componentInstance as RoomDockPanelComponent;

    // Self-docking exclusion
    expect(dockPanel.availableTargets().map((t) => t.instanceId)).toEqual([room1Id]);
    expect(dockPanel.availableTargets().some((t) => t.instanceId === room2Id)).toBe(false);

    // Non-orthogonal Yaw warning (> 0.5 deg from nearest 90 deg)
    component.onTransformRotationChange(1, 89.2);
    fixture.detectChanges();
    expect(dockPanel.isActiveYawNonOrthogonal()).toBe(true);
    expect(dockDe.nativeElement.querySelector('[data-testid="non-orthogonal-yaw-warning"]')).toBeTruthy();

    const postSpy = mockEditorBridge((type) => {
      if (type === 'studio:dockRoom') {
        return {
          success: true,
          instanceId: room2Id,
          transform: { position: [3.2, 0, 0], rotationEulerDeg: [0, 90, 0], scale: 1 },
          dimensions: { width: 3.0, depth: 2.0, height: 2.8 },
          nonOrthogonalWarning: false
        };
      }
      return { success: true };
    });

    // 1-click Snap Yaw to 90°
    dockPanel.onSnapYawTo90();
    fixture.detectChanges();
    expect(component.assembledRoomsMap().get(room2Id)!.transform.rotationEulerDeg[1]).toBe(90);
    expect(dockPanel.isActiveYawNonOrthogonal()).toBe(false);
    expect(postSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({ type: 'studio:setRoomTransform' }),
      API_CONFIG.studioBaseUrl
    );

    // Dock room with side, alignment, offsetCm
    dockPanel.side.set('east');
    dockPanel.alignment.set('center');
    dockPanel.onOffsetChange('-10');
    fixture.detectChanges();
    dockPanel.onDockClick();
    await flushMicrotasks();

    expect(postSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({
        type: 'studio:dockRoom',
        payload: {
          instanceId: room2Id,
          targetInstanceId: room1Id,
          side: 'east',
          alignment: 'center',
          offsetCm: -10
        }
      }),
      API_CONFIG.studioBaseUrl
    );
    expect(component.assembledRoomsMap().get(room2Id)!.transform.position).toEqual([3.2, 0, 0]);
  });

  it('toggles 2D Top-Down mode, syncs hotspots via single effect, links bidirectional doorways, and detects stale pairs', async () => {
    bootstrapAssembly();
    const s1 = component.sessions()[0];
    const s2 = component.sessions()[1];
    component.addRoomFromSession(s1, s1.rooms[0]);
    const room1Id = component.activeInstanceId();
    component.addRoomFromSession(s2, s2.rooms[1]);
    const room2Id = component.activeInstanceId();
    component.hotspotTargetInstanceId.set(room1Id);
    fixture.detectChanges();

    let doorwayCall = 0;
    const postSpy = mockEditorBridge((type, payload) => {
      if (type === 'studio:setTopDownMode') {
        return { success: true, enabled: payload.enabled };
      }
      if (type === 'studio:computeDoorwayPair') {
        doorwayCall++;
        return {
          success: true,
          posA: [1.15, 1.2, doorwayCall],
          posB: [1.85, 1.2, doorwayCall],
          gapMeters: doorwayCall === 1 ? 0.8 : 0.0,
          isTouching: doorwayCall !== 1
        };
      }
      return { success: true };
    });

    dispatchFromEditor({ type: 'studio:ready' });
    fixture.detectChanges();

    // 2D Top-Down toggle + inbound sync
    await component.toggleTopDownMode(true);
    expect(component.topDownMode()).toBe(true);
    expect(postSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({ type: 'studio:setTopDownMode', payload: { enabled: true } }),
      API_CONFIG.studioBaseUrl
    );
    dispatchFromEditor({ type: 'studio:topDownModeChanged', enabled: false });
    expect(component.topDownMode()).toBe(false);

    // Link doorway (not touching -> warning toast, deterministic _a / _b hotspots, targetPose: null)
    component.linkDoorway();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(component.doorwayGapWarning()).toBeTruthy();
    const hsR2 = component.assembledRoomsMap().get(room2Id)!.hotspots;
    const hsR1 = component.assembledRoomsMap().get(room1Id)!.hotspots;
    expect(hsR2.length).toBe(1);
    expect(hsR1.length).toBe(1);
    expect(hsR2[0].id).toMatch(/^doorway_.+_a$/);
    expect(hsR1[0].id).toMatch(/^doorway_.+_b$/);
    expect(hsR2[0].targetPose).toBeNull();
    expect(hsR1[0].targetPose).toBeNull();
    expect(hsR2[0].label).toContain('الصالة');
    expect(hsR1[0].label).toContain('المطبخ');
    const hotspotSyncMsg = postSpy.calls
      .allArgs()
      .map((args) => args[0])
      .filter((msg) => msg?.type === 'studio:setAssemblyHotspots')
      .pop();
    expect(hotspotSyncMsg?.payload?.hotspots).toEqual(
      jasmine.arrayWithExactContents([
        jasmine.objectContaining({ id: hsR1[0].id, sourceInstanceId: room1Id, targetInstanceId: room2Id }),
        jasmine.objectContaining({ id: hsR2[0].id, sourceInstanceId: room2Id, targetInstanceId: room1Id })
      ])
    );

    // Duplicate doorway prompt -> update existing vs add second
    component.linkDoorway();
    expect(component.pendingDoorwayPrompt()).toBeTruthy();
    component.confirmUpdateExistingDoorway();
    await flushMicrotasks();
    expect(component.assembledRoomsMap().get(room2Id)!.hotspots.length).toBe(1);
    expect(component.assembledRoomsMap().get(room2Id)!.hotspots[0].position[2]).toBe(2);

    component.linkDoorway();
    component.confirmAddSecondDoorway();
    await flushMicrotasks();
    expect(component.assembledRoomsMap().get(room2Id)!.hotspots.length).toBe(2);

    // Moving linked room flags staleDoorwayPairs with 1-click update
    component.onTransformPositionChange(0, 4.0);
    fixture.detectChanges();
    const expectedPairKey = room1Id < room2Id ? `${room1Id}::${room2Id}` : `${room2Id}::${room1Id}`;
    expect(component.staleDoorwayPairs().has(expectedPairKey)).toBe(true);
    expect(fixture.debugElement.nativeElement.querySelector('[data-testid="stale-doorways-banner"]')).toBeTruthy();

    await component.updateStaleDoorwayPair(expectedPairKey);
    fixture.detectChanges();
    expect(component.staleDoorwayPairs().has(expectedPairKey)).toBe(false);
  });

  it('savePublishAndCopyLink saves when dirty or v0, passes expectedVersion, reuses active non-expiring link or creates 1-arg link', async () => {
    bootstrapAssembly();
    const s1 = component.sessions()[0];
    component.addRoomFromSession(s1, s1.rooms[0]);

    const writeTextSpy = jasmine.createSpy('writeText').and.returnValue(Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextSpy }
    });

    const flowPromise = component.savePublishAndCopyLink();

    // 1. PUT /assembly (dirty / v0)
    const saveReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}`
    );
    saveReq.flush({ propertyId, status: 'Draft', version: 1, eyeHeightMeters: 1.6, rooms: [] });
    await flushMicrotasks();

    // 2. POST /assembly/publish with { expectedVersion: 1 }
    const pubReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.publishAssembly(propertyId)}`
    );
    expect(pubReq.request.body).toEqual({ expectedVersion: 1 });
    pubReq.flush({
      propertyId,
      assemblyStatus: 'Published',
      propertyStatus: 'Active',
      version: 1,
      publishedAt: '2026-12-13T10:00:00Z'
    });
    await flushMicrotasks();

    // 3. GET share-links -> only an expiring (< 60s) link and inactive link -> must call 1-arg createShareLink
    const linksReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.shareLinks(propertyId)}`
    );
    linksReq.flush([
      {
        id: 'l1',
        propertyId,
        token: 'expiring-soon',
        isActive: true,
        expiresAt: new Date(Date.now() + 30_000).toISOString(),
        viewCount: 0,
        createdBy: 'u1',
        createdAt: '2026-12-13T09:00:00Z'
      },
      {
        id: 'l2',
        propertyId,
        token: 'inactive-link',
        isActive: false,
        expiresAt: null,
        viewCount: 0,
        createdBy: 'u1',
        createdAt: '2026-12-13T09:30:00Z'
      }
    ]);
    await flushMicrotasks();

    const createReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.createShareLink(propertyId)}`
    );
    expect(createReq.request.body).toEqual({});
    createReq.flush({
      id: 'l3',
      propertyId,
      token: 'fresh-tok-123',
      isActive: true,
      expiresAt: null,
      viewCount: 0,
      createdBy: 'u1',
      createdAt: '2026-12-13T10:00:01Z'
    });

    await flowPromise;
    expect(component.assemblyStatus()).toBe('Published');
    expect(writeTextSpy).toHaveBeenCalledWith(`${API_CONFIG.publicShareBaseUrl}/v/fresh-tok-123`);
    expect(component.linkCopiedToast()).toBe(`${API_CONFIG.publicShareBaseUrl}/v/fresh-tok-123`);

    // Second run when clean and v1 -> skips save, reuses latest valid share link
    writeTextSpy.calls.reset();
    const reusePromise = component.savePublishAndCopyLink();
    const pubReq2 = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.publishAssembly(propertyId)}`
    );
    expect(pubReq2.request.body).toEqual({ expectedVersion: 1 });
    pubReq2.flush({
      propertyId,
      assemblyStatus: 'Published',
      propertyStatus: 'Active',
      version: 1,
      publishedAt: '2026-12-13T10:01:00Z'
    });
    await flushMicrotasks();

    const linksReq2 = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.shareLinks(propertyId)}`
    );
    linksReq2.flush([
      {
        id: 'l-new',
        propertyId,
        token: 'latest-reusable-tok',
        isActive: true,
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
        viewCount: 0,
        createdBy: 'u1',
        createdAt: '2026-12-13T10:00:00Z'
      },
      {
        id: 'l-old',
        propertyId,
        token: 'older-tok',
        isActive: true,
        expiresAt: null,
        viewCount: 1,
        createdBy: 'u1',
        createdAt: '2026-12-12T10:00:00Z'
      }
    ]);
    await reusePromise;
    expect(writeTextSpy).toHaveBeenCalledWith(`${API_CONFIG.publicShareBaseUrl}/v/latest-reusable-tok`);
  });

  it('isolates share-link failures with Retry Copy Link (no re-publish) and falls back to inline URL on clipboard rejection', async () => {
    const payload = createStudioPayload({
      assembly: {
        propertyId,
        status: 'Draft',
        version: 2,
        defaultInstanceId: 'inst-1',
        eyeHeightMeters: 1.6,
        rooms: [
          {
            instanceId: 'inst-1',
            sourceScanId: scan1Id,
            roomId: 'living_room',
            displayLabel: 'الصالة',
            sortOrder: 0,
            signedModelUrl: 'https://cdn.test/living_1.glb',
            transform: { position: [0, 0, 0], rotationEulerDeg: [0, 0, 0], scale: 1 },
            visible: true
          }
        ]
      }
    });
    bootstrapAssembly(payload);

    const writeTextSpy = jasmine
      .createSpy('writeText')
      .and.returnValue(Promise.reject(new DOMException('NotAllowedError')));
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextSpy }
    });

    const p1 = component.savePublishAndCopyLink();
    const pubReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.publishAssembly(propertyId)}`
    );
    pubReq.flush({
      propertyId,
      assemblyStatus: 'Published',
      propertyStatus: 'Active',
      version: 2,
      publishedAt: '2026-12-13T10:00:00Z'
    });
    await flushMicrotasks();

    // Share-link fetch fails
    const linksReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.shareLinks(propertyId)}`
    );
    linksReq.flush({ detail: 'Share error' }, { status: 500, statusText: 'Server Error' });
    await p1;

    expect(component.assemblyStatus()).toBe('Published');
    expect(component.shareCopyError()).toBeTruthy();

    // Retry Copy Link must NOT re-publish; only calls share-links and falls back to manualCopyUrl on clipboard reject
    const retryPromise = component.retryCopyShareLink();
    httpTesting.expectNone(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.publishAssembly(propertyId)}`);
    const linksReqRetry = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.shareLinks(propertyId)}`
    );
    linksReqRetry.flush([
      {
        id: 'l-ok',
        propertyId,
        token: 'fallback-tok',
        isActive: true,
        expiresAt: null,
        viewCount: 0,
        createdBy: 'u1',
        createdAt: '2026-12-13T10:00:00Z'
      }
    ]);
    await retryPromise;
    fixture.detectChanges();

    expect(component.shareCopyError()).toBeNull();
    expect(component.manualCopyUrl()).toBe(`${API_CONFIG.publicShareBaseUrl}/v/fallback-tok`);
    expect(fixture.debugElement.nativeElement.querySelector('[data-testid="manual-copy-fallback"]')).toBeTruthy();
  });

  it('handles clean vs dirty 409 Conflict non-destructively using GET ?limit=1 version refresh', async () => {
    const initial = createStudioPayload({
      assembly: {
        propertyId,
        status: 'Draft',
        version: 1,
        defaultInstanceId: 'inst-1',
        eyeHeightMeters: 1.6,
        rooms: [
          {
            instanceId: 'inst-1',
            sourceScanId: scan1Id,
            roomId: 'living_room',
            displayLabel: 'الصالة',
            sortOrder: 0,
            signedModelUrl: 'https://cdn.test/living_1.glb',
            transform: { position: [0, 0, 0], rotationEulerDeg: [0, 0, 0], scale: 1 },
            visible: true
          }
        ]
      }
    });
    bootstrapAssembly(initial);

    // 1. Clean stale tab -> 409 on publish shows ONLY Reload latest version
    component.publishAssembly();
    const cleanPub = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.publishAssembly(propertyId)}`
    );
    cleanPub.flush({ detail: 'Stale version' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(component.isDirty()).toBe(false);
    expect(component.conflictError()).toBeTruthy();
    expect(fixture.debugElement.nativeElement.querySelector('[data-testid="conflict-reload-only-btn"]')).toBeTruthy();
    expect(fixture.debugElement.nativeElement.querySelector('[data-testid="conflict-refresh-save-btn"]')).toBeNull();

    // 2. Dirty tab -> 409 retains assembledRoomsMap and offers Refresh Version & Save vs Discard
    component.conflictError.set(null);
    component.onTransformPositionChange(0, 9.25);
    expect(component.isDirty()).toBe(true);

    const savePublishPromise = component.savePublishAndCopyLink();
    const conflictSave = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}`
    );
    conflictSave.flush({ detail: 'Version conflict' }, { status: 409, statusText: 'Conflict' });
    await savePublishPromise;
    fixture.detectChanges();

    expect(component.conflictError()).toBeTruthy();
    expect(component.isDirty()).toBe(true);
    expect(component.assembledRoomsMap().get('inst-1')!.transform.position[0]).toBe(9.25);
    expect(fixture.debugElement.nativeElement.querySelector('[data-testid="conflict-refresh-save-btn"]')).toBeTruthy();
    expect(fixture.debugElement.nativeElement.querySelector('[data-testid="conflict-discard-reload-btn"]')).toBeTruthy();

    // Click "Refresh version & save my edits" -> GET ?limit=1 reads version 5 without losing local edits, then retries save+publish+copy
    component.refreshVersionAndSaveEdits();
    expect(component.conflictActionInFlight()).toBe(true);
    const versionReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}?limit=1`
    );
    versionReq.flush(
      createStudioPayload({
        assembly: { ...initial.assembly, version: 5, rooms: [] }
      })
    );

    expect(component.conflictActionInFlight()).toBe(false);
    expect(component.expectedVersion()).toBe(5);
    expect(component.assembledRoomsMap().get('inst-1')!.transform.position[0]).toBe(9.25);

    const retrySave = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}`
    );
    expect(retrySave.request.body.expectedVersion).toBe(5);
    expect(retrySave.request.body.rooms[0].transform.position[0]).toBe(9.25);
    retrySave.flush({ ...initial.assembly, version: 6 });
    await flushMicrotasks();

    const retryPub = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.publishAssembly(propertyId)}`
    );
    expect(retryPub.request.body).toEqual({ expectedVersion: 6 });
    retryPub.flush({
      propertyId,
      assemblyStatus: 'Published',
      propertyStatus: 'Active',
      version: 6,
      publishedAt: '2026-12-13T10:05:00Z'
    });
    await flushMicrotasks();

    const retryLinks = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.shareLinks(propertyId)}`
    );
    retryLinks.flush([
      {
        id: 'l-final',
        propertyId,
        token: 'final-tok',
        isActive: true,
        expiresAt: null,
        viewCount: 0,
        createdBy: 'u1',
        createdAt: '2026-12-13T10:05:00Z'
      }
    ]);
    await flushMicrotasks();
  });

  it('skips duplicate studio:setAssemblyHotspots on transform/crop edits and skips redundant map clone on identical inbound transform (MED-03)', () => {
    bootstrapAssembly();
    const s1 = component.sessions()[0];
    component.addRoomFromSession(s1, s1.rooms[0]);
    const instId = component.activeInstanceId();

    const postSpy = mockEditorBridge(() => ({ success: true }));
    dispatchFromEditor({ type: 'studio:ready' });
    fixture.detectChanges();

    const hotspotCallsAfterReady = postSpy.calls
      .allArgs()
      .filter((args) => args[0]?.type === 'studio:setAssemblyHotspots').length;
    expect(hotspotCallsAfterReady).toBe(1);

    // Transform edit without changing hotspots -> must NOT re-emit studio:setAssemblyHotspots
    dispatchFromEditor({
      type: 'studio:roomTransformChanged',
      instanceId: instId,
      transform: { position: [2, 0, 0], rotationEulerDeg: [0, 0, 0], scale: 1 },
      isFinal: true
    });
    fixture.detectChanges();

    // Crop edit without changing hotspots -> must NOT re-emit studio:setAssemblyHotspots
    component.cropMinX.set(-3);
    component.onCropBoxChange(true);
    fixture.detectChanges();

    const hotspotCallsAfterEdits = postSpy.calls
      .allArgs()
      .filter((args) => args[0]?.type === 'studio:setAssemblyHotspots').length;
    expect(hotspotCallsAfterEdits).toBe(1);

    // Identical inbound transform -> early-outs without cloning assembledRoomsMap
    const mapBeforeDup = component.assembledRoomsMap();
    dispatchFromEditor({
      type: 'studio:roomTransformChanged',
      instanceId: instId,
      transform: { position: [2, 0, 0], rotationEulerDeg: [0, 0, 0], scale: 1 },
      isFinal: true
    });
    expect(component.assembledRoomsMap()).toBe(mapBeforeDup);
  });

  it('ignores concurrent savePublishAndCopyLink and saveAssembly calls while already in-flight (MED-06)', async () => {
    bootstrapAssembly();
    const s1 = component.sessions()[0];
    component.addRoomFromSession(s1, s1.rooms[0]);

    const firstFlow = component.savePublishAndCopyLink();
    expect(component.publishing()).toBe(true);

    // Re-entrant calls while publishing() === true must be ignored
    const secondFlow = component.savePublishAndCopyLink();
    component.saveAssembly();
    component.publishAssembly();

    const saveReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}`
    );
    saveReq.flush({ propertyId, status: 'Draft', version: 1, eyeHeightMeters: 1.6, rooms: [] });
    await flushMicrotasks();

    const pubReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.publishAssembly(propertyId)}`
    );
    pubReq.flush({
      propertyId,
      assemblyStatus: 'Published',
      propertyStatus: 'Active',
      version: 1,
      publishedAt: '2026-12-13T10:00:00Z'
    });
    await flushMicrotasks();

    const linksReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.shareLinks(propertyId)}`
    );
    linksReq.flush([
      {
        id: 'l-reentrant',
        propertyId,
        token: 'tok-reentrant',
        isActive: true,
        expiresAt: null,
        viewCount: 0,
        createdBy: 'u1',
        createdAt: '2026-12-13T10:00:00Z'
      }
    ]);
    await Promise.all([firstFlow, secondFlow]);
  });

  it('uses currentVersion from 409 ProblemDetails without issuing GET ?limit=1 during dirty-tab conflict recovery (MED-05)', async () => {
    const initial = createStudioPayload({
      assembly: {
        propertyId,
        status: 'Draft',
        version: 1,
        defaultInstanceId: 'inst-1',
        eyeHeightMeters: 1.6,
        rooms: [
          {
            instanceId: 'inst-1',
            sourceScanId: scan1Id,
            roomId: 'living_room',
            displayLabel: 'الصالة',
            sortOrder: 0,
            signedModelUrl: 'https://cdn.test/living_1.glb',
            transform: { position: [0, 0, 0], rotationEulerDeg: [0, 0, 0], scale: 1 },
            visible: true
          }
        ]
      }
    });
    bootstrapAssembly(initial);

    component.onTransformPositionChange(0, 8.5);
    expect(component.isDirty()).toBe(true);

    const p = component.savePublishAndCopyLink();
    const save409 = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}`
    );
    save409.flush(
      { detail: 'Conflict', currentVersion: 5 },
      { status: 409, statusText: 'Conflict' }
    );
    await p;

    expect(component.conflictError()).toBeTruthy();

    // Refresh & save must NOT issue GET /assembly?limit=1 when currentVersion was provided
    component.refreshVersionAndSaveEdits();
    httpTesting.expectNone(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}?limit=1`
    );

    const retrySave = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}`
    );
    expect(retrySave.request.body.expectedVersion).toBe(5);
    expect(retrySave.request.body.rooms[0].transform.position[0]).toBe(8.5);
    retrySave.flush({ ...initial.assembly, version: 6 });
    await flushMicrotasks();

    const retryPub = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.publishAssembly(propertyId)}`
    );
    expect(retryPub.request.body).toEqual({ expectedVersion: 6 });
    retryPub.flush({
      propertyId,
      assemblyStatus: 'Published',
      propertyStatus: 'Active',
      version: 6,
      publishedAt: '2026-12-13T10:10:00Z'
    });
    await flushMicrotasks();

    const linksReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.shareLinks(propertyId)}`
    );
    linksReq.flush([
      {
        id: 'l-med05',
        propertyId,
        token: 'tok-med05',
        isActive: true,
        expiresAt: null,
        viewCount: 0,
        createdBy: 'u1',
        createdAt: '2026-12-13T10:10:00Z'
      }
    ]);
    await flushMicrotasks();
    expect(component.expectedVersion()).toBe(6);
  });

  it('enforces 15/room and 60/property furniture caps, clamps scale [0.1..5.0], and snaps furniture to floor', () => {
    bootstrapAssembly();
    const s1 = component.sessions()[0];
    const s2 = component.sessions()[1];
    component.addRoomFromSession(s1, s1.rooms[0]);
    const room1 = component.activeInstanceId();

    const postSpy = mockEditorBridge(() => ({ success: true }));

    const sampleAsset = (id: string) => ({
      id,
      tenantId: 't1',
      isShared: false,
      name: `Sofa ${id}`,
      category: 'Sofa',
      signedModelUrl: `https://cdn.test/${id}.glb`,
      signedThumbnailUrl: null,
      defaultWidthMeters: 2,
      defaultDepthMeters: 1,
      defaultHeightMeters: 0.9,
      fileSizeBytes: 1024,
      isActive: true,
      createdAt: '2026-12-13T10:00:00Z'
    });

    // Add 15 items to room1 -> 16th item blocked
    for (let i = 0; i < 15; i++) {
      component.onSpawnFurniture(sampleAsset(`f-${i}`));
    }
    expect(component.stagedFurniture().length).toBe(15);

    component.onSpawnFurniture(sampleAsset('f-over-room'));
    expect(component.stagedFurniture().length).toBe(15);
    expect(component.error()).toContain('15');

    // Scale clamp [0.1..5.0]
    const firstItem = component.stagedFurniture()[0];
    component.onUpdateFurnitureTransform({
      instanceId: firstItem.instanceId,
      transform: { position: [1, 0, 1], rotationEulerDeg: [0, 90, 0], scale: 12.5 }
    });
    expect(component.stagedFurniture()[0].transform.scale).toBe(5.0);

    component.onUpdateFurnitureTransform({
      instanceId: firstItem.instanceId,
      transform: { position: [1, 0, 1], rotationEulerDeg: [0, 90, 0], scale: 0.01 }
    });
    expect(component.stagedFurniture()[0].transform.scale).toBe(0.1);

    // Snap to floor dispatches studio:snapFurnitureToFloor and locks Y; unlock syncs floorLocked: false to editor
    component.onToggleFurnitureFloorLock({ instanceId: firstItem.instanceId, floorLocked: false });
    expect(component.furnitureFloorLockedMap()[firstItem.instanceId]).toBe(false);
    expect(postSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({
        type: 'studio:updateFurnitureTransform',
        payload: jasmine.objectContaining({
          instanceId: firstItem.instanceId,
          floorLocked: false
        })
      }),
      API_CONFIG.studioBaseUrl
    );
    component.onSnapFurnitureToFloor(firstItem.instanceId);
    expect(component.furnitureFloorLockedMap()[firstItem.instanceId]).toBe(true);
    expect(postSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({
        type: 'studio:snapFurnitureToFloor',
        payload: { instanceId: firstItem.instanceId }
      }),
      API_CONFIG.studioBaseUrl
    );

    // Fill 4 rooms to reach 60 total, then 61st blocked
    for (let rIdx = 0; rIdx < 3; rIdx++) {
      component.addRoomFromSession(s2, s2.rooms[1]);
      for (let i = 0; i < 15; i++) {
        component.onSpawnFurniture(sampleAsset(`r${rIdx}-${i}`));
      }
    }
    expect(component.stagedFurniture().length).toBe(60);

    // 5th room still cannot exceed 60 total
    component.addRoomFromSession(s1, s1.rooms[0]);
    component.onSpawnFurniture(sampleAsset('over-60'));
    expect(component.stagedFurniture().length).toBe(60);
    expect(component.error()).toContain('60');
    expect(component.assembledRoomsMap().has(room1)).toBe(true);
  });

  it('prompts on room delete when staged furniture exists, cascades removals, and persists stagedFurniture on PUT save', () => {
    const initial = createStudioPayload({
      assembly: {
        propertyId,
        status: 'Draft',
        version: 2,
        defaultInstanceId: 'inst-1',
        eyeHeightMeters: 1.6,
        rooms: [
          {
            instanceId: 'inst-1',
            sourceScanId: scan1Id,
            roomId: 'living_room',
            displayLabel: 'الصالة',
            sortOrder: 0,
            signedModelUrl: 'https://cdn.test/living_1.glb',
            transform: { position: [0, 0, 0], rotationEulerDeg: [0, 0, 0], scale: 1 },
            visible: true
          },
          {
            instanceId: 'inst-2',
            sourceScanId: scan2Id,
            roomId: 'kitchen',
            displayLabel: 'المطبخ',
            sortOrder: 1,
            signedModelUrl: 'https://cdn.test/kitchen.glb',
            transform: { position: [4, 0, 0], rotationEulerDeg: [0, 0, 0], scale: 1 },
            visible: true
          }
        ],
        stagedFurniture: [
          {
            instanceId: 'furn-1',
            furnitureAssetId: 'asset-1',
            roomInstanceId: 'inst-1',
            transform: { position: [1, 0, 1], rotationEulerDeg: [0, 45, 0], scale: 1 },
            label: 'كنبة الصالة',
            signedModelUrl: 'https://cdn.test/sofa.glb'
          },
          {
            instanceId: 'furn-2',
            furnitureAssetId: 'asset-2',
            roomInstanceId: 'inst-2',
            transform: { position: [4.5, 0, 0.5], rotationEulerDeg: [0, 0, 0], scale: 1 },
            label: 'طاولة المطبخ',
            signedModelUrl: 'https://cdn.test/table.glb'
          }
        ]
      }
    });

    bootstrapAssembly(initial);
    expect(component.stagedFurniture().length).toBe(2);

    const postSpy = mockEditorBridge(() => ({ success: true }));
    dispatchFromEditor({ type: 'studio:ready' });
    expect(postSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({
        type: 'studio:loadStagedFurniture'
      }),
      API_CONFIG.studioBaseUrl
    );

    // Cancel confirmation -> room and furniture remain intact
    const confirmSpy = spyOn(window, 'confirm').and.returnValue(false);
    component.removeAssemblyRoom('inst-1');
    expect(confirmSpy).toHaveBeenCalled();
    expect(component.assembledRoomsMap().has('inst-1')).toBe(true);
    expect(component.stagedFurniture().length).toBe(2);

    // Confirm deletion -> room + room's furniture removed + studio:removeFurniture sent
    confirmSpy.and.returnValue(true);
    component.removeAssemblyRoom('inst-1');
    expect(component.assembledRoomsMap().has('inst-1')).toBe(false);
    expect(component.stagedFurniture().map((f) => f.instanceId)).toEqual(['furn-2']);
    expect(postSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({
        type: 'studio:removeFurniture',
        payload: { instanceId: 'furn-1' }
      }),
      API_CONFIG.studioBaseUrl
    );

    // Save persists remaining stagedFurniture[]
    component.saveAssembly();
    const saveReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}`
    );
    expect(saveReq.request.body.stagedFurniture.length).toBe(1);
    expect(saveReq.request.body.stagedFurniture[0].instanceId).toBe('furn-2');
    saveReq.flush({ ...initial.assembly, version: 3 });
  });

  it('refreshes expired catalog signed URLs after 15 minutes before spawning furniture in the Furniture tab', async () => {
    bootstrapAssembly();
    const s1 = component.sessions()[0];
    component.addRoomFromSession(s1, s1.rooms[0]);

    component.switchStudioTab('furniture');
    fixture.detectChanges();

    const catalogReq1 = httpTesting.expectOne(
      (r) => r.url === `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.furniture.list}`
    );
    catalogReq1.flush({
      items: [
        {
          id: 'asset-ttl-1',
          tenantId: 't1',
          isShared: false,
          name: 'مصباح أرضي',
          category: 'Lighting',
          signedModelUrl: 'https://cdn.test/lamp-old.glb',
          defaultWidthMeters: 0.4,
          defaultDepthMeters: 0.4,
          defaultHeightMeters: 1.6,
          fileSizeBytes: 500_000,
          isActive: true,
          createdAt: '2026-12-13T10:00:00Z'
        }
      ],
      page: 1,
      pageSize: 50,
      totalPages: 1,
      totalCount: 1,
      hasPreviousPage: false,
      hasNextPage: false
    });
    await flushMicrotasks();
    fixture.detectChanges();

    const panelDe = fixture.debugElement.query(By.css('app-furniture-staging-panel'));
    const panel = panelDe.componentInstance;
    // Simulate > 15 minutes elapsed
    panel.lastFetchedAtMs.set(Date.now() - 16 * 60 * 1000);

    const postSpy = mockEditorBridge(() => ({ success: true }));
    const clickPromise = panel.onCatalogItemClick(panel.catalogAssets()[0]);

    const catalogReq2 = httpTesting.expectOne(
      (r) => r.url === `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.furniture.list}`
    );
    catalogReq2.flush({
      items: [
        {
          id: 'asset-ttl-1',
          tenantId: 't1',
          isShared: false,
          name: 'مصباح أرضي',
          category: 'Lighting',
          signedModelUrl: 'https://cdn.test/lamp-fresh.glb',
          defaultWidthMeters: 0.4,
          defaultDepthMeters: 0.4,
          defaultHeightMeters: 1.6,
          fileSizeBytes: 500_000,
          isActive: true,
          createdAt: '2026-12-13T10:00:00Z'
        }
      ],
      page: 1,
      pageSize: 50,
      totalPages: 1,
      totalCount: 1,
      hasPreviousPage: false,
      hasNextPage: false
    });
    await clickPromise;

    expect(postSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({
        type: 'studio:addFurniture',
        payload: jasmine.objectContaining({
          furnitureAssetId: 'asset-ttl-1',
          signedModelUrl: 'https://cdn.test/lamp-fresh.glb'
        })
      }),
      API_CONFIG.studioBaseUrl
    );
  });

  it('renders zero emojis across wrapper and panels and cancels placement/prompt on Escape', () => {
    bootstrapAssembly();
    const text = (fixture.nativeElement.textContent || '') as string;
    expect(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text)).toBeFalse();

    component.isPlacingHotspot.set(true);
    component.pendingDoorwayPrompt.set({ sourceId: 'a', targetId: 'b', existingPairId: 'p1' });
    component.onEscapeKey();
    expect(component.pendingDoorwayPrompt()).toBeNull();
    expect(component.isPlacingHotspot()).toBeTrue();

    component.onEscapeKey();
    expect(component.isPlacingHotspot()).toBeFalse();
  });

  it('toggles inspector drawer via Tab, passes embed=1 in editor URL, and ignores shortcuts inside inputs', () => {
    bootstrapAssembly();
    const iframeSrc = component.editorFrame!.nativeElement.getAttribute('src') || '';
    expect(iframeSrc).toContain('embed=1');

    const initialOpen = component.inspectorOpen();
    component.onDocumentKeyDown(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }));
    expect(component.inspectorOpen()).toBe(!initialOpen);

    // Shortcuts ignored inside <input>
    const inputEl = document.createElement('input');
    document.body.appendChild(inputEl);
    try {
      const modeBefore = component.gizmoMode();
      const inputEvt = new KeyboardEvent('keydown', { key: 'r', cancelable: true });
      Object.defineProperty(inputEvt, 'target', { value: inputEl });
      component.onDocumentKeyDown(inputEvt);
      expect(component.gizmoMode()).toBe(modeBefore);
    } finally {
      inputEl.remove();
    }

    // Outside input, shortcuts trigger gizmo changes
    component.onDocumentKeyDown(new KeyboardEvent('keydown', { key: 'r' }));
    expect(component.gizmoMode()).toBe('rotate');
    component.onDocumentKeyDown(new KeyboardEvent('keydown', { key: 'v' }));
    expect(component.gizmoMode()).toBe('none');
    component.onDocumentKeyDown(new KeyboardEvent('keydown', { key: 'g' }));
    expect(component.gizmoMode()).toBe('translate');
  });

  it('manages a 25-step Undo/Redo snapshot stack and quick ±90° Y rotation', () => {
    bootstrapAssembly();
    const s1 = component.sessions()[0];
    component.addRoomFromSession(s1, s1.rooms[0]);
    const instId = component.activeInstanceId();

    const postSpy = mockEditorBridge(() => ({ success: true }));

    // Quick ±90° Y rotation
    component.quickRotateActiveYaw(90);
    expect(component.assembledRoomsMap().get(instId)!.transform.rotationEulerDeg[1]).toBe(90);
    component.quickRotateActiveYaw(-90);
    expect(component.assembledRoomsMap().get(instId)!.transform.rotationEulerDeg[1]).toBe(0);

    // Undo / Redo restores exact transforms and syncs to iframe
    component.undo();
    expect(component.assembledRoomsMap().get(instId)!.transform.rotationEulerDeg[1]).toBe(90);
    component.redo();
    expect(component.assembledRoomsMap().get(instId)!.transform.rotationEulerDeg[1]).toBe(0);
    expect(postSpy).toHaveBeenCalledWith(
      jasmine.objectContaining({ type: 'studio:setRoomTransform' }),
      API_CONFIG.studioBaseUrl
    );

    // Enforce 25-step cap
    for (let i = 1; i <= 30; i++) {
      component.onTransformPositionChange(0, i);
    }
    expect(component.undoCount()).toBe(25);
  });

  it('separates failed/empty (0 GLB) sessions into collapsed incomplete sessions group and sends focus/grid commands', () => {
    const failedScanId = 'scan-failed-0000';
    bootstrapAssembly(
      createStudioPayload({
        sessions: [
          ...createStudioPayload().sessions,
          {
            scanJobId: failedScanId,
            captureMode: 'RoomByRoom',
            status: 'Failed',
            createdAt: '2026-12-20T10:00:00Z',
            completedGlbRoomsCount: 0,
            rooms: [
              {
                scanJobId: failedScanId,
                roomId: 'broken',
                roomLabel: 'غرفة فاشلة',
                sortOrder: 0,
                status: 'Failed',
                outputR2Key: null,
                signedModelUrl: null,
                gaussianCount: 0,
                isGlb: false,
                isSelectable: false
              }
            ]
          }
        ]
      })
    );

    expect(component.completeSessions().length).toBe(2);
    expect(component.incompleteSessions().map((s) => s.scanJobId)).toEqual([failedScanId]);
    const incompleteEl = fixture.debugElement.nativeElement.querySelector(
      '[data-testid="incomplete-sessions-group"]'
    ) as HTMLDetailsElement | null;
    expect(incompleteEl).toBeTruthy();
    expect(incompleteEl!.open).toBeFalse();

    const postSpy = mockEditorBridge(() => ({ ok: true }));
    component.focusActiveRoom();
    expect(postSpy).toHaveBeenCalledWith(
      { type: 'studio:focusActiveRoom', payload: {} },
      API_CONFIG.studioBaseUrl
    );

    component.focusAllRooms();
    expect(postSpy).toHaveBeenCalledWith(
      { type: 'studio:focusAllRooms', payload: {} },
      API_CONFIG.studioBaseUrl
    );

    expect(component.gridVisible()).toBeTrue();
    component.toggleGridVisible();
    expect(component.gridVisible()).toBeFalse();
    expect(postSpy).toHaveBeenCalledWith(
      { type: 'studio:setGridVisible', payload: { visible: false } },
      API_CONFIG.studioBaseUrl
    );
  });

  it('clears stale furniture selection when switching rooms via studio:roomSelected or inspector list', () => {
    bootstrapAssembly();
    const s1 = component.sessions()[0];
    component.addRoomFromSession(s1, s1.rooms[0]);
    const room1 = component.activeInstanceId();
    component.addRoomFromSession(s1, s1.rooms[1]);
    const room2 = component.activeInstanceId();

    component.selectedFurnitureId.set('furn-1');
    component.stagedFurniture.set([
      {
        instanceId: 'furn-1',
        furnitureAssetId: 'fa-1',
        roomInstanceId: room2,
        label: 'كنبة',
        transform: { position: [0, 0, 0], rotationEulerDeg: [0, 0, 0], scale: 1 }
      }
    ]);
    expect(component.activeSelectionKind()).toBe('furniture');

    // Simulate inbound click-select from 3D viewport
    const editorWin = component.editorFrame!.nativeElement.contentWindow!;
    window.dispatchEvent(
      new MessageEvent('message', {
        source: editorWin,
        origin: API_CONFIG.studioBaseUrl,
        data: { type: 'studio:roomSelected', instanceId: room1 }
      })
    );
    expect(component.activeInstanceId()).toBe(room1);
    expect(component.selectedFurnitureId()).toBeNull();
    expect(component.activeSelectionKind()).toBe('room');

    // Also clear when selecting another room from the inspector list
    component.selectedFurnitureId.set('furn-1');
    component.selectAssemblyRoom(room2, false);
    expect(component.activeInstanceId()).toBe(room2);
    expect(component.selectedFurnitureId()).toBeNull();
    expect(component.activeSelectionKind()).toBe('room');
  });
});
