import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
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
import { RevealOnScrollDirective, TextLineRevealDirective } from '../../shared/motion';

const WHATSAPP_REGEX = /^\+?[0-9]{7,15}$/;

function calcLuminance(hex: string): number {
  const c = hex.slice(1);
  const lin = (i: number): number => {
    const s = parseInt(c.slice(i, i + 2), 16) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(0) + 0.7152 * lin(2) + 0.0722 * lin(4);
}

interface ColorPreset {
  nameAr: string;
  nameEn: string;
  primary: string;
  accent: string;
}

@Component({
  selector: 'app-branding-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RevealOnScrollDirective, TextLineRevealDirective],
  template: `
    <div class="br-page stk" [attr.dir]="i18n.dir()">
      <!-- Editorial Header -->
      <header class="br-hero">
        <div class="br-hero-copy">
          <div class="br-eyebrow type-eyebrow fx" appRevealOnScroll [revealStaggerIndex]="0">
            <span class="dot" aria-hidden="true"></span>
            <span dir="auto">{{ brandingTheme.branding()?.displayName || i18n.t('app.title') }}</span>
            <span class="sep" aria-hidden="true">·</span>
            <span>{{ i18n.isRtl() ? 'الهوية البصرية' : 'WHITE-LABEL' }}</span>
          </div>

          <div class="fx title-row">
            <h1 class="br-title type-h2" appTextLineReveal [revealStaggerIndex]="1">
              <span class="re-text-reveal__line">{{ i18n.t('branding.title') }}</span>
            </h1>
            <span class="tag is-info">{{ i18n.isRtl() ? 'إدارة المكتب' : 'Tenant Admin' }}</span>
          </div>

          <p class="br-sub muted">
            {{ i18n.isRtl()
              ? 'تخصيص شعار المكتب وألوان العلامة التجارية وزر واتساب في لوحة التحكم والعارض ثلاثي الأبعاد.'
              : 'Configure your office logo, brand palette, and WhatsApp CTA across the dashboard and 3D viewer.' }}
          </p>
        </div>

        <div class="fx" appRevealOnScroll [revealStaggerIndex]="1">
          <span class="tag is-brand tab">
            <span class="dot" aria-hidden="true"></span>
            <span>{{ i18n.isRtl() ? 'تحديث فوري للمعاينة' : 'Live HUD Sync' }}</span>
          </span>
        </div>
      </header>

      <!-- Loading Skeleton (Zero CLS) -->
      @if (isLoading()) {
        <div class="br-grid" aria-busy="true">
          <div class="stk">
            <div class="br-card skel-card"><div class="skel-bar"></div><div class="skel-in"></div><div class="skel-in"></div></div>
            <div class="br-card skel-card"><div class="skel-bar"></div><div class="skel-in lg"></div></div>
          </div>
          <div class="br-card skel-card"><div class="skel-bar"></div><div class="skel-stage"></div></div>
        </div>
      } @else {
        <div class="br-grid">
          <!-- Configuration Column -->
          <div class="stk config-col">
            @if (formError()) {
              <div class="err-box fx" data-testid="branding-error" role="alert">
                <svg class="ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" /></svg>
                <span>{{ formError() }}</span>
              </div>
            }

            <!-- Card 1: Office Identity & Contact -->
            <section class="br-card stk" appRevealOnScroll [revealStaggerIndex]="0">
              <div class="card-head fx">
                <div class="stk tight">
                  <h2>{{ i18n.isRtl() ? 'هوية المكتب والتواصل' : 'Office Identity & Contact' }}</h2>
                  <p class="sm muted">{{ i18n.isRtl() ? 'الاسم المعروض ورابط التواصل السريع للزوار.' : 'Public display name and direct WhatsApp inquiry link.' }}</p>
                </div>
                <span class="ico-frame" aria-hidden="true">
                  <svg class="ico-sm" viewBox="0 0 24 24"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4M9 9h.01M15 9h.01M9 13h.01M15 13h.01" /></svg>
                </span>
              </div>

              <div class="field stk tight">
                <label for="displayNameInput">{{ i18n.t('branding.displayName') }}</label>
                <input
                  id="displayNameInput"
                  type="text"
                  dir="auto"
                  [(ngModel)]="displayName"
                  maxlength="150"
                  class="br-input"
                  [placeholder]="i18n.isRtl() ? 'مثال: شركة النيل للتطوير العقاري' : 'e.g. Nile Developments 3D'"
                />
              </div>

              <div class="field stk tight">
                <div class="label-row fx">
                  <label for="whatsAppInput">{{ i18n.t('branding.whatsAppNumber') }}</label>
                  @if (whatsAppNumber.trim()) {
                    <span class="mini-status" [class.is-bad]="!whatsAppValid()">
                      {{ whatsAppValid()
                        ? (i18n.isRtl() ? 'صيغة صحيحة' : 'Valid')
                        : (i18n.isRtl() ? 'صيغة غير صحيحة' : 'Invalid format') }}
                    </span>
                  }
                </div>
                <input
                  id="whatsAppInput"
                  type="tel"
                  dir="ltr"
                  [(ngModel)]="whatsAppNumber"
                  maxlength="32"
                  class="br-input ltr mono tab"
                  [class.is-invalid]="!whatsAppValid()"
                  placeholder="+201001234567"
                />
                <small class="hint">
                  {{ i18n.isRtl()
                    ? 'رقم دولي يبدأ بـ + (7 إلى 15 رقماً) — أو اتركه فارغاً لإخفاء زر واتساب في الجولة.'
                    : 'International format (7–15 digits, optional leading +). Leave blank to hide the WhatsApp CTA.' }}
                </small>
              </div>
            </section>

            <!-- Card 2: Brand Logo Uploader -->
            <section class="br-card stk" appRevealOnScroll [revealStaggerIndex]="1">
              <div class="card-head fx">
                <div class="stk tight">
                  <h2>{{ i18n.t('branding.logoDropzone') }}</h2>
                  <p class="sm muted">{{ i18n.isRtl() ? 'يظهر في أعلى لوحة التحكم وداخل واجهة الجولة 3D.' : 'Displayed in the dashboard header and 3D viewer HUD.' }}</p>
                </div>
                <span class="ico-frame" aria-hidden="true">
                  <svg class="ico-sm" viewBox="0 0 24 24"><path d="M4 16l4.586-4.586a2 2 0 0 1 2.828 0L16 16m-2-2 1.586-1.586a2 2 0 0 1 2.828 0L20 14M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" /></svg>
                </span>
              </div>

              <div
                class="dropzone"
                data-testid="logo-dropzone"
                [class.drag-over]="isDraggingOver()"
                (dragover)="onDragOver($event)"
                (dragleave)="isDraggingOver.set(false)"
                (drop)="onFileDrop($event)"
              >
                <input
                  #logoInput
                  type="file"
                  data-testid="logo-file-input"
                  accept=".png,.webp,.jpg,.jpeg,image/png,image/webp,image/jpeg"
                  class="hidden-in"
                  (change)="onLogoFileSelected($event)"
                />

                <div class="logo-frame" [class.has-img]="!!logoUrl()">
                  @if (logoUrl()) {
                    <img [src]="logoUrl()!" [alt]="i18n.isRtl() ? 'شعار المكتب' : 'Office logo'" class="logo-img" />
                  } @else {
                    <span
                      class="logo-mono"
                      [style.background]="previewTokens().primary"
                      [style.color]="previewTokens().brandPrimaryContrast"
                    >3D</span>
                  }
                </div>

                <div class="stk tight min-0 dz-copy">
                  <strong>
                    {{ isUploadingLogo()
                      ? (i18n.isRtl() ? 'جاري ضغط ورفع الشعار...' : 'Optimizing & uploading logo...')
                      : (i18n.isRtl() ? 'اسحب الشعار هنا أو اختر ملفاً' : 'Drop logo here or select a file') }}
                  </strong>
                  <div class="fx chip-row tab">
                    <span class="spec-chip">PNG · WebP · JPG</span>
                    <span class="spec-chip ltr">&le; 2 MB</span>
                    <span class="spec-chip ltr">&le; 512px / 300 KB WebP</span>
                    <span class="spec-chip is-warn">{{ i18n.isRtl() ? 'بدون SVG' : 'No SVG' }}</span>
                  </div>
                </div>

                <button
                  type="button"
                  class="br-btn bt sm"
                  data-testid="logo-upload-btn"
                  [disabled]="isUploadingLogo()"
                  (click)="logoInput.click()"
                >
                  <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 17v1a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1" /></svg>
                  <span>{{ i18n.isRtl() ? 'اختيار صورة' : 'Choose Image' }}</span>
                </button>
              </div>

              @if (isUploadingLogo()) {
                <div class="track" aria-hidden="true"><div class="track-fill indeterminate"></div></div>
              }

              @if (logoError()) {
                <div class="err-box fx" data-testid="logo-error" role="alert">
                  <svg class="ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" /></svg>
                  <span>{{ logoError() }}</span>
                </div>
              }
            </section>

            <!-- Card 3: Color Palette & WCAG Contrast -->
            <section class="br-card stk" appRevealOnScroll [revealStaggerIndex]="2">
              <div class="card-head fx">
                <div class="stk tight">
                  <h2>{{ i18n.isRtl() ? 'ألوان العلامة التجارية والتباين' : 'Brand Palette & WCAG Contrast' }}</h2>
                  <p class="sm muted">{{ i18n.isRtl() ? 'تُطبق فوراً على أزرار العارض العام وتسميات التباين.' : 'Applied dynamically to viewer CTAs with automatic contrast text.' }}</p>
                </div>
                <span class="ico-frame" aria-hidden="true">
                  <svg class="ico-sm" viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18 1.5 1.5 0 0 0 1.5-1.5v-.7a1.5 1.5 0 0 1 1.5-1.5H17a4 4 0 0 0 4-4C21 7.03 16.97 3 12 3ZM7.5 11.5h.01M9.5 7.5h.01M14.5 7.5h.01M16.5 11.5h.01" /></svg>
                </span>
              </div>

              <div class="colors-grid">
                <div class="field stk tight">
                  <label for="primaryHexInput">{{ i18n.t('branding.primaryColor') }}</label>
                  <div class="color-pair">
                    <input
                      type="color"
                      [ngModel]="safePrimaryPicker()"
                      (ngModelChange)="onPrimaryColorPick($event)"
                      class="color-swatch"
                      [attr.aria-label]="i18n.isRtl() ? 'اختيار اللون الأساسي' : 'Primary Color Picker'"
                    />
                    <input
                      id="primaryHexInput"
                      type="text"
                      dir="ltr"
                      [(ngModel)]="primaryColor"
                      maxlength="7"
                      class="br-input ltr mono tab"
                      [class.is-invalid]="!primaryValid()"
                      placeholder="#10b981"
                    />
                  </div>
                </div>

                <div class="field stk tight">
                  <label for="accentHexInput">{{ i18n.t('branding.accentColor') }}</label>
                  <div class="color-pair">
                    <input
                      type="color"
                      [ngModel]="safeAccentPicker()"
                      (ngModelChange)="onAccentColorPick($event)"
                      class="color-swatch"
                      [attr.aria-label]="i18n.isRtl() ? 'اختيار اللون الثانوي' : 'Accent Color Picker'"
                    />
                    <input
                      id="accentHexInput"
                      type="text"
                      dir="ltr"
                      [(ngModel)]="accentColor"
                      maxlength="7"
                      class="br-input ltr mono tab"
                      [class.is-invalid]="!accentValid()"
                      placeholder="#38bdf8"
                    />
                  </div>
                </div>
              </div>

              <!-- Architectural Presets -->
              <div class="presets-row fx">
                <span class="hint">{{ i18n.isRtl() ? 'تركيبات جاهزة:' : 'Presets:' }}</span>
                <div class="fx preset-list">
                  @for (preset of colorPresets; track preset.primary) {
                    <button
                      type="button"
                      class="preset-pill fx"
                      data-testid="preset-swatch"
                      [class.is-active]="primaryColor.toLowerCase() === preset.primary && accentColor.toLowerCase() === preset.accent"
                      (click)="applyPreset(preset.primary, preset.accent)"
                    >
                      <span class="sw-dot" [style.background]="preset.primary"></span>
                      <span class="sw-dot secondary" [style.background]="preset.accent"></span>
                      <span>{{ i18n.isRtl() ? preset.nameAr : preset.nameEn }}</span>
                    </button>
                  }
                </div>
              </div>

              <!-- Live WCAG Contrast Bar -->
              <div class="wcag-bar fx" data-testid="wcag-contrast-badge">
                <div class="fx">
                  <span
                    class="sample-pill"
                    [style.background]="previewTokens().primary"
                    [style.color]="previewTokens().brandPrimaryContrast"
                  >{{ i18n.isRtl() ? 'نص الزر' : 'CTA Text' }}</span>
                  <span class="sm muted">{{ i18n.isRtl() ? 'لون النص التلقائي:' : 'Auto contrast:' }}</span>
                  <code class="ltr mono iso">{{ previewTokens().brandPrimaryContrast }}</code>
                </div>
                <span class="tag is-ok tab ltr">{{ contrastInfo().ratio }} · WCAG {{ contrastInfo().grade }}</span>
              </div>

              <!-- Actions -->
              <div class="actions-row fx">
                <button
                  type="button"
                  class="br-cta-primary bt"
                  data-testid="save-branding-btn"
                  [disabled]="isSaving() || isUploadingLogo()"
                  (click)="saveSettings()"
                >
                  <span class="cta-dot" aria-hidden="true"></span>
                  <span>
                    {{ isSaving()
                      ? (i18n.isRtl() ? 'جاري الحفظ...' : 'Saving...')
                      : (i18n.isRtl() ? 'حفظ الهوية البصرية' : 'Save Brand Identity') }}
                  </span>
                  <svg class="ico-sm ref-dir-flip" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
                </button>

                <button
                  type="button"
                  class="br-btn bt"
                  data-testid="reset-branding-btn"
                  [disabled]="isSaving()"
                  (click)="resetColorsToDefault()"
                >
                  <svg class="ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8m0 0V3m0 5h5" /></svg>
                  <span>{{ i18n.isRtl() ? 'استعادة الألوان الافتراضية' : 'Reset Defaults' }}</span>
                </button>
              </div>
            </section>
          </div>

          <!-- Sticky Live 3D Viewer HUD Preview Column -->
          <aside class="br-card preview-card stk" appRevealOnScroll [revealStaggerIndex]="1">
            <div class="card-head fx">
              <div class="fx">
                <span class="dot live-dot" aria-hidden="true"></span>
                <h3>{{ i18n.t('branding.livePreview') }}</h3>
              </div>
              <span class="tag mono ltr">3D HUD</span>
            </div>

            <div
              class="hud-frame"
              data-testid="hud-preview-frame"
              [style.--preview-primary]="previewTokens().primary"
              [style.--preview-accent]="previewTokens().brandAccent"
              [style.--preview-contrast]="previewTokens().brandPrimaryContrast"
            >
              <div class="hud-glow" aria-hidden="true"></div>

              <div class="hud-top fx">
                <div class="hud-brand fx">
                  @if (logoUrl()) {
                    <img [src]="logoUrl()!" [alt]="i18n.isRtl() ? 'معاينة الشعار' : 'Preview logo'" class="hud-logo" />
                  } @else {
                    <span class="hud-badge">3D</span>
                  }
                  <span dir="auto" class="hud-name">{{ displayName.trim() || defaultContactName() || (i18n.isRtl() ? 'اسم المكتب العقاري' : 'Real Estate Office') }}</span>
                </div>
                <span class="hud-status">{{ i18n.isRtl() ? 'محجوز' : 'Reserved' }}</span>
              </div>

              <div class="hud-stage stk">
                <svg class="hud-wire" viewBox="0 0 260 120" aria-hidden="true">
                  <path d="M22 96 130 34 238 96M48 81V48l82-32 82 32v33M130 16v80M22 96h216M72 96V64l58-22 58 22v32" />
                  <circle cx="130" cy="34" r="3" />
                </svg>
                <span class="hud-stage-lbl ltr mono">3D Walkthrough Viewport</span>

                @if (whatsAppNumber.trim()) {
                  <span class="hud-wa fx" data-testid="preview-wa-cta">
                    <svg class="ico-xs" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" /></svg>
                    <span>{{ i18n.isRtl() ? 'استفسر عبر واتساب' : 'Inquire on WhatsApp' }}</span>
                  </span>
                }
              </div>

              <div class="hud-foot fx">
                <span class="hud-mode">{{ i18n.isRtl() ? 'فاضية' : 'Empty' }}</span>
                <span class="hud-mode active fx">
                  <span class="accent-dot" aria-hidden="true"></span>
                  <span>{{ i18n.isRtl() ? 'مفروشة' : 'Furnished' }}</span>
                </span>
              </div>
            </div>

            <div class="token-strip">
              <div class="tok-cell">
                <span class="hint">{{ i18n.isRtl() ? 'الأساسي' : 'Primary' }}</span>
                <div class="fx tok-val">
                  <span class="sw-dot" [style.background]="previewTokens().primary"></span>
                  <code class="ltr mono iso">{{ previewTokens().primary }}</code>
                </div>
              </div>
              <div class="tok-cell">
                <span class="hint">{{ i18n.isRtl() ? 'الثانوي' : 'Accent' }}</span>
                <div class="fx tok-val">
                  <span class="sw-dot" [style.background]="previewTokens().brandAccent"></span>
                  <code class="ltr mono iso">{{ previewTokens().brandAccent }}</code>
                </div>
              </div>
              <div class="tok-cell">
                <span class="hint">{{ i18n.isRtl() ? 'التباين' : 'Contrast' }}</span>
                <div class="fx tok-val">
                  <span class="sw-dot bordered" [style.background]="previewTokens().brandPrimaryContrast"></span>
                  <code class="ltr mono iso">{{ previewTokens().brandPrimaryContrast }}</code>
                </div>
              </div>
            </div>
          </aside>
        </div>
      }

      @if (toastMessage()) {
        <div class="br-toast fx" data-testid="branding-toast" [class.is-error]="toastType() === 'error'" role="status">
          <span class="dot" aria-hidden="true"></span>
          <span>{{ toastMessage() }}</span>
          <button type="button" class="close-sm" (click)="toastMessage.set(null)" [attr.aria-label]="i18n.isRtl() ? 'إغلاق' : 'Dismiss'">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { --l:#ffffff14; --lm:#ffffff1f; --o:#141312; --i:#1c1b19; --t:#eeeae3; --m:#a49d92; --g:#eeeae30f; --b:#eeeae329; --p:var(--ref-brand-primary); --a:var(--ref-brand-accent); display:block; font-family:var(--font-ref-stack); color:var(--t); }
    .stk { display:flex; flex-direction:column; gap:.95rem; &.tight { gap:.3rem; } }
    .fx { display:flex; align-items:center; gap:.55rem; flex-wrap:wrap; }
    .br-page { gap:1.1rem; padding-bottom:1.25rem; }
    svg { fill:none; stroke:currentColor; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; flex-shrink:0; }
    .ico-sm { width:15px; height:15px; } .ico-xs { width:13px; height:13px; }
    .muted { color:var(--m); } .sm { font-size:.79rem; margin:0; } .hint { font-size:.73rem; color:var(--m); line-height:1.45; }
    .tab { font-variant-numeric:tabular-nums; } .mono { font-family:'JetBrains Mono',monospace; } .ltr { direction:ltr; text-align:left; } .min-0 { min-width:0; }
    code.iso { display:inline-block; unicode-bidi:isolate; font-size:.76rem; color:var(--t); }
    .dot { width:6px; height:6px; border-radius:50%; background:var(--p); flex-shrink:0; }
    .sep { opacity:.5; }
    .br-hero { display:flex; align-items:flex-end; justify-content:space-between; flex-wrap:wrap; gap:1rem; padding-bottom:1.1rem; border-bottom:1px solid var(--l); }
    .br-hero-copy { display:flex; flex-direction:column; gap:.42rem; min-width:0; }
    .br-eyebrow { color:var(--m); }
    .br-title { margin:0; font:300 clamp(1.8rem,1.3rem + 1.8vw,2.55rem)/1.2 var(--font-ref-stack); }
    .br-sub { margin:0; font-size:.86rem; max-width:74ch; line-height:1.5; }
    .tag { display:inline-flex; align-items:center; gap:.35rem; padding:.22rem .62rem; border-radius:999px; font-size:.72rem; font-weight:500; border:1px solid var(--lm); background:var(--g); color:#d8d1c5; white-space:nowrap; &.is-info { background:#38bdf81f; border-color:#38bdf852; color:#7dd3fc; } &.is-brand { background:color-mix(in srgb,var(--p) 14%,transparent); border-color:color-mix(in srgb,var(--p) 40%,transparent); color:var(--p); } &.is-ok { background:#10b9811f; border-color:#10b98152; color:#6ee7b7; } }
    .br-grid { display:grid; grid-template-columns:minmax(0,1.22fr) minmax(0,1fr); gap:1.05rem; align-items:start; }
    .br-card { background:var(--i); border:1px solid var(--l); border-radius:10px; padding:1.1rem 1.2rem; }
    .card-head { justify-content:space-between; align-items:flex-start; flex-wrap:nowrap; h2,h3 { margin:0; font-size:1rem; font-weight:500; } }
    .ico-frame { width:34px; height:34px; border-radius:8px; background:var(--o); border:1px solid var(--l); color:var(--m); display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; }
    .field label { font-size:.79rem; font-weight:500; color:#d8d1c5; }
    .label-row { justify-content:space-between; }
    .mini-status { font-size:.7rem; color:#6ee7b7; &.is-bad { color:#fca5a5; } }
    .br-input { width:100%; height:42px; padding:0 .85rem; border-radius:6px; border:1px solid var(--lm); background:var(--o); color:var(--t); font:inherit; font-size:.875rem; outline:none; transition:.4s ease; &:focus { border-color:#f2a33a; box-shadow:0 0 0 3px #f2a33a29; } &.is-invalid { border-color:#ef444499; box-shadow:0 0 0 3px #ef444424; } }
    .hidden-in { display:none; }
    .dropzone { display:flex; align-items:center; gap:1rem; flex-wrap:wrap; padding:1rem; border-radius:10px; background:var(--o); border:1px dashed var(--b); transition:.4s ease; &.drag-over { border-color:var(--p); background:#24221f; } }
    .logo-frame { width:72px; height:72px; border-radius:10px; flex-shrink:0; overflow:hidden; display:flex; align-items:center; justify-content:center; border:1px solid var(--lm); background:repeating-conic-gradient(#252320 0 25%,#1b1a17 0 50%) 0 0/14px 14px; }
    .logo-img { width:100%; height:100%; object-fit:contain; padding:4px; }
    .logo-mono { width:100%; height:100%; display:flex; align-items:center; justify-content:center; font-size:1.35rem; font-weight:700; transition:.4s ease; }
    .dz-copy { flex:1; min-width:160px; strong { font-size:.88rem; font-weight:500; } }
    .chip-row { gap:.35rem; }
    .spec-chip { font-size:.69rem; padding:.14rem .48rem; border-radius:999px; background:var(--i); border:1px solid var(--l); color:var(--m); white-space:nowrap; &.is-warn { color:#fcd34d; border-color:#f2a33a45; background:#f2a33a14; } }
    .err-box { padding:.65rem .85rem; border-radius:8px; background:#ef44441a; border:1px solid #ef444452; color:#fca5a5; font-size:.8rem; flex-wrap:nowrap; }
    .track { width:100%; height:4px; border-radius:999px; background:#eeeae314; overflow:hidden; }
    .track-fill { height:100%; width:42%; border-radius:999px; background:var(--p); animation:indet 1.2s ease-in-out infinite; }
    @keyframes indet { 0%{transform:translateX(-110%);} 100%{transform:translateX(260%);} }
    .colors-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.85rem; }
    .color-pair { display:flex; align-items:center; gap:.55rem; }
    .color-swatch { width:44px; height:42px; padding:2px; border:1px solid var(--lm); border-radius:6px; background:var(--o); cursor:pointer; flex-shrink:0; }
    .presets-row { gap:.5rem; } .preset-list { gap:.4rem; }
    .preset-pill { gap:.32rem; padding:.3rem .65rem; border-radius:999px; background:var(--o); border:1px solid var(--l); color:var(--m); font-size:.73rem; cursor:pointer; transition:.4s ease,transform .45s var(--ease-tactile); &:hover { color:var(--t); border-color:var(--b); transform:translateY(-1px); } &.is-active { color:var(--t); border-color:var(--p); background:#24221f; } }
    .sw-dot { width:10px; height:10px; border-radius:50%; flex-shrink:0; &.secondary { margin-inline-start:-4px; border:1px solid var(--o); } &.bordered { border:1px solid var(--b); } }
    .wcag-bar { justify-content:space-between; padding:.7rem .9rem; border-radius:8px; background:var(--o); border:1px solid var(--l); }
    .sample-pill { font-size:.72rem; font-weight:600; padding:.22rem .6rem; border-radius:999px; transition:.4s ease; }
    .actions-row { padding-top:.35rem; border-top:1px solid var(--l); }
    .bt { display:inline-flex; align-items:center; justify-content:center; gap:.45rem; border-radius:999px; font-weight:500; white-space:nowrap; cursor:pointer; transition:.4s ease,transform .45s var(--ease-tactile); &:disabled { opacity:.45; cursor:not-allowed; } }
    .br-cta-primary { padding:.68rem 1.3rem; background:var(--t); color:var(--i); font-size:.86rem; &:hover:not(:disabled) { background:#f7f4ef; transform:translateY(-1px); } &:hover .ico-sm { transform:translateX(3px); } }
    :host-context([dir='rtl']) .br-cta-primary:hover .ico-sm { transform:scaleX(-1) translateX(3px); }
    .cta-dot { width:7px; height:7px; border-radius:50%; background:var(--p); }
    .br-btn { padding:.62rem 1.05rem; background:var(--g); border:1px solid var(--lm); color:var(--t); font-size:.82rem; &:hover:not(:disabled) { background:#eeeae324; border-color:#eeeae347; transform:translateY(-1px); } &.sm { padding:.48rem .9rem; font-size:.78rem; } }
    .preview-card { position:sticky; top:5.25rem; }
    .live-dot { box-shadow:0 0 0 4px color-mix(in srgb,var(--p) 24%,transparent); }
    .hud-frame { position:relative; overflow:hidden; border-radius:10px; border:1px solid var(--lm); background:linear-gradient(160deg,#181715,#0e0d0c); min-height:290px; padding:.95rem; display:flex; flex-direction:column; justify-content:space-between; gap:1rem; }
    .hud-glow { position:absolute; inset:-40% -20% auto; height:220px; background:radial-gradient(circle,color-mix(in srgb,var(--preview-primary) 28%,transparent),transparent 70%); pointer-events:none; transition:.4s ease; }
    .hud-top,.hud-stage,.hud-foot { position:relative; z-index:1; }
    .hud-top { justify-content:space-between; }
    .hud-brand { padding:.32rem .68rem; border-radius:999px; background:#0e0d0ccc; border:1px solid var(--b); max-width:72%; }
    .hud-logo { width:22px; height:22px; border-radius:50%; object-fit:cover; flex-shrink:0; }
    .hud-badge { width:22px; height:22px; border-radius:50%; background:var(--preview-primary); color:var(--preview-contrast); display:inline-flex; align-items:center; justify-content:center; font-size:.66rem; font-weight:700; transition:.4s ease; }
    .hud-name { font-size:.79rem; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .hud-status { font-size:.69rem; font-weight:600; padding:.22rem .58rem; border-radius:999px; background:#f2a33a24; border:1px solid #f2a33a61; color:#fcd34d; }
    .hud-stage { flex:1; align-items:center; justify-content:center; gap:.55rem; padding:.85rem; border-radius:8px; border:1px dashed #eeeae31f; background:#14131273; }
    .hud-wire { width:100%; max-width:240px; height:auto; stroke:var(--preview-accent); opacity:.55; transition:.4s ease; circle { fill:var(--preview-primary); stroke:none; } }
    .hud-stage-lbl { font-size:.7rem; color:var(--m); letter-spacing:.04em; }
    .hud-wa { padding:.42rem .9rem; border-radius:999px; background:var(--preview-primary); color:var(--preview-contrast); font-size:.76rem; font-weight:600; box-shadow:0 8px 20px #00000059; transition:.4s ease; }
    .hud-foot { justify-content:center; gap:.45rem; }
    .hud-mode { font-size:.72rem; padding:.3rem .8rem; border-radius:999px; background:#0e0d0cb3; border:1px solid var(--lm); color:var(--m); transition:.4s ease; &.active { background:var(--preview-primary); color:var(--preview-contrast); border-color:var(--preview-primary); font-weight:600; } }
    .accent-dot { width:6px; height:6px; border-radius:50%; background:var(--preview-accent); }
    .token-strip { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:.55rem; }
    .tok-cell { padding:.55rem .65rem; border-radius:8px; background:var(--o); border:1px solid var(--l); display:flex; flex-direction:column; gap:.25rem; min-width:0; }
    .tok-val { gap:.35rem; flex-wrap:nowrap; }
    .skel-bar { width:45%; height:18px; border-radius:6px; background:#eeeae314; }
    .skel-in { height:42px; border-radius:6px; background:#eeeae30f; &.lg { height:90px; } } .skel-stage { height:290px; border-radius:10px; background:#eeeae30f; }
    .br-toast { position:fixed; bottom:1.4rem; inset-inline-end:1.5rem; z-index:2000; padding:.68rem 1.05rem; border-radius:999px; background:var(--i); border:1px solid #10b98166; box-shadow:0 12px 32px #00000080; font-size:.82rem; font-weight:500; max-width:calc(100vw - 2rem); &.is-error { border-color:#ef444473; .dot { background:#ef4444; } } }
    .close-sm { width:26px; height:26px; border-radius:50%; border:1px solid var(--b); color:var(--t); display:inline-flex; align-items:center; justify-content:center; cursor:pointer; svg { width:12px; height:12px; } &:hover { background:var(--g); } }
    @media (max-width:960px) { .br-grid { grid-template-columns:1fr; } .preview-card { position:static; } }
    @media (max-width:640px) { .br-toast { inset-inline-end:auto; left:50%; transform:translateX(-50%); } }
    @media (max-width:540px) { .colors-grid { grid-template-columns:1fr; } .token-strip { grid-template-columns:1fr; } .actions-row > button { flex:1 1 auto; } }
  `]
})
export class BrandingSettingsComponent implements OnInit, OnDestroy {
  private readonly brandingService = inject(BrandingService);
  readonly brandingTheme = inject(BrandingThemeService);
  readonly i18n = inject(I18nService);

  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly isUploadingLogo = signal(false);
  readonly isDraggingOver = signal(false);

