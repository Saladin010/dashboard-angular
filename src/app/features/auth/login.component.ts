import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { I18nService } from '../../core/services/i18n.service';
import { BrandingThemeService } from '../../core/services/branding-theme.service';
import { RevealOnScrollDirective, TextLineRevealDirective } from '../../shared/motion';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RevealOnScrollDirective, TextLineRevealDirective],
  template: `
    <div class="login-page" [class.lights-off]="!lightsOn()" [attr.dir]="i18n.dir()">
      <header class="login-topbar">
        <div class="wordmark ref-latin" aria-label="RealEstate3D">
          <span class="wordmark-bold">RealEstate</span><span class="wordmark-light">3D</span>
        </div>

        <button
          type="button"
          class="ref-btn ref-btn--outline-dark ref-btn--sm lang-switch-btn"
          (click)="i18n.toggleLanguage()"
        >
          <span class="lang-dot" aria-hidden="true"></span>
          <span>{{ i18n.currentLang() === 'ar' ? 'English' : 'العربية' }}</span>
        </button>
      </header>

      <main class="login-shell">
        <section class="login-form-col">
          <div class="login-eyebrow type-eyebrow" appRevealOnScroll [revealStaggerIndex]="0">
            <span class="eyebrow-dot" aria-hidden="true"></span>
            <span>{{ i18n.currentLang() === 'ar' ? 'بوابة المكاتب العقارية' : 'PORTAL ACCESS' }}</span>
          </div>

          <h1 class="login-title type-h2" appTextLineReveal [revealStaggerIndex]="1">
            <span class="re-text-reveal__line">{{ i18n.t('auth.loginTitle') }}</span>
          </h1>

          <p class="login-subtitle type-lead" appRevealOnScroll [revealStaggerIndex]="2">
            {{ i18n.t('auth.loginSubtitle') }}
          </p>

          @if (deactivatedError()) {
            <div class="alert alert-danger" role="alert">
              <svg class="alert-svg" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
              </svg>
              <div class="alert-body">
                <strong>حساب معطل</strong>
                <p>{{ i18n.t('auth.deactivatedAlert') }}</p>
              </div>
            </div>
          }

          @if (errorMessage() && !deactivatedError()) {
            <div class="alert alert-warning" role="alert">
              <svg class="alert-svg" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
              </svg>
              <p>{{ errorMessage() }}</p>
            </div>
          }

          <form class="login-form" [formGroup]="loginForm" (ngSubmit)="onSubmit()" appRevealOnScroll [revealStaggerIndex]="3">
            <div class="form-group">
              <label for="email" class="field-label type-eyebrow">{{ i18n.t('auth.email') }}</label>
              <input
                id="email"
                type="email"
                formControlName="email"
                class="ref-input ref-input--on-dark login-input"
                autocomplete="email"
                placeholder="admin@realestate3d.local"
              />
            </div>

            <div class="form-group">
              <label for="password" class="field-label type-eyebrow">{{ i18n.t('auth.password') }}</label>
              <input
                id="password"
                type="password"
                formControlName="password"
                class="ref-input ref-input--on-dark login-input"
                autocomplete="current-password"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              class="login-submit-btn"
              [disabled]="loginForm.invalid || isLoading()"
            >
              <span class="submit-dot" aria-hidden="true"></span>
              <span class="submit-label">
                @if (isLoading()) {
                  {{ i18n.t('auth.signingIn') }}
                } @else {
                  {{ i18n.t('auth.submit') }}
                }
              </span>
              <svg class="submit-arrow ref-dir-flip" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </button>
          </form>
        </section>

        <section class="login-showcase-col" [appRevealOnScroll]="'clip'" [revealDelay]="120" aria-label="Architectural 3D Studio preview">
          <div class="elevation-card" [class.lights-on]="lightsOn()">
            <div class="elevation-overlay-top">
              <div class="elevation-badge">
                <span class="eyebrow-dot" aria-hidden="true"></span>
                <span class="type-eyebrow">
                  {{ i18n.currentLang() === 'ar' ? 'جولات 3D · تأثيث افتراضي' : 'FEATURED · 3D STUDIO' }}
                </span>
              </div>

              <button
                type="button"
                class="lights-toggle"
                [class.is-on]="lightsOn()"
                [attr.aria-pressed]="lightsOn()"
                (click)="toggleLights()"
              >
                <span class="lights-label ref-latin">LIGHTS</span>
                <span class="lights-track" aria-hidden="true">
                  <span class="lights-thumb"></span>
                </span>
              </button>
            </div>

            <!-- Minimalist cantilevered pavilion elevation (twilight <-> daylight) -->
            <svg class="elevation-svg" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
              <defs>
                <linearGradient id="skyTwilight" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#141312" />
                  <stop offset="55%" stop-color="#24221f" />
                  <stop offset="100%" stop-color="#3a3023" />
                </linearGradient>
                <linearGradient id="skyDay" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#cbd5dc" />
                  <stop offset="58%" stop-color="#dde3e6" />
                  <stop offset="100%" stop-color="#e2dcd2" />
                </linearGradient>
                <linearGradient id="glassWarm" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#f7c879" />
                  <stop offset="52%" stop-color="#f2a33a" />
                  <stop offset="100%" stop-color="#b86b18" />
                </linearGradient>
                <linearGradient id="glassCool" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#9cb0bc" />
                  <stop offset="100%" stop-color="#60737f" />
                </linearGradient>
                <radialGradient id="terraceGlow" cx="50%" cy="20%" r="55%">
                  <stop offset="0%" stop-color="#f2a33a" stop-opacity="0.32" />
                  <stop offset="100%" stop-color="#f2a33a" stop-opacity="0" />
                </radialGradient>
              </defs>

              <!-- Sky layers cross-fade smoothly -->
              <rect class="sky-day" width="800" height="600" fill="url(#skyDay)" />
              <rect class="sky-night" width="800" height="600" fill="url(#skyTwilight)" />

              <!-- Subtle architectural horizon trees -->
              <path class="horizon-trees" d="M0 365 Q70 290 155 340 Q235 280 315 350 L315 415 L0 415 Z M525 350 Q620 275 710 335 Q760 295 800 325 L800 415 L525 415 Z" />

              <!-- Ground & lawn -->
              <rect class="ground-plane" x="0" y="405" width="800" height="195" />
              <ellipse class="terrace-spill" cx="405" cy="430" rx="285" ry="62" fill="url(#terraceGlow)" />

              <!-- Concrete plinth / stepped terrace -->
              <rect class="plinth-lower" x="85" y="406" width="630" height="18" rx="1" />
              <rect class="plinth-upper" x="112" y="388" width="576" height="20" rx="1" />

              <!-- Back structural core -->
              <rect class="wall-back" x="150" y="232" width="500" height="156" />

              <!-- Warm glowing glass bays -->
              <g class="window-bays">
                <rect class="win win-1" x="166" y="246" width="96" height="142" />
                <rect class="win win-2" x="274" y="246" width="142" height="142" />
                <rect class="win win-3" x="428" y="246" width="128" height="142" />
                <rect class="win win-4" x="568" y="246" width="68" height="142" />
              </g>

              <!-- Minimal interior silhouette accents -->
              <g class="interior-lines">
                <rect x="292" y="338" width="76" height="22" rx="2" />
                <rect x="448" y="328" width="88" height="32" rx="2" />
                <rect x="192" y="346" width="44" height="14" rx="2" />
              </g>

              <!-- Subtle diagonal glass reflections -->
              <g class="glass-reflections">
                <polygon points="166,246 218,246 166,338" />
                <polygon points="274,246 338,246 274,358" />
                <polygon points="428,246 484,246 428,348" />
              </g>

              <!-- Dark steel mullions -->
              <g class="mullions">
                <rect x="150" y="232" width="16" height="156" />
                <rect x="262" y="232" width="12" height="156" />
                <rect x="344" y="232" width="6" height="156" />
                <rect x="416" y="232" width="12" height="156" />
                <rect x="492" y="232" width="5" height="156" />
                <rect x="556" y="232" width="12" height="156" />
                <rect x="636" y="232" width="14" height="156" />
              </g>

              <!-- Cantilevered flat roofline + soffit -->
              <polygon class="roof-soffit" points="92,226 708,226 680,248 120,248" />
              <rect class="roof-fascia" x="88" y="206" width="624" height="22" rx="2" />

              <!-- Exterior bollard lights along terrace -->
              <g class="bollards">
                <rect class="bollard-post" x="158" y="394" width="10" height="18" rx="1" />
                <rect class="bollard-lens" x="158" y="394" width="10" height="6" rx="1" />
                <rect class="bollard-post" x="628" y="394" width="10" height="18" rx="1" />
                <rect class="bollard-lens" x="628" y="394" width="10" height="6" rx="1" />
              </g>
            </svg>

            <div class="elevation-stats-card">
              <div class="stat-cell">
                <span class="stat-val">{{ i18n.currentLang() === 'ar' ? 'جولات 3D' : '3D Tours' }}</span>
                <span class="stat-lbl">{{ i18n.currentLang() === 'ar' ? 'استعراض غامر' : 'Spatial Capture' }}</span>
              </div>
              <div class="stat-divider" aria-hidden="true"></div>
              <div class="stat-cell">
                <span class="stat-val">{{ i18n.currentLang() === 'ar' ? 'تأثيث افتراضي' : 'Virtual Staging' }}</span>
                <span class="stat-lbl">{{ i18n.currentLang() === 'ar' ? 'أثاث GLB فوري' : 'Real-Time GLB' }}</span>
              </div>
              <div class="stat-divider" aria-hidden="true"></div>
              <div class="stat-cell">
                <span class="stat-val">{{ i18n.currentLang() === 'ar' ? 'هوية مخصصة' : 'White-Label' }}</span>
                <span class="stat-lbl">{{ i18n.currentLang() === 'ar' ? 'شعار وألوان المكتب' : 'Office Branding' }}</span>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  `,
  styles: [`
    .login-page {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      background-color: var(--ref-obsidian, #141312);
      color: var(--ref-text-on-dark, #eeeae3);
      font-family: var(--font-ref-stack);
      overflow-x: clip;
    }

    .login-topbar {
      height: 88px;
      width: 100%;
      max-width: var(--ref-container-xl, 1360px);
      margin-inline: auto;
      padding-inline: var(--ref-section-px, 40px);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      border-bottom: 1px solid var(--ref-border-dark);
    }

    .wordmark {
      font-size: 1.0625rem;
      line-height: 1;
      letter-spacing: -0.02em;
      color: var(--ref-text-on-dark);
      user-select: none;

      .wordmark-bold { font-weight: 500; }
      .wordmark-light { font-weight: 300; color: var(--ref-text-on-dark-muted); }
    }

    .lang-switch-btn {
      padding: 0.5rem 1.05rem;
      font-size: 0.8125rem;

      .lang-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background-color: var(--ref-amber);
        box-shadow: var(--ref-shadow-glow-sm);
        transition: box-shadow var(--dur-switch) var(--ease-subtle);
      }

      &:hover .lang-dot {
        box-shadow: var(--ref-shadow-glow-lg);
      }
    }

    .login-shell {
      flex: 1;
      width: 100%;
      max-width: var(--ref-container-xl, 1360px);
      margin-inline: auto;
      padding: clamp(24px, 4vw, 56px) var(--ref-section-px, 40px);
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr);
      gap: var(--ref-grid-split-gap, 56px);
      align-items: center;
    }

    .login-form-col {
      display: flex;
      flex-direction: column;
      gap: 1.15rem;
      max-width: 520px;
      width: 100%;
    }

    .login-eyebrow {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      color: var(--ref-text-on-dark-muted);
    }

    .eyebrow-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background-color: var(--ref-amber);
      box-shadow: var(--ref-shadow-glow-sm);
      flex-shrink: 0;
    }

    .login-title {
      color: var(--ref-text-on-dark);
      margin: 0;
      font-size: clamp(2.15rem, 1.45rem + 2.4vw, 3.6rem);
      text-wrap: balance;
    }

    .login-subtitle {
      color: var(--ref-text-on-dark-muted);
      margin: 0 0 0.5rem;
      max-width: 46ch;
    }

    .alert {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      padding: 0.875rem 1rem;
      border-radius: var(--ref-radius-md);
      font-size: 0.875rem;
      line-height: 1.45;

      .alert-svg {
        width: 18px;
        height: 18px;
        flex-shrink: 0;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.7;
        stroke-linecap: round;
        stroke-linejoin: round;
        margin-top: 2px;
      }

      &.alert-danger {
        background-color: rgba(239, 68, 68, 0.12);
        border: 1px solid rgba(239, 68, 68, 0.38);
        color: #fecaca;
        strong { display: block; margin-bottom: 0.15rem; color: #f87171; }
      }

      &.alert-warning {
        background-color: rgba(242, 163, 58, 0.12);
        border: 1px solid rgba(242, 163, 58, 0.38);
        color: #fde68a;
      }
    }

    .login-form {
      display: flex;
      flex-direction: column;
      gap: 1.1rem;
      margin-top: 0.35rem;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
    }

    .field-label {
      color: var(--ref-text-on-dark-muted);
    }

    .login-input {
      height: 50px;
      padding-inline: 1rem;
      background-color: var(--ref-dark-glass);
      border: 1px solid var(--ref-border-dark);
      border-radius: var(--ref-radius-md);
      color: var(--ref-text-on-dark);
      transition:
        border-color var(--dur-glow) var(--ease-subtle),
        box-shadow var(--dur-glow) var(--ease-subtle),
        background-color var(--dur-glow) var(--ease-subtle);

      &:focus {
        border-color: var(--ref-amber);
        box-shadow: 0 0 0 3px rgba(242, 163, 58, 0.16);
        background-color: rgba(238, 234, 227, 0.09);
      }

      &[type='email'],
      &[type='password'] {
        direction: ltr;
        text-align: left;
      }
    }

    .login-submit-btn {
      margin-top: 0.65rem;
      width: 100%;
      height: 52px;
      border-radius: var(--ref-radius-pill);
      background-color: var(--ref-canvas);
      color: var(--ref-ink);
      font-family: var(--font-ref-stack);
      font-size: 0.9375rem;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.65rem;
      cursor: pointer;
      transition:
        background-color var(--dur-glow) var(--ease-subtle),
        transform var(--dur-switch) var(--ease-tactile),
        box-shadow var(--dur-switch) var(--ease-subtle);

      .submit-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background-color: var(--ref-amber);
        box-shadow: var(--ref-shadow-glow-sm);
        transition: box-shadow var(--dur-switch) var(--ease-subtle);
      }

      .submit-arrow {
        width: 16px;
        height: 16px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.75;
        stroke-linecap: round;
        stroke-linejoin: round;
        transition: transform var(--dur-switch) var(--ease-tactile);
      }

      &:hover:not(:disabled) {
        background-color: var(--ref-paper);
        transform: translateY(-1px);
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.35);

        .submit-dot { box-shadow: var(--ref-shadow-glow-lg); }
        .submit-arrow { transform: translateX(4px); }
      }

      &:disabled {
        background-color: rgba(238, 234, 227, 0.78);
        color: rgba(28, 27, 25, 0.85);
        cursor: not-allowed;
      }
    }

    [dir='rtl'] .login-submit-btn:hover:not(:disabled) .submit-arrow {
      transform: scaleX(-1) translateX(4px);
    }

    .login-showcase-col {
      width: 100%;
    }

    .elevation-card {
      position: relative;
      width: 100%;
      aspect-ratio: 4 / 3;
      border-radius: var(--ref-radius-lg);
      background-color: var(--ref-ink);
      border: 1px solid var(--ref-border-dark);
      overflow: hidden;
      box-shadow: 0 28px 64px rgba(0, 0, 0, 0.48);

      .sky-night { opacity: 0; transition: opacity 0.7s var(--ease-subtle); }
      .sky-day { opacity: 1; }
      .horizon-trees { fill: #b4bab4; transition: fill 0.7s var(--ease-subtle); }
      .ground-plane { fill: #8b9484; transition: fill 0.7s var(--ease-subtle); }
      .terrace-spill { opacity: 0; transition: opacity 0.6s var(--ease-subtle); }
      .plinth-lower { fill: #c6bfb3; transition: fill 0.7s var(--ease-subtle); }
      .plinth-upper { fill: #dfd9ce; transition: fill 0.7s var(--ease-subtle); }
      .wall-back { fill: #d0c8bc; transition: fill 0.7s var(--ease-subtle); }
      .win { fill: url(#glassCool); transition: fill 0.45s var(--ease-subtle), opacity 0.45s var(--ease-subtle); }
      .glass-reflections polygon { fill: rgba(255, 255, 255, 0.16); transition: fill 0.7s var(--ease-subtle); }
      .interior-lines rect { fill: rgba(28, 27, 25, 0.16); transition: fill 0.5s var(--ease-subtle); }
      .mullions rect { fill: #24221f; }
      .roof-soffit { fill: #8d8578; transition: fill 0.7s var(--ease-subtle); }
      .roof-fascia { fill: #eeeae3; transition: fill 0.7s var(--ease-subtle); }
      .bollard-post { fill: #2e2c29; }
      .bollard-lens { fill: #8a847a; transition: fill 0.45s var(--ease-subtle); }

      &.lights-on {
        .sky-night { opacity: 1; }
        .horizon-trees { fill: #191815; }
        .ground-plane { fill: #182018; }
        .terrace-spill { opacity: 1; }
        .plinth-lower { fill: #2e2a25; }
        .plinth-upper { fill: #4a3f31; }
        .wall-back { fill: #24201a; }
        .win { fill: url(#glassWarm); }
        .win-2 { transition-delay: 60ms; }
        .win-3 { transition-delay: 120ms; }
        .win-4 { transition-delay: 180ms; }
        .glass-reflections polygon { fill: rgba(255, 240, 210, 0.12); }
        .interior-lines rect { fill: rgba(28, 20, 10, 0.42); }
        .roof-soffit { fill: #7f5728; }
        .roof-fascia { fill: #433d35; }
        .bollard-lens { fill: #f2a33a; }
      }
    }

    .elevation-svg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      display: block;
    }

    .elevation-overlay-top {
      position: absolute;
      top: 16px;
      inset-inline: 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      z-index: 2;
    }

    .elevation-badge {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.4rem 0.85rem;
      border-radius: var(--ref-radius-pill);
      background-color: rgba(247, 244, 239, 0.94);
      color: var(--ref-text-ink);
      border: 1px solid rgba(28, 27, 25, 0.1);
    }

    .lights-toggle {
      direction: ltr;
      display: inline-flex;
      align-items: center;
      gap: 0.55rem;
      padding: 0.35rem 0.4rem 0.35rem 0.85rem;
      border-radius: var(--ref-radius-pill);
      background-color: rgba(20, 19, 18, 0.86);
      border: 1px solid var(--ref-border-dark);
      color: var(--ref-text-on-dark);
      backdrop-filter: blur(8px);
      cursor: pointer;

      .lights-label {
        font-size: 0.75rem;
        font-weight: 500;
        line-height: 1;
        letter-spacing: 0.1em;
      }

      .lights-track {
        position: relative;
        width: 48px;
        height: 26px;
        border-radius: var(--ref-radius-pill);
        background-color: rgba(238, 234, 227, 0.14);
        display: flex;
        align-items: center;
        padding: 3px;
        direction: ltr;
        transition: background-color var(--dur-glow) var(--ease-subtle);
      }

      .lights-thumb {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        background-color: #5d5850;
        transform: translateX(0);
        transition:
          transform var(--dur-switch) var(--ease-tactile),
          background-color var(--dur-switch) var(--ease-subtle),
          box-shadow var(--dur-switch) var(--ease-subtle);
      }

      &.is-on {
        .lights-track { background-color: rgba(242, 163, 58, 0.24); }
        .lights-thumb {
          transform: translateX(22px);
          background-color: var(--ref-amber);
          box-shadow: var(--ref-shadow-glow-lg);
        }
      }
    }

    .elevation-stats-card {
      position: absolute;
      bottom: 16px;
      inset-inline: 16px;
      z-index: 2;
      display: grid;
      grid-template-columns: 1fr auto 1fr auto 1fr;
      align-items: center;
      gap: 0.75rem;
      padding: 0.9rem 1.15rem;
      border-radius: var(--ref-radius-md);
      background-color: rgba(247, 244, 239, 0.95);
      color: var(--ref-text-ink);
      backdrop-filter: blur(8px);
      box-shadow: var(--ref-shadow-card);

      .stat-cell {
        display: flex;
        flex-direction: column;
        gap: 0.15rem;
        min-width: 0;
      }

      .stat-val {
        font-size: 0.9375rem;
        font-weight: 500;
        line-height: 1.2;
        color: var(--ref-text-ink);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .stat-lbl {
        font-size: 0.75rem;
        color: var(--ref-text-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .stat-divider {
        width: 1px;
        height: 28px;
        background-color: var(--ref-border-light);
      }
    }

    @media (max-width: 1023px) {
      .login-shell {
        grid-template-columns: 1fr;
        gap: 32px;
        align-content: start;
      }

      .login-form-col {
        max-width: 100%;
      }

      .elevation-card {
        aspect-ratio: 16 / 10;
      }
    }

    @media (max-width: 640px) {
      .login-topbar {
        height: 76px;
        padding-inline: 16px;
      }

      .login-shell {
        padding: 24px 16px 32px;
      }

      .elevation-overlay-top {
        top: 12px;
        inset-inline: 12px;
      }

      .elevation-badge {
        padding: 0.32rem 0.65rem;
      }

      .elevation-stats-card {
        position: static;
        border-radius: 0;
        box-shadow: none;
        border-top: 1px solid var(--ref-border-light);
        padding: 0.75rem 0.85rem;
        gap: 0.45rem;

        .stat-val { font-size: 0.8125rem; }
        .stat-lbl { font-size: 0.6875rem; }
      }

      .elevation-card {
        aspect-ratio: auto;
        display: flex;
        flex-direction: column;
      }

      .elevation-svg {
        position: relative;
        aspect-ratio: 4 / 3;
      }

      .lights-toggle {
        padding: 0.25rem 0.3rem 0.25rem 0.65rem;
        gap: 0.4rem;

        .lights-label { font-size: 0.6875rem; }
        .lights-track { width: 40px; height: 22px; padding: 3px; }
        .lights-thumb { width: 16px; height: 16px; }
        &.is-on .lights-thumb { transform: translateX(18px); }
      }
    }
  `]
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly brandingTheme = inject(BrandingThemeService);
  readonly i18n = inject(I18nService);

  readonly loginForm = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]]
  });

  readonly isLoading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly deactivatedError = signal(false);
  readonly lightsOn = signal(true);

  toggleLights(): void {
    this.lightsOn.update((on) => !on);
  }

  onSubmit(): void {
    if (this.loginForm.invalid) return;

    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.deactivatedError.set(false);

    this.authService.login(this.loginForm.getRawValue()).subscribe({
      next: () => {
        this.isLoading.set(false);
        const rawReturnUrl = this.route.snapshot.queryParams['returnUrl'] as string | undefined;
        if (this.authService.isSuperAdmin()) {
          this.brandingTheme.resetToDefaults();
          const target = rawReturnUrl && rawReturnUrl.startsWith('/admin') ? rawReturnUrl : '/admin/tenants';
          this.router.navigateByUrl(target);
          return;
        }
        this.brandingTheme.load(true);
        const target = rawReturnUrl && !rawReturnUrl.startsWith('/admin') ? rawReturnUrl : '/dashboard';
        this.router.navigateByUrl(target);
      },
      error: (err: any) => {
        this.isLoading.set(false);
        const detail = err?.error?.detail || err?.error?.message || err?.message || '';

        if (err?.status === 401 && (detail.toLowerCase().includes('deactivated') || detail.toLowerCase().includes('inactive'))) {
          this.deactivatedError.set(true);
        } else {
          this.errorMessage.set(this.i18n.t('auth.invalidCredentials'));
        }
      }
    });
  }
}
