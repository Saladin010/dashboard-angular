import { TestBed, ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { BrandingSettingsComponent } from './branding-settings.component';
import { BrandingService, SVG_BLOCKED_ERROR } from '../../core/services/branding.service';
import {
  BrandingThemeService,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_PRIMARY_COLOR
} from '../../core/services/branding-theme.service';
import { API_CONFIG } from '../../core/config/api.config';

describe('BrandingSettingsComponent', () => {
  let fixture: ComponentFixture<BrandingSettingsComponent>;
  let component: BrandingSettingsComponent;
  let httpTesting: HttpTestingController;
  let themeService: BrandingThemeService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BrandingSettingsComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    }).compileComponents();

    httpTesting = TestBed.inject(HttpTestingController);
    themeService = TestBed.inject(BrandingThemeService);
    fixture = TestBed.createComponent(BrandingSettingsComponent);
    component = fixture.componentInstance;

    fixture.detectChanges();
    const initReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.branding.get}`
    );
    initReq.flush({
      displayName: 'مكتب النيل',
      hasCustomLogo: false,
      primaryColor: '#10b981',
      accentColor: '#38bdf8',
      whatsAppNumber: '+201001234567'
    });
    fixture.detectChanges();
  });

  afterEach(() => {
    httpTesting.verify();
    themeService.resetToDefaults();
    fixture.destroy();
  });

  it('blocks .svg logos client-side with exact Arabic error message and zero API requests', async () => {
    const svgFile = new File(['<svg></svg>'], 'logo.svg', { type: 'image/svg+xml' });
    await component.handleLogoFile(svgFile);
    fixture.detectChanges();

    expect(component.logoError()).toBe(SVG_BLOCKED_ERROR);
    httpTesting.expectNone(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.branding.logoUploadUrl}`);
    const errEl = fixture.nativeElement.querySelector('[data-testid="logo-error"]');
    expect(errEl?.textContent).toContain(SVG_BLOCKED_ERROR);
  });

  it('saves branding colors/WhatsApp and updates BrandingThemeService', () => {
    component.displayName = 'النيل للتطوير';
    component.primaryColor = '#0F766E';
    component.accentColor = '#F59E0B';
    component.whatsAppNumber = '+201099887766';
    component.saveSettings();

    const putReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.branding.update}`
    );
    expect(putReq.request.method).toBe('PUT');
    expect(putReq.request.body).toEqual({
      displayName: 'النيل للتطوير',
      primaryColor: '#0F766E',
      accentColor: '#F59E0B',
      whatsAppNumber: '+201099887766'
    });

    putReq.flush({
      displayName: 'النيل للتطوير',
      hasCustomLogo: false,
      primaryColor: '#0F766E',
      accentColor: '#F59E0B',
      whatsAppNumber: '+201099887766'
    });

    expect(document.documentElement.style.getPropertyValue('--primary').trim()).toBe('#0F766E');
    expect(document.documentElement.style.getPropertyValue('--brand-primary-contrast').trim()).toBe('#ffffff');
  });

  it('uploads resized logo via direct R2 presigned PUT with matching Content-Type and exact size, then confirms', async () => {
    const brandingService = TestBed.inject(BrandingService);
    const fakeBlob = new Blob([new Uint8Array([1, 2, 3, 4, 5])], { type: 'image/webp' });
    spyOn(brandingService, 'prepareLogoForUpload').and.resolveTo({
      blob: fakeBlob,
      fileName: 'logo.webp',
      contentType: 'image/webp',
      fileSizeBytes: 5
    });

    const pngFile = new File([new Uint8Array([1, 2, 3])], 'logo.png', { type: 'image/png' });
    const uploadPromise = component.handleLogoFile(pngFile);
    await new Promise((r) => setTimeout(r, 0));

    const urlReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.branding.logoUploadUrl}`
    );
    expect(urlReq.request.method).toBe('POST');
    expect(urlReq.request.body).toEqual({
      fileName: 'logo.webp',
      contentType: 'image/webp',
      fileSizeBytes: 5
    });
    urlReq.flush({
      key: 'tenants/t1/branding/logo-1.webp',
      putUrl: 'https://r2.example.com/presigned-put',
      expiresAtUtc: '2026-12-13T12:00:00Z'
    });
    await new Promise((r) => setTimeout(r, 0));

    const putReq = httpTesting.expectOne('https://r2.example.com/presigned-put');
    expect(putReq.request.method).toBe('PUT');
    expect(putReq.request.headers.get('Content-Type')).toBe('image/webp');
    expect((putReq.request.body as Blob).size).toBe(5);
    putReq.flush('');
    await new Promise((r) => setTimeout(r, 0));

    const confirmReq = httpTesting.expectOne(
      `${API_CONFIG.baseUrl}${API_CONFIG.endpoints.branding.logoConfirm}`
    );
    expect(confirmReq.request.method).toBe('POST');
    expect(confirmReq.request.body).toEqual({
      key: 'tenants/t1/branding/logo-1.webp',
      contentType: 'image/webp',
      fileSizeBytes: 5
    });
    confirmReq.flush({
      displayName: 'مكتب النيل',
      logoUrl: 'https://r2.example.com/signed-logo.webp',
      hasCustomLogo: true,
      primaryColor: '#10b981',
      accentColor: '#38bdf8'
    });

    await uploadPromise;
    expect(component.logoUrl()).toBe('https://r2.example.com/signed-logo.webp');
  });

  it('renders zero emojis in the template', () => {
    const text = (fixture.nativeElement.textContent || '') as string;
    expect(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text)).toBeFalse();
  });

  it('updates live HUD preview tokens and WhatsApp CTA reactively', () => {
    component.primaryColor = '#f59e0b';
    component.accentColor = '#38bdf8';
    component.whatsAppNumber = '';
    fixture.detectChanges();

    expect(component.previewTokens().brandPrimaryContrast).toBe('#0f172a');
    const frame: HTMLElement = fixture.nativeElement.querySelector('[data-testid="hud-preview-frame"]');
    expect(frame.style.getPropertyValue('--preview-primary').trim()).toBe('#f59e0b');
    expect(frame.style.getPropertyValue('--preview-contrast').trim()).toBe('#0f172a');
    expect(fixture.nativeElement.querySelector('[data-testid="preview-wa-cta"]')).toBeNull();
  });

  it('resets colors to defaults and rejects invalid WhatsApp without PUT request', () => {
    component.primaryColor = '#c2410c';
    component.accentColor = '#fbbf24';
    component.resetColorsToDefault();
    expect(component.primaryColor).toBe(DEFAULT_PRIMARY_COLOR);
    expect(component.accentColor).toBe(DEFAULT_ACCENT_COLOR);

    component.whatsAppNumber = 'abc123';
    component.saveSettings();
    fixture.detectChanges();

    expect(component.formError()).toBeTruthy();
    httpTesting.expectNone(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.branding.update}`);
  });
});