  readonly logoUrl = signal<string | null>(null);
  readonly defaultContactName = signal<string | null>(null);
  readonly formError = signal<string | null>(null);
  readonly logoError = signal<string | null>(null);

  private readonly displayNameSig = signal('');
  private readonly whatsAppNumberSig = signal('');
  private readonly primaryColorSig = signal(DEFAULT_PRIMARY_COLOR);
  private readonly accentColorSig = signal(DEFAULT_ACCENT_COLOR);

  get displayName(): string { return this.displayNameSig(); }
  set displayName(value: string) { this.displayNameSig.set(value); }

  get whatsAppNumber(): string { return this.whatsAppNumberSig(); }
  set whatsAppNumber(value: string) { this.whatsAppNumberSig.set(value); }

  get primaryColor(): string { return this.primaryColorSig(); }
  set primaryColor(value: string) { this.primaryColorSig.set(value); }

  get accentColor(): string { return this.accentColorSig(); }
  set accentColor(value: string) { this.accentColorSig.set(value); }

  readonly colorPresets: ColorPreset[] = [
    { nameAr: 'زمردي', nameEn: 'Emerald', primary: '#10b981', accent: '#38bdf8' },
    { nameAr: 'عنبر', nameEn: 'Amber', primary: '#d97706', accent: '#f2a33a' },
    { nameAr: 'تركواز', nameEn: 'Teal', primary: '#0f766e', accent: '#f59e0b' },
    { nameAr: 'معماري', nameEn: 'Azure', primary: '#2563eb', accent: '#38bdf8' },
    { nameAr: 'تيراكوتا', nameEn: 'Terracotta', primary: '#c2410c', accent: '#fbbf24' }
  ];

