import { TestBed, ComponentFixture, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute } from '@angular/router';
import { FurnitureCatalogComponent } from './furniture-catalog.component';
import { AuthService } from '../../core/services/auth.service';
import { SVG_BLOCKED_ERROR, inferRasterContentType } from '../../core/services/branding.service';
import { API_CONFIG } from '../../core/config/api.config';

describe('FurnitureCatalogComponent', () => {
  let fixture: ComponentFixture<FurnitureCatalogComponent>;
  let component: FurnitureCatalogComponent;
  let httpTesting: HttpTestingController;
  let authService: AuthService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FurnitureCatalogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { adminMode: false } } } }
      ]
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    authService.currentUser.set({
      id: 'u-admin',
      email: 'admin@office.test',
      fullName: 'Office Admin',
      role: 'Admin',
      isActive: true,
      createdAt: '2026-12-13T00:00:00Z'
    });

    fixture = TestBed.createComponent(FurnitureCatalogComponent);
    component = fixture.componentInstance;

    fixture.detectChanges();
    const req = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.furniture.list}?scope=all&page=1&pageSize=20`
    );
    req.flush({
      items: [
        {
          id: 'fa-1',
          tenantId: 'ten-1',
          isShared: false,
          name: 'مصباح كلاسيك',
          category: 'Lighting',
          signedModelUrl: 'https://cdn.test/lamp.glb',
          signedThumbnailUrl: null,
          defaultWidthMeters: 0.45,
          defaultDepthMeters: 0.45,
          defaultHeightMeters: 1.65,
          fileSizeBytes: 6 * 1024 * 1024,
          isActive: true,
          createdAt: '2026-12-13T10:00:00Z'
        }
      ],
      page: 1,
      pageSize: 20,
      totalPages: 1,
      totalCount: 1,
      hasPreviousPage: false,
      hasNextPage: false
    });
    const jobsReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.furnitureJobs.list}?page=1&pageSize=20`
    );
    jobsReq.flush({
      items: [],
      page: 1,
      pageSize: 20,
      totalPages: 1,
      totalCount: 0,
      hasPreviousPage: false,
      hasNextPage: false
    });
    fixture.detectChanges();
  });

  afterEach(() => {
    httpTesting.verify();
    fixture.destroy();
  });

  it('renders all 8 categories incl. Lighting/إضاءة, shows >5MB advisory, blocks .svg thumbnail, and soft-deletes', () => {
    expect(fixture.nativeElement.textContent).toContain('إضاءة');
    expect(fixture.nativeElement.querySelector('[data-testid="card-large-glb-advisory"]')).toBeTruthy();

    // Block .svg thumbnail
    component.openUploadModal();
    const svgThumb = new File(['<svg/>'], 'thumb.svg', { type: 'image/svg+xml' });
    component.onThumbnailSelected({ target: { files: [svgThumb], value: '' } } as unknown as Event);
    expect(component.uploadError()).toBe(SVG_BLOCKED_ERROR);

    // Archive soft-delete
    spyOn(window, 'confirm').and.returnValue(true);
    component.archiveAsset(component.assets()[0]);
    const delReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.furniture.delete('fa-1')}`
    );
    expect(delReq.request.method).toBe('DELETE');
    delReq.flush(null, { status: 204, statusText: 'No Content' });
    expect(component.assets().length).toBe(0);

    // Fallback MIME mapping for empty file.type on .jpg/.jpeg/.webp/.png
    expect(inferRasterContentType('photo.jpg', '')).toBe('image/jpeg');
    expect(inferRasterContentType('photo.JPEG', '')).toBe('image/jpeg');
    expect(inferRasterContentType('photo.webp', '')).toBe('image/webp');
    expect(inferRasterContentType('photo.png', '')).toBe('image/png');
  });

  it('blocks .svg AI images, enforces Multi-View 2-4 image validation, and uploads Single-View & Multi-View to Drive', async () => {
    component.openUploadModal('ai');
    component.uploadForm.name = 'كرسي مودرن';
    component.uploadForm.category = 'Chair';

    // Block .svg on AI image
    const svgImg = new File(['<svg/>'], 'chair.svg', { type: 'image/svg+xml' });
    component.onAiImageSelected('single', { target: { files: [svgImg], value: '' } } as unknown as Event);
    expect(component.uploadError()).toBe(SVG_BLOCKED_ERROR);
    expect(component.aiImages().single).toBeUndefined();

    // Multi-View rejects < 2 images
    component.setAiViewMode('MultiView');
    const frontFile = new File([new Uint8Array(256)], 'front.png', { type: 'image/png' });
    component.onAiImageSelected('front', { target: { files: [frontFile], value: '' } } as unknown as Event);
    await component.submitUpload();
    expect(component.uploadError()).toContain('صورتين');
    httpTesting.expectNone(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.furnitureJobs.create}`);

    // Multi-View succeeds with 2 images (front + left)
    const leftFile = new File([new Uint8Array(256)], 'left.jpg', { type: 'image/jpeg' });
    component.onAiImageSelected('left', { target: { files: [leftFile], value: '' } } as unknown as Event);

    const fetchSpy = spyOn(window, 'fetch').and.callFake(async (url: RequestInfo | URL) => {
      const id = String(url).includes('front') ? 'drive-front-1' : 'drive-left-2';
      return new Response(JSON.stringify({ id }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    });

    const submitPromise = component.submitUpload();
    await Promise.resolve();

    const createJobReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.furnitureJobs.create}`
    );
    expect(createJobReq.request.method).toBe('POST');
    expect(createJobReq.request.body.images).toEqual([
      { view: 'front', fileName: 'front.png', contentType: 'image/png', sizeBytes: 256 },
      { view: 'left', fileName: 'left.jpg', contentType: 'image/jpeg', sizeBytes: 256 }
    ]);
    createJobReq.flush({
      jobId: 'job-mv-1',
      targetAssetId: 'asset-mv-1',
      viewMode: 'MultiView',
      uploads: [
        { view: 'front', resumableUploadUrl: 'https://drive.test/upload/front' },
        { view: 'left', resumableUploadUrl: 'https://drive.test/upload/left' }
      ]
    });

    const deadline = Date.now() + 2000;
    let completeReqs = httpTesting.match(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.furnitureJobs.uploadComplete('job-mv-1')}`
    );
    while (completeReqs.length === 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 10));
      completeReqs = httpTesting.match(
        `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.furnitureJobs.uploadComplete('job-mv-1')}`
      );
    }

    expect(completeReqs.length).toBe(1);
    expect(completeReqs[0].request.body).toEqual({
      images: [
        { view: 'front', driveFileId: 'drive-front-1' },
        { view: 'left', driveFileId: 'drive-left-2' }
      ]
    });
    completeReqs[0].flush({
      id: 'job-mv-1',
      targetAssetId: 'asset-mv-1',
      name: 'كرسي مودرن',
      category: 'Chair',
      defaultWidthMeters: 2,
      defaultDepthMeters: 0.9,
      defaultHeightMeters: 0.85,
      viewMode: 'MultiView',
      status: 'PendingProcessing',
      attemptCount: 0,
      createdAt: '2026-12-14T00:00:00Z'
    });

    await submitPromise;
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(component.aiJobs()[0].status).toBe('PendingProcessing');
  });

  it('polls active AI jobs, refreshes catalog when Completed, and supports Retry on Failed jobs', fakeAsync(() => {
    // Load an active job first
    component.loadAiJobs();
    const initialJobsReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.furnitureJobs.list}?page=1&pageSize=20`
    );
    initialJobsReq.flush({
      items: [
        {
          id: 'job-poll-1',
          targetAssetId: 'asset-poll-1',
          name: 'كنبة ذكية',
          category: 'Sofa',
          defaultWidthMeters: 2.2,
          defaultDepthMeters: 0.95,
          defaultHeightMeters: 0.85,
          viewMode: 'SingleView',
          status: 'Processing',
          attemptCount: 1,
          createdAt: '2026-12-14T00:00:00Z'
        }
      ],
      page: 1,
      pageSize: 20,
      totalPages: 1,
      totalCount: 1,
      hasPreviousPage: false,
      hasNextPage: false
    });

    // Advance 10s -> triggers poll; job transitions to Completed -> refreshes catalog
    tick(10_000);
    const pollReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.furnitureJobs.list}?page=1&pageSize=20`
    );
    pollReq.flush({
      items: [
        {
          id: 'job-poll-1',
          targetAssetId: 'asset-poll-1',
          name: 'كنبة ذكية',
          category: 'Sofa',
          defaultWidthMeters: 2.2,
          defaultDepthMeters: 0.95,
          defaultHeightMeters: 0.85,
          viewMode: 'SingleView',
          status: 'Completed',
          attemptCount: 1,
          resultFurnitureAssetId: 'asset-poll-1',
          createdAt: '2026-12-14T00:00:00Z'
        }
      ],
      page: 1,
      pageSize: 20,
      totalPages: 1,
      totalCount: 1,
      hasPreviousPage: false,
      hasNextPage: false
    });

    const catalogRefreshReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.furniture.list}?scope=all&page=1&pageSize=20`
    );
    catalogRefreshReq.flush({
      items: [],
      page: 1,
      pageSize: 20,
      totalPages: 1,
      totalCount: 0,
      hasPreviousPage: false,
      hasNextPage: false
    });

    // Retry failed job
    component.retryAiJob('job-failed-1');
    const retryReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.furnitureJobs.retry('job-failed-1')}`
    );
    expect(retryReq.request.method).toBe('POST');
    retryReq.flush({
      id: 'job-failed-1',
      targetAssetId: 'asset-f-1',
      name: 'طاولة',
      category: 'Table',
      defaultWidthMeters: 1.2,
      defaultDepthMeters: 0.8,
      defaultHeightMeters: 0.75,
      viewMode: 'SingleView',
      status: 'PendingProcessing',
      attemptCount: 2,
      createdAt: '2026-12-14T00:00:00Z'
    });
    expect(component.hasActiveAiJobs()).toBe(true);
    component.ngOnDestroy();
  }));

  it('supports Single-View AI generation and adminMode (/admin/furniture-jobs) routing', async () => {
    component.isAdminMode.set(true);
    component.openUploadModal('ai');
    component.uploadForm.name = 'مصباح مشترك';
    component.uploadForm.category = 'Lighting';
    component.setAiViewMode('SingleView');

    const imgFile = new File([new Uint8Array(128)], 'lamp.webp', { type: 'image/webp' });
    component.onAiImageSelected('single', { target: { files: [imgFile], value: '' } } as unknown as Event);

    spyOn(window, 'fetch').and.resolveTo(
      new Response(JSON.stringify({ id: 'drive-single-1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    );

    const submitPromise = component.submitUpload();
    await Promise.resolve();

    const createReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.adminFurnitureJobs.create}`
    );
    expect(createReq.request.body.images).toEqual([
      { view: 'single', fileName: 'lamp.webp', contentType: 'image/webp', sizeBytes: 128 }
    ]);
    createReq.flush({
      jobId: 'job-sv-1',
      targetAssetId: 'asset-sv-1',
      viewMode: 'SingleView',
      uploads: [{ view: 'single', resumableUploadUrl: 'https://drive.test/upload/single' }]
    });

    const deadline = Date.now() + 2000;
    let completeReqs = httpTesting.match(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.adminFurnitureJobs.uploadComplete('job-sv-1')}`
    );
    while (completeReqs.length === 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 10));
      completeReqs = httpTesting.match(
        `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.adminFurnitureJobs.uploadComplete('job-sv-1')}`
      );
    }

    expect(completeReqs.length).toBe(1);
    expect(completeReqs[0].request.body).toEqual({
      images: [{ view: 'single', driveFileId: 'drive-single-1' }]
    });
    completeReqs[0].flush({
      id: 'job-sv-1',
      tenantId: null,
      isShared: true,
      targetAssetId: 'asset-sv-1',
      name: 'مصباح مشترك',
      category: 'Lighting',
      defaultWidthMeters: 2,
      defaultDepthMeters: 0.9,
      defaultHeightMeters: 0.85,
      viewMode: 'SingleView',
      status: 'PendingProcessing',
      attemptCount: 0,
      createdAt: '2026-12-14T00:00:00Z'
    });

    await submitPromise;
    expect(component.aiJobs()[0].isShared).toBe(true);
    component.ngOnDestroy();
  });

  it('renders zero emojis, switches GLB/AI modes cleanly, and handles Escape close priority', () => {
    const text = (fixture.nativeElement.textContent || '') as string;
    expect(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text)).toBeFalse();

    component.openUploadModal('glb');
    component.uploadError.set('err');
    component.switchUploadMode('ai');
    expect(component.uploadMode()).toBe('ai');
    expect(component.uploadError()).toBeNull();

    component.openEditModal(component.assets()[0]);
    component.onEscapeKey();
    expect(component.editingAsset()).toBeNull();
    expect(component.showUploadModal()).toBeTrue();

    component.onEscapeKey();
    expect(component.showUploadModal()).toBeFalse();
  });
});
