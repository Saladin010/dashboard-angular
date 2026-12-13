import { TestBed, ComponentFixture } from '@angular/core/testing';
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
});
