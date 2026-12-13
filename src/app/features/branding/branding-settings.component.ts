import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  BrandingService,
  SVG_BLOCKED_ERROR,
  validateRasterImageFile
} from '../../core/services/branding.service';
import {
  BrandingThemeService,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_PRIMARY_COLOR,
  computeBrandTokens,
  isValidHexColor
} from '../../core/services/branding-theme.service';
import { I18nService } from '../../core/services/i18n.service';
import { extractApiErrorMessage } from '../../core/utils/api-error.util';

const WHATSAPP_REGEX = /^\+?[0-9]{7,15}$/;

@Component({
  selector: 'app-branding-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="branding-page" [dir]="i18n.dir()">
      <div class="page-header">
        <div>
          <div class="title-row">
            <h1>{{ i18n.t('branding.title') }}</h1>
            <span class="admin-badge">TenantAdminOnly</span>
          </div>
          <p class="subtitle">تخصيص شعار المكتب، ألوان العلامة التجارية، ورقم الواتساب في لوحة التحكم والعارض العام</p>
        </div>
      </div>

      @if (isLoading()) {
        <div class="card loader-box py-5">
          <div class="spinner"></div>
          <span>{{ i18n.t('common.loading') }}</span>
        </div>
      } @else {
        <div class="branding-grid">
          <!-- Settings Form Column -->
          <div class="card settings-card">
            @if (formError()) {
              <div class="err-box" data-testid="branding-error">{{ formError() }}</div>
            }

            <!-- Logo Dropzone -->
            <div class="form-sec">
              <label class="sec-label">{{ i18n.t('branding.logoDropzone') }}</label>
              <div
                class="logo-dropzone"
                [class.drag-over]="isDraggingOver()"
                (dragover)="onDragOver($event)"
                (dragleave)="isDraggingOver.set(false)"
                (drop)="onFileDrop($event)"
                (click)="logoInput.click()"
              >
                <input
                  #logoInput
                  type="file"
                  accept=".png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg"
                  class="hidden-file-input"
                  (change)="onLogoFileSelected($event)"
                />
                @if (logoUrl()) {
                  <img [src]="logoUrl()!" alt="Office Logo" class="logo-preview-img" />
                } @else {
                  <div class="logo-placeholder">3D</div>
                }
                <div class="dropzone-copy">
                  <strong>{{ isUploadingLogo() ? 'جاري ضغط ورفع الشعار...' : 'اسحب الشعار هنا أو انقر للاختيار' }}</strong>
                  <small>PNG أو WebP أو JPG (بحد أقصى 2MB، ويُضغط تلقائياً إلى ≤ 512px WebP)</small>
                </div>
              </div>
              @if (logoError()) {
                <div class="inline-error" data-testid="logo-error">⚠️ {{ logoError() }}</div>
              }
            </div>

            <!-- Display Name & WhatsApp -->
            <div class="form-row">
              <label for="displayNameInput">{{ i18n.t('branding.displayName') }}</label>
              <input
                id="displayNameInput"
                type="text"
                [(ngModel)]="displayName"
                maxlength="150"
                class="input-control"
                placeholder="مثال: شركة النيل للتطوير العقاري"
              />
            </div>

            <div class="form-row">
              <label for="whatsAppInput">{{ i18n.t('branding.whatsAppNumber') }}</label>
              <input
                id="whatsAppInput"
                type="tel"
                dir="ltr"
                [(ngModel)]="whatsAppNumber"
                maxlength="32"
                class="input-control ltr-mono"
                placeholder="+201001234567"
              />
              <small class="hint-txt">رقم دولي يبدأ بـ + (7 إلى 15 رقماً) أو اتركه فارغاً لإخفاء زر واتساب</small>
            </div>

            <!-- Colors -->
            <div class="colors-grid">
              <div class="form-row">
                <label for="primaryHexInput">{{ i18n.t('branding.primaryColor') }}</label>
                <div class="color-pair">
                  <input
                    type="color"
                    [ngModel]="safePrimaryPicker()"
                    (ngModelChange)="onPrimaryColorPick($event)"
                    class="color-swatch"
                    aria-label="Primary Color Picker"
                  />
                  <input
                    id="primaryHexInput"
                    type="text"
                    dir="ltr"
                    [(ngModel)]="primaryColor"
                    maxlength="7"
                    class="input-control ltr-mono"
                    placeholder="#10b981"
                  />
                </div>
              </div>

              <div class="form-row">
                <label for="accentHexInput">{{ i18n.t('branding.accentColor') }}</label>
                <div class="color-pair">
                  <input
                    type="color"
                    [ngModel]="safeAccentPicker()"
                    (ngModelChange)="onAccentColorPick($event)"
                    class="color-swatch"
                    aria-label="Accent Color Picker"
                  />
                  <input
                    id="accentHexInput"
                    type="text"
                    dir="ltr"
                    [(ngModel)]="accentColor"
                    maxlength="7"
                    class="input-control ltr-mono"
                    placeholder="#38bdf8"
                  />
                </div>
              </div>
            </div>

            <div class="actions-row">
              <button
                type="button"
                class="btn btn-primary"
                [disabled]="isSaving() || isUploadingLogo()"
                (click)="saveSettings()"
              >
                {{ isSaving() ? 'جاري الحفظ...' : '💾 حفظ الهوية البصرية' }}
              </button>
              <button
                type="button"
                class="btn btn-outline"
                [disabled]="isSaving()"
                (click)="resetColorsToDefault()"
              >
                ↺ استعادة الألوان الافتراضية
              </button>
            </div>
          </div>

          <!-- Live HUD Preview Column -->
          <div class="card preview-card">
            <h3>{{ i18n.t('branding.livePreview') }}</h3>
            <div
              class="hud-preview-frame"
              [style.--preview-primary]="previewTokens().primary"
              [style.--preview-accent]="previewTokens().brandAccent"
              [style.--preview-contrast]="previewTokens().brandPrimaryContrast"
            >
              <div class="hud-preview-header">
                <div class="hud-brand-pill">
                  @if (logoUrl()) {
                    <img [src]="logoUrl()!" alt="Preview logo" class="hud-logo" />
                  } @else {
                    <span class="hud-badge">3D</span>
                  }
                  <span>{{ displayName.trim() || defaultContactName() || 'اسم المكتب العقاري' }}</span>
                </div>
                <span class="hud-status-badge">محجوز / Reserved</span>
              </div>

              <div class="hud-preview-stage">
                <span class="hud-stage-label">3D Walkthrough Viewport</span>
                @if (whatsAppNumber.trim()) {
                  <span class="hud-wa-cta">💬 استفسر عن عقارات مشابهة</span>
                }
              </div>

              <div class="hud-preview-footer">
                <span class="hud-mode-btn active">مفروشة (Furnished)</span>
                <span class="hud-mode-btn">فاضية (Empty)</span>
              </div>
            </div>
            <div class="wcag-readout">
              <span>WCAG AA Contrast Text:</span>
              <code class="ltr-mono">{{ previewTokens().brandPrimaryContrast }}</code>
            </div>
          </div>
        </div>
      }

      @if (toastMessage()) {
        <div class="toast" [ngClass]="toastType()">{{ toastMessage() }}</div>
      }
    </div>
  `,
  styles: [`
    .branding-page { display: flex; flex-direction: column; gap: 1rem; }
    .page-header { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; h1 { font-size: 1.45rem; margin: 0; } }
    .title-row { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
    .admin-badge { font-size: 0.72rem; background: rgba(14,165,233,0.15); color: #38bdf8; border: 1px solid rgba(14,165,233,0.35); padding: 0.15rem 0.55rem; border-radius: 9999px; font-weight: 700; }
    .subtitle { font-size: 0.84rem; color: var(--text-muted); margin: 0.25rem 0 0; }
    .branding-grid { display: grid; grid-template-columns: 1.25fr 1fr; gap: 1rem; align-items: start; }
    .settings-card, .preview-card { display: flex; flex-direction: column; gap: 1rem; }
    .sec-label { font-size: 0.82rem; font-weight: 700; color: var(--text-main); display: block; margin-bottom: 0.45rem; }
    .logo-dropzone {
      border: 2px dashed var(--border-color); border-radius: 0.75rem; padding: 1rem;
      display: flex; align-items: center; gap: 1rem; cursor: pointer; background: #0f172a; transition: border-color 0.2s;
      &:hover, &.drag-over { border-color: var(--primary); }
    }
    .hidden-file-input { display: none; }
    .logo-preview-img { width: 64px; height: 64px; border-radius: 0.6rem; object-fit: cover; border: 1px solid var(--border-color); flex-shrink: 0; }
    .logo-placeholder { width: 64px; height: 64px; border-radius: 0.6rem; background: var(--primary); color: var(--brand-primary-contrast, #0f172a); display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 1.35rem; flex-shrink: 0; }
    .dropzone-copy { display: flex; flex-direction: column; gap: 0.2rem; small { color: var(--text-muted); font-size: 0.75rem; } }
    .inline-error { color: #fca5a5; background: rgba(239,68,68,0.14); border: 1px solid rgba(239,68,68,0.4); border-radius: 0.45rem; padding: 0.45rem 0.7rem; font-size: 0.8rem; font-weight: 600; margin-top: 0.45rem; }
    .form-row { display: flex; flex-direction: column; gap: 0.3rem; label { font-size: 0.78rem; color: var(--text-muted); font-weight: 600; } }
    .colors-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.75rem; }
    .color-pair { display: flex; align-items: center; gap: 0.5rem; }
    .color-swatch { width: 44px; height: 40px; border: 1px solid var(--border-color); border-radius: 0.45rem; background: #0f172a; padding: 0.15rem; cursor: pointer; flex-shrink: 0; }
    .ltr-mono { direction: ltr; text-align: left; font-family: 'JetBrains Mono', monospace; }
    .actions-row { display: flex; gap: 0.6rem; flex-wrap: wrap; }
    .preview-card h3 { font-size: 1rem; margin: 0; }
    .hud-preview-frame {
      background: radial-gradient(circle at top, #1e293b 0%, #090d16 100%);
      border: 1px solid var(--border-color); border-radius: 0.75rem; padding: 0.9rem;
      display: flex; flex-direction: column; justify-content: space-between; min-height: 240px; gap: 0.85rem;
    }
    .hud-preview-header { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
    .hud-brand-pill { display: inline-flex; align-items: center; gap: 0.45rem; background: rgba(15,23,42,0.85); border: 1px solid var(--border-color); padding: 0.3rem 0.65rem; border-radius: 9999px; font-size: 0.8rem; font-weight: 700; }
    .hud-logo { width: 22px; height: 22px; border-radius: 0.25rem; object-fit: cover; }
    .hud-badge { width: 22px; height: 22px; border-radius: 0.25rem; background: var(--preview-primary); color: var(--preview-contrast); display: inline-flex; align-items: center; justify-content: center; font-size: 0.7rem; font-weight: 800; }
    .hud-status-badge { font-size: 0.7rem; padding: 0.2rem 0.55rem; border-radius: 9999px; background: rgba(245,158,11,0.18); border: 1px solid rgba(245,158,11,0.45); color: #fbbf24; font-weight: 700; }
    .hud-preview-stage { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.6rem; border: 1px dashed rgba(148,163,184,0.25); border-radius: 0.5rem; padding: 1rem; }
    .hud-stage-label { font-size: 0.75rem; color: var(--text-muted); }
    .hud-wa-cta { background: var(--preview-primary); color: var(--preview-contrast); padding: 0.35rem 0.75rem; border-radius: 9999px; font-size: 0.75rem; font-weight: 700; }
    .hud-preview-footer { display: flex; justify-content: center; gap: 0.4rem; }
    .hud-mode-btn { font-size: 0.72rem; padding: 0.3rem 0.7rem; border-radius: 9999px; border: 1px solid var(--border-color); color: var(--text-muted); &.active { background: var(--preview-primary); color: var(--preview-contrast); border-color: var(--preview-primary); font-weight: 700; } }
    .wcag-readout { display: flex; justify-content: space-between; font-size: 0.76rem; color: var(--text-muted); }
    .toast { position: fixed; bottom: 1.5rem; left: 50%; transform: translateX(-50%); padding: 0.65rem 1.25rem; border-radius: 0.5rem; font-weight: 700; z-index: 2000; &.success { background: #10b981; color: #fff; } &.error { background: #ef4444; color: #fff; } }
    @media (max-width: 900px) { .branding-grid { grid-template-columns: 1fr; } }
    @media (max-width: 540px) { .colors-grid { grid-template-columns: 1fr; } }
  `]
})
export class BrandingSettingsComponent implements OnInit {
  private readonly brandingService = inject(BrandingService);
  private readonly brandingTheme = inject(BrandingThemeService);
  readonly i18n = inject(I18nService);

  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly isUploadingLogo = signal(false);
  readonly isDraggingOver = signal(false);

  readonly logoUrl = signal<string | null>(null);
  readonly defaultContactName = signal<string | null>(null);
  readonly formError = signal<string | null>(null);
  readonly logoError = signal<string | null>(null);

  displayName = '';
  whatsAppNumber = '';
  primaryColor = DEFAULT_PRIMARY_COLOR;
  accentColor = DEFAULT_ACCENT_COLOR;

  readonly toastMessage = signal<string | null>(null);
  readonly toastType = signal<'success' | 'error'>('success');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly previewTokens = computed(() =>
    computeBrandTokens(this.primaryColor, this.accentColor)
  );

  ngOnInit(): void {
    this.loadBranding();
  }

  loadBranding(): void {
    this.isLoading.set(true);
    this.brandingService.getBranding().subscribe({
      next: (dto) => {
        this.isLoading.set(false);
        this.displayName = dto.displayName || dto.defaultContactName || '';
        this.defaultContactName.set(dto.defaultContactName ?? null);
        this.whatsAppNumber = dto.whatsAppNumber || '';
        this.primaryColor = isValidHexColor(dto.primaryColor) ? dto.primaryColor : DEFAULT_PRIMARY_COLOR;
        this.accentColor = isValidHexColor(dto.accentColor) ? dto.accentColor : DEFAULT_ACCENT_COLOR;
        this.logoUrl.set(dto.logoUrl ?? null);
        this.brandingTheme.applyBranding(dto);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.formError.set(extractApiErrorMessage(err, 'تعذر تحميل إعدادات الهوية البصرية'));
      }
    });
  }

  safePrimaryPicker(): string {
    return isValidHexColor(this.primaryColor) ? this.primaryColor : DEFAULT_PRIMARY_COLOR;
  }

  safeAccentPicker(): string {
    return isValidHexColor(this.accentColor) ? this.accentColor : DEFAULT_ACCENT_COLOR;
  }

  onPrimaryColorPick(color: string): void {
    this.primaryColor = color;
  }

  onAccentColorPick(color: string): void {
    this.accentColor = color;
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDraggingOver.set(true);
  }

  onFileDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDraggingOver.set(false);
    const file = event.dataTransfer?.files?.[0] ?? null;
    if (file) {
      void this.handleLogoFile(file);
    }
  }

  onLogoFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (file) {
      void this.handleLogoFile(file);
    }
  }

  async handleLogoFile(file: File): Promise<void> {
    this.logoError.set(null);
    const validationError = validateRasterImageFile(file);
    if (validationError) {
      this.logoError.set(validationError);
      return;
    }

    this.isUploadingLogo.set(true);
    try {
      const updated = await this.brandingService.uploadLogo(file);
      this.logoUrl.set(updated.logoUrl ?? null);
      this.brandingTheme.applyBranding(updated);
      this.showToast('تم رفع وتحديث شعار المكتب بنجاح!', 'success');
    } catch (err: any) {
      const message = err?.message === SVG_BLOCKED_ERROR
        ? SVG_BLOCKED_ERROR
        : extractApiErrorMessage(err, 'تعذر رفع شعار المكتب');
      this.logoError.set(message);
    } finally {
      this.isUploadingLogo.set(false);
    }
  }

  saveSettings(): void {
    this.formError.set(null);
    const cleanPrimary = this.primaryColor.trim();
    const cleanAccent = this.accentColor.trim();
    const cleanWa = this.whatsAppNumber.trim();
    const cleanDisplayName = this.displayName.trim();

    if (!isValidHexColor(cleanPrimary)) {
      this.formError.set('اللون الأساسي يجب أن يكون بصيغة Hex صحيحة مثل #10b981.');
      return;
    }
    if (!isValidHexColor(cleanAccent)) {
      this.formError.set('اللون الثانوي يجب أن يكون بصيغة Hex صحيحة مثل #38bdf8.');
      return;
    }
    if (cleanWa && !WHATSAPP_REGEX.test(cleanWa)) {
      this.formError.set('رقم الواتساب يجب أن يكون من 7 إلى 15 رقماً (يمكن أن يبدأ بـ +).');
      return;
    }

    this.isSaving.set(true);
    this.brandingService
      .updateBranding({
        displayName: cleanDisplayName || null,
        primaryColor: cleanPrimary,
        accentColor: cleanAccent,
        whatsAppNumber: cleanWa || null
      })
      .subscribe({
        next: (updated) => {
          this.isSaving.set(false);
          this.brandingTheme.applyBranding(updated);
          this.showToast('تم حفظ إعدادات الهوية البصرية بنجاح!', 'success');
        },
        error: (err) => {
          this.isSaving.set(false);
          this.formError.set(extractApiErrorMessage(err, 'تعذر حفظ إعدادات الهوية البصرية'));
        }
      });
  }

  resetColorsToDefault(): void {
    this.primaryColor = DEFAULT_PRIMARY_COLOR;
    this.accentColor = DEFAULT_ACCENT_COLOR;
  }

  showToast(message: string, type: 'success' | 'error' = 'success'): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastMessage.set(message);
    this.toastType.set(type);
    this.toastTimer = setTimeout(() => this.toastMessage.set(null), 4000);
  }
}
