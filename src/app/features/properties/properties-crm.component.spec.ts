import { TestBed, ComponentFixture } from '@angular/core/testing';
import { HttpHeaders, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { PropertiesCrmComponent } from './properties-crm.component';
import { API_CONFIG } from '../../core/config/api.config';
import { PropertyDto, PropertyInternalDto } from '../../core/models/property.model';
import { ScanJobDto } from '../../core/models/scan.model';

describe('PropertiesCrmComponent (W2.6 Discovery & Verification)', () => {
  let fixture: ComponentFixture<PropertiesCrmComponent>;
  let component: PropertiesCrmComponent;
  let httpTesting: HttpTestingController;

  const propId = 'prop-1111-1111-1111-111111111111';
  const otherPropId = 'prop-9999-9999-9999-999999999999';

  const mockProp: PropertyDto = {
    id: propId,
    title: 'فيلا التجمع',
    district: 'التجمع الخامس',
    city: 'القاهرة',
    listingType: 'Sale',
    price: 5_000_000,
    currency: 'EGP',
    areaSqm: 300,
    floorNumber: 1,
    roomsCount: 4,
    bathroomsCount: 3,
    finishingType: 'FullyFinished',
    status: 'Active',
    assignedAgentId: 'agent-1',
    createdAt: '2026-12-01T00:00:00Z'
  };

  const mockInternalProp: PropertyInternalDto = {
    ...mockProp,
    ownerName: 'أحمد علي',
    ownerPhone: '01000000000',
    exactStreetAddress: 'شارع التسعين'
  };

  function makeScan(overrides?: Partial<ScanJobDto>): ScanJobDto {
    return {
      id: 'scan-draft-1',
      propertyId: propId,
      captureMode: 'RoomByRoom',
      enginePolicy: 'AutoGsplatWithMast3rFallback',
      status: 'Draft',
      attemptCount: 0,
      rawClipsExpired: false,
      createdBy: 'agent-1',
      createdAt: '2026-12-12T10:00:00Z',
      rooms: [],
      ...overrides
    };
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PropertiesCrmComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PropertiesCrmComponent);
    component = fixture.componentInstance;

    // Initial loadProperties from ngOnInit
    fixture.detectChanges();
    const listReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.list}?page=1&pageSize=10`
    );
    listReq.flush({
      items: [mockProp],
      page: 1,
      pageSize: 10,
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

  it('retains property-level navigation on discovery flags with zero background page walks and never substitutes a draft ID', () => {
    component.openDetailDrawer(mockProp);

    const detailReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.get(propId)}`
    );
    detailReq.flush(mockInternalProp);

    const scansReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(propId)}?limit=20`
    );
    const draftScan = makeScan({ id: 'draft-only-id', status: 'Draft' });
    scansReq.flush([draftScan], {
      headers: new HttpHeaders({
        'X-Has-More': 'true',
        'X-Next-Cursor': 'cursor_page_2',
        'X-Has-Published-Scan': 'true',
        'X-Has-Completed-Glb': 'true'
      })
    });
    fixture.detectChanges();

    // Zero automatic background continuation requests
    httpTesting.expectNone(
      (r) =>
        r.url === `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(propId)}` &&
        r.params.has('cursor')
    );

    expect(component.hasPublishedScan()).toBe(true);
    expect(component.hasGlbRooms()).toBe(true);
    expect(component.verifiedPublishedScan()).toBeNull();
    expect(component.scansHasMore()).toBe(true);
    expect(component.scansNextCursor()).toBe('cursor_page_2');

    // Rendered links must route at property level and never substitute draft-only-id
    const links = Array.from(fixture.nativeElement.querySelectorAll('a')) as HTMLAnchorElement[];
    const studioLink = links.find((a) => a.textContent?.includes('الاستوديو 3D'));
    const monitorLink = links.find((a) => a.textContent?.includes('مراقبة المسح'));

    expect(studioLink?.getAttribute('href')).toContain(`/studio/property/${propId}`);
    expect(monitorLink?.getAttribute('href')).toContain(`propertyId=${propId}`);
    expect(monitorLink?.getAttribute('href')).not.toContain('draft-only-id');
  });

  it('uses ScansService.getScan(id) for known scan ID and verifies propertyId, non-archived, and Published status', () => {
    const knownPublishedId = 'scan-published-offpage';
    component.openDetailDrawer(mockProp, knownPublishedId);

    httpTesting
      .expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.get(propId)}`)
      .flush(mockInternalProp);
    httpTesting
      .expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(propId)}?limit=20`)
      .flush([makeScan({ id: 'draft-1', status: 'Draft' })], {
        headers: new HttpHeaders({
          'X-Has-More': 'true',
          'X-Next-Cursor': 'cur2',
          'X-Has-Published-Scan': 'true',
          'X-Has-Completed-Glb': 'false'
        })
      });

    // Reject foreign property scan first
    const foreignReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(knownPublishedId)}`
    );
    foreignReq.flush(
      makeScan({ id: knownPublishedId, propertyId: otherPropId, status: 'Published' })
    );
    expect(component.verifiedPublishedScan()).toBeNull();

    // Reject Archived scan on matching property
    component.verifyKnownScan('scan-archived', propId);
    httpTesting
      .expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get('scan-archived')}`)
      .flush(makeScan({ id: 'scan-archived', propertyId: propId, status: 'Archived' }));
    expect(component.verifiedPublishedScan()).toBeNull();

    // Reject non-published ReadyForReview scan on matching property
    component.verifyKnownScan('scan-review', propId);
    httpTesting
      .expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get('scan-review')}`)
      .flush(makeScan({ id: 'scan-review', propertyId: propId, status: 'ReadyForReview' }));
    expect(component.verifiedPublishedScan()).toBeNull();

    // Accept matching propertyId + non-archived + Published scan
    component.verifyKnownScan(knownPublishedId, propId);
    httpTesting
      .expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.scans.get(knownPublishedId)}`)
      .flush(makeScan({ id: knownPublishedId, propertyId: propId, status: 'Published' }));
    fixture.detectChanges();

    expect(component.verifiedPublishedScan()?.id).toBe(knownPublishedId);
    expect(fixture.nativeElement.textContent).toContain('منشور 3D');
  });

  it('loads older scans only on explicit user action and preserves cursor unchanged', () => {
    component.openDetailDrawer(mockProp);
    httpTesting
      .expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.get(propId)}`)
      .flush(mockInternalProp);
    httpTesting
      .expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(propId)}?limit=20`)
      .flush([makeScan({ id: 's1', status: 'Draft' })], {
        headers: new HttpHeaders({
          'X-Has-More': 'true',
          'X-Next-Cursor': 'exactCursor_123',
          'X-Has-Published-Scan': 'true',
          'X-Has-Completed-Glb': 'false'
        })
      });

    component.loadOlderPropertyScans();
    const olderReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(propId)}?limit=20&cursor=exactCursor_123`
    );
    olderReq.flush([makeScan({ id: 's2', status: 'Published' })], {
      headers: new HttpHeaders({
        'X-Has-More': 'false',
        'X-Has-Published-Scan': 'true',
        'X-Has-Completed-Glb': 'false'
      })
    });

    expect(component.propertyScans().map((s) => s.id)).toEqual(['s1', 's2']);
    expect(component.scansHasMore()).toBe(false);
    expect(component.verifiedPublishedScan()?.id).toBe('s2');
  });

  it('transitions PropertyStatus via UpdatePropertyCommand and constructs share URLs from publicShareBaseUrl', () => {
    component.updatePropertyStatus(mockInternalProp, 'Reserved');
    const putReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.update(propId)}`
    );
    expect(putReq.request.method).toBe('PUT');
    expect(putReq.request.body.status).toBe('Reserved');
    putReq.flush({ ...mockInternalProp, status: 'Reserved' });
    expect(component.properties().find((p) => p.id === propId)?.status).toBe('Reserved');

    component.generateShareLink(propId);
    const shareReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.createShareLink(propId)}`
    );
    shareReq.flush({
      id: 'sl-1',
      propertyId: propId,
      token: 'share-tok-xyz',
      isActive: true,
      expiresAt: null,
      viewCount: 0,
      createdBy: 'agent-1',
      createdAt: '2026-12-13T10:00:00Z'
    });
    expect(component.getShareUrl(component.activeShareModal()!)).toBe(
      `${API_CONFIG.publicShareBaseUrl}/v/share-tok-xyz`
    );
  });

  it('tracks active filters, resets cleanly to page 1, and renders zero emojis', () => {
    expect(component.hasActiveFilters()).toBeFalse();
    expect(fixture.nativeElement.textContent).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);

    component.selectedStatus = 'Reserved';
    component.onFilterChange();
    expect(component.hasActiveFilters()).toBeTrue();
    const filteredReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.list}?status=Reserved&page=1&pageSize=10`
    );
    filteredReq.flush({ items: [], page: 1, pageSize: 10, totalPages: 1, totalCount: 0, hasPreviousPage: false, hasNextPage: false });

    component.resetFilters();
    expect(component.hasActiveFilters()).toBeFalse();
    const resetReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.list}?page=1&pageSize=10`
    );
    resetReq.flush({ items: [mockProp], page: 1, pageSize: 10, totalPages: 1, totalCount: 1, hasPreviousPage: false, hasNextPage: false });
  });

  it('closes Share Modal, Form Modal, and Detail Drawer in priority order on Escape', () => {
    component.openDetailDrawer(mockProp);
    httpTesting.expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.get(propId)}`).flush(mockInternalProp);
    httpTesting.expectOne(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.properties.scans(propId)}?limit=20`).flush([]);

    component.openCreateModal();
    component.activeShareModal.set({
      id: 'sl-esc', propertyId: propId, token: 'tok-esc', isActive: true,
      expiresAt: null, viewCount: 2, createdBy: 'agent-1', createdAt: '2026-12-24T00:00:00Z'
    });

    component.onEscapeKey();
    expect(component.activeShareModal()).toBeNull();
    expect(component.showFormModal()).toBeTrue();

    component.onEscapeKey();
    expect(component.showFormModal()).toBeFalse();
    expect(component.selectedProperty()).not.toBeNull();

    component.onEscapeKey();
    expect(component.selectedProperty()).toBeNull();
  });
});
