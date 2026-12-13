import { TestBed } from '@angular/core/testing';
import { HttpHeaders, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { PropertiesService } from './properties.service';
import { API_CONFIG } from '../config/api.config';
import { ScanJobDto } from '../models/scan.model';

describe('PropertiesService', () => {
  let service: PropertiesService;
  let httpTesting: HttpTestingController;
  const propertyId = 'prop-1111-2222-3333-444444444444';

  function makeScan(overrides?: Partial<ScanJobDto>): ScanJobDto {
    return {
      id: 'scan-1',
      propertyId,
      captureMode: 'RoomByRoom',
      enginePolicy: 'AutoGsplatWithMast3rFallback',
      status: 'ReadyForReview',
      attemptCount: 1,
      rawClipsExpired: false,
      createdBy: 'usr-1',
      createdAt: '2026-12-10T10:00:00Z',
      rooms: [],
      ...overrides
    };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(PropertiesService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('requests limit=20 explicitly and parses all 4 response headers outside wire DTOs', async () => {
    const pagePromise = firstValueFrom(service.getPropertyScans(propertyId));

    const req = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(propertyId)}?limit=20`
    );
    expect(req.request.method).toBe('GET');

    const scan = makeScan({ id: 'scan-page1', status: 'Draft' });
    req.flush([scan], {
      headers: new HttpHeaders({
        'X-Next-Cursor': 's_prop_cursor_ABC-123_xyz',
        'X-Has-More': 'true',
        'X-Has-Published-Scan': 'true',
        'X-Has-Completed-Glb': 'true'
      })
    });

    const page = await pagePromise;
    expect(page.items).toEqual([scan]);
    expect(page.nextCursor).toBe('s_prop_cursor_ABC-123_xyz');
    expect(page.hasMore).toBe(true);
    expect(page.hasPublishedScan).toBe(true);
    expect(page.hasCompletedGlb).toBe(true);
    expect((page.items[0] as unknown as Record<string, unknown>)['nextCursor']).toBeUndefined();
    expect((page.items[0] as unknown as Record<string, unknown>)['hasMore']).toBeUndefined();
  });

  it('carries cursors unchanged on subsequent pages and handles terminal page', async () => {
    const rawCursor = 'c3x8cHJvcHx0aWNrc3xndWlk_with-chars';
    const pagePromise = firstValueFrom(
      service.getPropertyScans(propertyId, { cursor: rawCursor, limit: 20 })
    );

    const req = httpTesting.expectOne(
      (r) =>
        r.url === `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(propertyId)}` &&
        r.params.get('limit') === '20' &&
        r.params.get('cursor') === rawCursor
    );
    expect(req.request.method).toBe('GET');

    req.flush([makeScan({ id: 'scan-page2' })], {
      headers: new HttpHeaders({
        'X-Has-More': 'false',
        'X-Has-Published-Scan': 'false',
        'X-Has-Completed-Glb': 'false'
      })
    });

    const page = await pagePromise;
    expect(page.hasMore).toBe(false);
    expect(page.nextCursor).toBeNull();
    expect(page.hasPublishedScan).toBe(false);
    expect(page.hasCompletedGlb).toBe(false);
  });

  it('tolerates headerless legacy responses as one complete list', async () => {
    const pagePromise = firstValueFrom(service.getPropertyScans(propertyId));

    const req = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(propertyId)}?limit=20`
    );

    const publishedWithGlb = makeScan({
      id: 'scan-legacy-pub',
      status: 'Published',
      rooms: [
        {
          id: 'rj-1',
          scanJobId: 'scan-legacy-pub',
          roomId: 'living',
          roomLabel: 'Living',
          sortOrder: 0,
          rawR2Key: 'raw/living.mp4',
          rawSizeBytes: 1024,
          status: 'Completed',
          outputR2Key: 'models/living.GLB?version=2'
        }
      ]
    });

    req.flush([publishedWithGlb]);

    const page = await pagePromise;
    expect(page.items.length).toBe(1);
    expect(page.hasMore).toBe(false);
    expect(page.nextCursor).toBeNull();
    expect(page.hasPublishedScan).toBe(true);
    expect(page.hasCompletedGlb).toBe(true);
  });
});
