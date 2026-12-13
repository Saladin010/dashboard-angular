import { TestBed } from '@angular/core/testing';
import { HttpHeaders, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { ScansService } from './scans.service';
import { API_CONFIG } from '../config/api.config';
import {
  PropertyAssemblyStudioDto,
  RefreshMultipartPartsResponseDto,
  ScanJobDto
} from '../models/scan.model';

describe('ScansService', () => {
  let service: ScansService;
  let httpTesting: HttpTestingController;
  const propertyId = 'prop-aaaa-bbbb-cccc-dddddddddddd';
  const scanId = 'scan-1111-2222-3333-444444444444';

  function makeStudioDto(): PropertyAssemblyStudioDto {
    return {
      propertyId,
      propertyTitle: 'Test Property',
      district: 'Maadi',
      city: 'Cairo',
      assembly: {
        propertyId,
        status: 'Draft',
        version: 1,
        defaultInstanceId: '',
        eyeHeightMeters: 1.6,
        rooms: []
      },
      sessions: [
        {
          scanJobId: scanId,
          captureMode: 'RoomByRoom',
          status: 'ReadyForReview',
          createdAt: '2026-12-10T10:00:00Z',
          completedGlbRoomsCount: 1,
          rooms: []
        }
      ]
    };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(ScansService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('requests limit=20 on initial assembly load and parses cursor headers', async () => {
    const studioPromise = firstValueFrom(service.getPropertyAssemblyStudio(propertyId));

    const req = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}?limit=20`
    );
    expect(req.request.method).toBe('GET');

    const studio = makeStudioDto();
    req.flush(studio, {
      headers: new HttpHeaders({
        'X-Has-More': 'true',
        'X-Next-Cursor': 'a_cursor_999'
      })
    });

    const page = await studioPromise;
    expect(page.studio).toEqual(studio);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).toBe('a_cursor_999');
  });

  it('carries assembly cursor unchanged and tolerates headerless legacy response', async () => {
    const rawCursor = 'YXxQcm9wfHRpY2tzfG5leHQ';
    const nextPromise = firstValueFrom(
      service.getPropertyAssemblyStudio(propertyId, { cursor: rawCursor, limit: 20 })
    );

    const req = httpTesting.expectOne(
      (r) =>
        r.url === `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.assembly(propertyId)}` &&
        r.params.get('limit') === '20' &&
        r.params.get('cursor') === rawCursor
    );
    req.flush(makeStudioDto());

    const page = await nextPromise;
    expect(page.hasMore).toBe(false);
    expect(page.nextCursor).toBeNull();
  });

  it('supports getScan and completeUpload with both rooms and clips wire aliases', async () => {
    const scanPromise = firstValueFrom(service.getScan(scanId));
    const getReq = httpTesting.expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(scanId)}`);
    expect(getReq.request.method).toBe('GET');
    const mockScan: ScanJobDto = {
      id: scanId,
      propertyId,
      captureMode: 'RoomByRoom',
      enginePolicy: 'AutoGsplatWithMast3rFallback',
      status: 'Uploading',
      attemptCount: 0,
      rawClipsExpired: false,
      createdBy: 'usr-1',
      createdAt: '2026-12-12T10:00:00Z',
      rooms: []
    };
    getReq.flush(mockScan);
    expect(await scanPromise).toEqual(mockScan);

    const roomsAckPromise = firstValueFrom(
      service.completeUpload(scanId, { rooms: [{ roomId: 'living', parts: [{ partNumber: 1, eTag: 'e1' }] }] })
    );
    const roomsReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.uploadComplete(scanId)}`
    );
    expect(roomsReq.request.method).toBe('POST');
    expect(roomsReq.request.body).toEqual({
      rooms: [{ roomId: 'living', parts: [{ partNumber: 1, eTag: 'e1' }] }]
    });
    roomsReq.flush({ ...mockScan, status: 'PendingProcessing' });
    expect((await roomsAckPromise).status).toBe('PendingProcessing');

    const clipsAckPromise = firstValueFrom(
      service.completeUpload(scanId, { clips: [{ roomId: 'living', parts: [] }] })
    );
    const clipsReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.uploadComplete(scanId)}`
    );
    expect(clipsReq.request.body).toEqual({ clips: [{ roomId: 'living', parts: [] }] });
    clipsReq.flush(mockScan);
    expect(await clipsAckPromise).toEqual(mockScan);
  });

  it('posts RefreshMultipartPartsRequestDto and reads RefreshMultipartPartsResponseDto.Clips', async () => {
    const refreshPromise = firstValueFrom(
      service.refreshMultipartParts(scanId, {
        clips: [{ roomId: 'living', partNumbers: [1, 2, 3] }]
      })
    );

    const req = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(scanId)}/multipart-parts`
    );
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      clips: [{ roomId: 'living', partNumbers: [1, 2, 3] }]
    });

    const response: RefreshMultipartPartsResponseDto = {
      scanId,
      clips: [
        {
          roomId: 'living',
          uploadId: 'upload-xyz',
          parts: [
            { partNumber: 1, url: 'https://r2.test/p1' },
            { partNumber: 2, url: 'https://r2.test/p2' },
            { partNumber: 3, url: 'https://r2.test/p3' }
          ]
        }
      ]
    };
    req.flush(response);

    const result = await refreshPromise;
    expect(result.clips.length).toBe(1);
    expect(result.clips[0].uploadId).toBe('upload-xyz');
    expect(result.clips[0].parts.map((p) => p.partNumber)).toEqual([1, 2, 3]);
  });
});