  readonly toastMessage = signal<string | null>(null);
  readonly toastType = signal<'success' | 'error'>('success');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly previewTokens = computed(() =>
    computeBrandTokens(this.primaryColorSig(), this.accentColorSig())
  );

  readonly primaryValid = computed(() => isValidHexColor(this.primaryColorSig()));
  readonly accentValid = computed(() => isValidHexColor(this.accentColorSig()));
  readonly whatsAppValid = computed(() => {
    const v = this.whatsAppNumberSig().trim();
    return !v || WHATSAPP_REGEX.test(v);
  });

  readonly contrastInfo = computed(() => {
    const tok = this.previewTokens();
    const l1 = calcLuminance(tok.primary);
    const l2 = calcLuminance(tok.brandPrimaryContrast);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    return {
      ratio: `${ratio.toFixed(1)}:1`,
      grade: ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA' : 'AA Large'
    };
  });

  ngOnInit(): void {
    this.loadBranding();
  }

  ngOnDestroy(): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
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
        this.formError.set(
          extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر تحميل إعدادات الهوية البصرية' : 'Failed to load branding settings')
        );
      }
    });
  }

  safePrimaryPicker(): string {
    return isValidHexColor(this.primaryColorSig()) ? this.primaryColorSig() : DEFAULT_PRIMARY_COLOR;
  }

  safeAccentPicker(): string {
    return isValidHexColor(this.accentColorSig()) ? this.accentColorSig() : DEFAULT_ACCENT_COLOR;
  }

  onPrimaryColorPick(color: string): void {
    this.primaryColor = color;
  }

  onAccentColorPick(color: string): void {
    this.accentColor = color;
  }

  applyPreset(primary: string, accent: string): void {
    this.primaryColor = primary;
    this.accentColor = accent;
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
      this.showToast(this.i18n.isRtl() ? 'تم رفع وتحديث شعار المكتب بنجاح!' : 'Logo uploaded and updated!', 'success');
    } catch (err: any) {
      const message = err?.message === SVG_BLOCKED_ERROR
        ? SVG_BLOCKED_ERROR
        : extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر رفع شعار المكتب' : 'Failed to upload logo');
      this.logoError.set(message);
    } finally {
      this.isUploadingLogo.set(false);
    }
  }

  saveSettings(): void {
    this.formError.set(null);
    const cleanPrimary = this.primaryColorSig().trim();
    const cleanAccent = this.accentColorSig().trim();
    const cleanWa = this.whatsAppNumberSig().trim();
    const cleanDisplayName = this.displayNameSig().trim();

    if (!isValidHexColor(cleanPrimary)) {
      this.formError.set(
        this.i18n.isRtl()
          ? 'اللون الأساسي يجب أن يكون بصيغة Hex صحيحة مثل #10b981.'
          : 'Primary color must be a valid hex code such as #10b981.'
      );
      return;
    }
    if (!isValidHexColor(cleanAccent)) {
      this.formError.set(
        this.i18n.isRtl()
          ? 'اللون الثانوي يجب أن يكون بصيغة Hex صحيحة مثل #38bdf8.'
          : 'Accent color must be a valid hex code such as #38bdf8.'
      );
      return;
    }
    if (cleanWa && !WHATSAPP_REGEX.test(cleanWa)) {
      this.formError.set(
        this.i18n.isRtl()
          ? 'رقم الواتساب يجب أن يكون من 7 إلى 15 رقماً (يمكن أن يبدأ بـ +).'
          : 'WhatsApp number must contain 7–15 digits (optional leading +).'
      );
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
          this.showToast(
            this.i18n.isRtl() ? 'تم حفظ إعدادات الهوية البصرية بنجاح!' : 'Branding settings saved!',
            'success'
          );
        },
        error: (err) => {
          this.isSaving.set(false);
          this.formError.set(
            extractApiErrorMessage(err, this.i18n.isRtl() ? 'تعذر حفظ إعدادات الهوية البصرية' : 'Failed to save branding settings')
          );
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
