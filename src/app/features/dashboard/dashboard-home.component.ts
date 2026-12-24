import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { finalize } from 'rxjs';
import { PropertiesService } from '../../core/services/properties.service';
import { AuthService } from '../../core/services/auth.service';
import { I18nService } from '../../core/services/i18n.service';
import { BrandingThemeService } from '../../core/services/branding-theme.service';
import { RevealOnScrollDirective, TextLineRevealDirective } from '../../shared/motion';

@Component({
  selector: 'app-dashboard-home',
  standalone: true,
  imports: [CommonModule, RouterModule, RevealOnScrollDirective, TextLineRevealDirective],
  template: `
    <div class="dashboard-page">
      <!-- Editorial Greeting Header -->
      <header class="dash-hero">
        <div class="dash-hero-copy">
          <div class="dash-eyebrow type-eyebrow" appRevealOnScroll [revealStaggerIndex]="0">
            <span class="eyebrow-dot" aria-hidden="true"></span>
            <span dir="auto">{{ brandingTheme.branding()?.displayName || i18n.t('app.title') }}</span>
            <span class="eyebrow-sep" aria-hidden="true">·</span>
            <span>{{ i18n.currentLang() === 'ar' ? 'نظرة عامة' : 'OVERVIEW' }}</span>
          </div>

          <h1 class="dash-title type-h2" appTextLineReveal [revealStaggerIndex]="1">
            <span class="re-text-reveal__line">{{ i18n.t('app.dashboard') }}</span>
          </h1>

          <p class="dash-subtitle type-lead" appRevealOnScroll [revealStaggerIndex]="2">
            @if (i18n.currentLang() === 'ar') {
              أهلاً بك، {{ authService.currentUser()?.fullName }} — {{ authService.isAdmin() ? i18n.t('app.admin') : i18n.t('app.agent') }}
            } @else {
              Welcome back, {{ authService.currentUser()?.fullName }} — {{ authService.isAdmin() ? i18n.t('app.admin') : i18n.t('app.agent') }}
            }
          </p>
        </div>

        <div class="dash-hero-actions" appRevealOnScroll [revealStaggerIndex]="2">
          <a routerLink="/properties" class="dash-cta-primary">
            <span class="cta-dot" aria-hidden="true"></span>
            <span>+ {{ i18n.t('properties.addProperty') }}</span>
            <svg class="cta-arrow ref-dir-flip" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </a>

          <a routerLink="/studio" class="dash-cta-ghost">
            <span>{{ i18n.t('scans.studio') }}</span>
            <svg class="cta-arrow ref-dir-flip" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </a>
        </div>
      </header>

      <!-- KPI Bento Grid -->
      <section class="kpi-bento" [attr.aria-label]="i18n.currentLang() === 'ar' ? 'إحصائيات المنصة' : 'Platform metrics'">
        <article class="kpi-card" appRevealOnScroll [revealStaggerIndex]="0">
          <div class="kpi-top">
            <span class="kpi-label type-eyebrow">
              {{ i18n.currentLang() === 'ar' ? 'إجمالي العقارات' : 'TOTAL PROPERTIES' }}
            </span>
            <span class="kpi-icon-wrap" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9 21v-6h6v6" />
              </svg>
            </span>
          </div>

          <div class="kpi-body">
            @if (loadingMetrics()) {
              <div class="kpi-skeleton" aria-hidden="true"></div>
            } @else {
              <span class="kpi-value ref-latin">{{ totalProperties() }}</span>
            }
            <span class="kpi-caption">
              {{ i18n.currentLang() === 'ar' ? 'كل الوحدات المسجلة' : 'All registered listings' }}
            </span>
          </div>
        </article>

        <article class="kpi-card kpi-card--brand" appRevealOnScroll [revealStaggerIndex]="1">
          <div class="kpi-top">
            <span class="kpi-label type-eyebrow">
              {{ i18n.currentLang() === 'ar' ? 'العقارات النشطة' : 'ACTIVE LISTINGS' }}
            </span>
            <span class="kpi-icon-wrap is-brand" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </span>
          </div>

          <div class="kpi-body">
            @if (loadingMetrics()) {
              <div class="kpi-skeleton" aria-hidden="true"></div>
            } @else {
              <span class="kpi-value ref-latin">{{ activeProperties() }}</span>
            }
            <div class="window-bar-row">
              <div class="window-bar" aria-hidden="true">
                @for (cell of windowCells; track cell) {
                  <span
                    class="window-cell re-light-glow"
                    [class.is-lit]="!loadingMetrics() && isCellLit(cell)"
                  ></span>
                }
              </div>
              <span class="ratio-pct ref-latin">{{ loadingMetrics() ? '—' : activeRatio() + '%' }}</span>
            </div>
          </div>
        </article>

        <article class="kpi-card" appRevealOnScroll [revealStaggerIndex]="2">
          <div class="kpi-top">
            <span class="kpi-label type-eyebrow">
              {{ i18n.currentLang() === 'ar' ? 'مسودات قيد التجهيز' : 'DRAFTS IN PROGRESS' }}
            </span>
            <span class="kpi-icon-wrap is-amber" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </span>
          </div>

          <div class="kpi-body">
            @if (loadingMetrics()) {
              <div class="kpi-skeleton" aria-hidden="true"></div>
            } @else {
              <span class="kpi-value ref-latin">{{ draftProperties() }}</span>
            }
            <span class="kpi-caption">
              {{ i18n.currentLang() === 'ar' ? 'جاهزة للتحرير والنشر' : 'Ready for studio & publish' }}
            </span>
          </div>
        </article>

        <article class="kpi-card" appRevealOnScroll [revealStaggerIndex]="3">
          <div class="kpi-top">
            <span class="kpi-label type-eyebrow">
              {{ i18n.currentLang() === 'ar' ? 'الصلاحية' : 'WORKSPACE ROLE' }}
            </span>
            <span class="kpi-icon-wrap" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
              </svg>
            </span>
          </div>

          <div class="kpi-body">
            <span class="kpi-role-title">
              {{ authService.isAdmin() ? i18n.t('app.admin') : i18n.t('app.agent') }}
            </span>
            <span class="kpi-role-pill ref-latin">{{ (authService.currentUser()?.role || 'Agent').toUpperCase() }}</span>
          </div>
        </article>
      </section>

      <!-- Secondary Quick Workflows -->
      <section class="workflows-section" [attr.aria-label]="i18n.currentLang() === 'ar' ? 'روابط سريعة' : 'Quick Workflows'">
        <div class="workflows-header" appRevealOnScroll [revealStaggerIndex]="0">
          <div class="dash-eyebrow type-eyebrow">
            <span class="eyebrow-dot is-amber" aria-hidden="true"></span>
            <span>{{ i18n.currentLang() === 'ar' ? 'مسارات العمل' : 'WORKFLOWS' }}</span>
          </div>
          <h2 class="workflows-heading">
            {{ i18n.currentLang() === 'ar' ? 'روابط سريعة' : 'Quick Workflows' }}
          </h2>
        </div>

        <div class="workflows-grid">
          <a routerLink="/properties" class="workflow-card" appRevealOnScroll [revealStaggerIndex]="0">
            <div class="wf-head">
              <span class="wf-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9 21v-6h6v6" />
                </svg>
              </span>
              <svg class="wf-arrow ref-dir-flip" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </div>
            <h3 class="workflow-title">
              {{ i18n.currentLang() === 'ar' ? 'إدارة عقارات المنصة (CRM)' : 'Properties CRM' }}
            </h3>
            <p class="wf-desc">
              {{ i18n.currentLang() === 'ar' ? 'تحديث الوحدات والحالات ومشاركة روابط الجولة.' : 'Manage listings, statuses, and public tour links.' }}
            </p>
          </a>

          <a routerLink="/scans" class="workflow-card" appRevealOnScroll [revealStaggerIndex]="1">
            <div class="wf-head">
              <span class="wf-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M4 8V6a2 2 0 0 1 2-2h2M4 16v2a2 2 0 0 0 2 2h2m8-16h2a2 2 0 0 1 2 2v2m-4 12h2a2 2 0 0 0 2-2v-2M12 8l4 2.3v4.4L12 17l-4-2.3v-4.4L12 8Z" />
                </svg>
              </span>
              <svg class="wf-arrow ref-dir-flip" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </div>
            <h3 class="workflow-title">
              {{ i18n.currentLang() === 'ar' ? 'مراقبة معالجة الـ 3D وتوليد توكن Kaggle' : '3D Scans Pipeline' }}
            </h3>
            <p class="wf-desc">
              {{ i18n.currentLang() === 'ar' ? 'رفع فيديوهات الغرف ومتابعة التحويل إلى GLB.' : 'Upload room clips and monitor GLB processing.' }}
            </p>
          </a>

          <a routerLink="/studio" class="workflow-card" appRevealOnScroll [revealStaggerIndex]="2">
            <div class="wf-head">
              <span class="wf-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 10L3 7m9 5 9-5m-9 5v10" />
                </svg>
              </span>
              <svg class="wf-arrow ref-dir-flip" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </div>
            <h3 class="workflow-title">
              {{ i18n.currentLang() === 'ar' ? 'استوديو التحرير ثلاثي الأبعاد 3D' : '3D Staging Studio' }}
            </h3>
            <p class="wf-desc">
              {{ i18n.currentLang() === 'ar' ? 'تجميع الغرف والأبواب وتوزيع الأثاث ونشر الجولة.' : 'Assemble rooms, doorways, and virtual furniture.' }}
            </p>
          </a>

          <a routerLink="/furniture" class="workflow-card" appRevealOnScroll [revealStaggerIndex]="3">
            <div class="wf-head">
              <span class="wf-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2v-5Zm4 5v2m12-2v2" />
                </svg>
              </span>
              <svg class="wf-arrow ref-dir-flip" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </div>
            <h3 class="workflow-title">
              {{ i18n.t('app.furniture') }}
            </h3>
            <p class="wf-desc">
              {{ i18n.currentLang() === 'ar' ? 'إدارة مكتبة GLB أو توليد مجسمات أثاث بالذكاء الاصطناعي.' : 'Manage GLB assets or generate 3D furniture with AI.' }}
            </p>
          </a>

          @if (authService.isAdmin()) {
            <a routerLink="/agents" class="workflow-card" appRevealOnScroll [revealStaggerIndex]="4">
              <div class="wf-head">
                <span class="wf-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m7-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                </span>
                <svg class="wf-arrow ref-dir-flip" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 12h14m-6-6 6 6-6 6" />
                </svg>
              </div>
              <h3 class="workflow-title">
                {{ i18n.currentLang() === 'ar' ? 'إدارة المستخدمين وحسابات الوكلاء' : 'Team & Agents' }}
              </h3>
              <p class="wf-desc">
                {{ i18n.currentLang() === 'ar' ? 'إضافة الوكلاء وضبط صلاحيات الوصول للمكتب.' : 'Invite agents and control workspace access.' }}
              </p>
            </a>

            <a routerLink="/settings/branding" class="workflow-card" appRevealOnScroll [revealStaggerIndex]="5">
              <div class="wf-head">
                <span class="wf-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="M12 22a10 10 0 1 1 10-10c0 2.5-2 4-4.5 4H16a1.5 1.5 0 0 0-1.5 1.5c0 .4.15.77.4 1.06.35.4.55.9.55 1.44 0 1.1-.9 2-2 2h-1.45ZM7.5 10.5h.01M10.5 7.5h.01M14.5 7.5h.01M17.5 10.5h.01" />
                  </svg>
                </span>
                <span class="brand-swatches" aria-hidden="true">
                  <span class="swatch swatch-primary"></span>
                  <span class="swatch swatch-accent"></span>
                </span>
              </div>
              <h3 class="workflow-title">
                {{ i18n.t('app.branding') }}
              </h3>
              <p class="wf-desc">
                {{ i18n.currentLang() === 'ar' ? 'تخصيص الشعار وألوان الهوية وواجهة الزائر.' : 'Customize logo, theme colors, and viewer HUD.' }}
              </p>
            </a>
          }
        </div>
      </section>
    </div>
  `,
  styles: [`
    .dashboard-page {
      display: flex;
      flex-direction: column;
      gap: 1.65rem;
      font-family: var(--font-ref-stack);
      color: var(--ref-text-on-dark);
    }

    .dash-hero {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 1.25rem;
      padding-bottom: 1.25rem;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }

    .dash-hero-copy {
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
      min-width: 0;
    }

    .dash-eyebrow {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      color: var(--ref-text-on-dark-muted);

      .eyebrow-sep { opacity: 0.5; }
    }

    .eyebrow-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background-color: var(--ref-brand-primary);
      box-shadow: 0 0 10px 2px color-mix(in srgb, var(--ref-brand-primary) 55%, transparent);
      flex-shrink: 0;

      &.is-amber {
        background-color: var(--ref-amber);
        box-shadow: var(--ref-shadow-glow-sm);
      }
    }

    .dash-title {
      margin: 0;
      font-size: clamp(2rem, 1.35rem + 2.2vw, 3.1rem);
      font-weight: 300;
      color: var(--ref-text-on-dark);
    }

    .dash-subtitle {
      margin: 0;
      color: var(--ref-text-on-dark-muted);
      font-size: clamp(0.95rem, 0.9rem + 0.25vw, 1.125rem);
    }

    .dash-hero-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.75rem;
    }

    .cta-arrow {
      width: 15px;
      height: 15px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
      flex-shrink: 0;
      transition: transform var(--dur-switch) var(--ease-tactile);
    }

    .dash-cta-primary,
    .dash-cta-ghost {
      display: inline-flex;
      align-items: center;
      gap: 0.55rem;
      padding: 0.72rem 1.3rem;
      border-radius: var(--ref-radius-pill);
      font-size: 0.9rem;
      font-weight: 500;
      white-space: nowrap;
      transition:
        background-color var(--dur-glow) var(--ease-subtle),
        color var(--dur-glow) var(--ease-subtle),
        border-color var(--dur-glow) var(--ease-subtle),
        transform var(--dur-switch) var(--ease-tactile),
        box-shadow var(--dur-switch) var(--ease-subtle);

      &:hover {
        transform: translateY(-1px);
        .cta-arrow { transform: translateX(4px); }
      }
    }

    .dash-cta-primary {
      background-color: var(--ref-canvas);
      color: var(--ref-ink);
      border: 1px solid transparent;

      .cta-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background-color: var(--ref-brand-primary);
        box-shadow: 0 0 8px 2px color-mix(in srgb, var(--ref-brand-primary) 55%, transparent);
      }

      &:hover {
        background-color: var(--ref-paper);
        box-shadow: 0 10px 24px rgba(0, 0, 0, 0.35);
      }
    }

    .dash-cta-ghost {
      background-color: var(--ref-dark-glass);
      color: var(--ref-text-on-dark);
      border: 1px solid var(--ref-border-dark);

      &:hover {
        background-color: var(--ref-text-on-dark);
        border-color: var(--ref-text-on-dark);
        color: var(--ref-ink);
      }
    }

    :host-context([dir='rtl']) .dash-cta-primary:hover .cta-arrow,
    :host-context([dir='rtl']) .dash-cta-ghost:hover .cta-arrow,
    :host-context([dir='rtl']) .workflow-card:hover .wf-arrow {
      transform: scaleX(-1) translateX(4px);
    }

    .kpi-bento {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 1.15rem;
    }

    .kpi-card {
      background-color: var(--ref-ink);
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: var(--ref-radius-lg);
      padding: 1.15rem 1.25rem;
      min-height: 142px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 0.9rem;
      transition:
        transform var(--dur-switch) var(--ease-tactile),
        background-color var(--dur-glow) var(--ease-subtle),
        border-color var(--dur-glow) var(--ease-subtle),
        box-shadow var(--dur-switch) var(--ease-subtle);

      &:hover {
        transform: translateY(-3px);
        background-color: var(--ref-charcoal);
        border-color: rgba(238, 234, 227, 0.2);
        box-shadow: 0 18px 36px rgba(0, 0, 0, 0.32);
      }

      &--brand:hover {
        border-color: color-mix(in srgb, var(--ref-brand-primary) 45%, rgba(238, 234, 227, 0.16));
      }
    }

    .kpi-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
    }

    .kpi-label {
      color: var(--ref-text-on-dark-muted);
    }

    .kpi-icon-wrap {
      width: 36px;
      height: 36px;
      border-radius: var(--ref-radius-md);
      background-color: var(--ref-dark-glass);
      border: 1px solid rgba(255, 255, 255, 0.08);
      color: var(--ref-text-on-dark-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;

      svg {
        width: 18px;
        height: 18px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.6;
        stroke-linecap: round;
        stroke-linejoin: round;
      }

      &.is-brand {
        color: var(--ref-brand-primary);
        border-color: color-mix(in srgb, var(--ref-brand-primary) 35%, transparent);
      }

      &.is-amber {
        color: var(--ref-amber);
        border-color: rgba(242, 163, 58, 0.32);
      }
    }

    .kpi-body {
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
      min-width: 0;
    }

    .kpi-value {
      font-size: clamp(2rem, 1.6rem + 1.2vw, 2.65rem);
      font-weight: 300;
      line-height: 1.05;
      font-variant-numeric: tabular-nums;
      color: var(--ref-text-on-dark);
      min-height: 2.65rem;
      align-self: flex-start;
      display: flex;
      align-items: flex-end;
    }

    .kpi-skeleton {
      width: 72px;
      height: 2.3rem;
      margin-bottom: 0.25rem;
      border-radius: var(--ref-radius-md);
      background-color: rgba(238, 234, 227, 0.1);
      animation: kpiPulse 1.4s ease-in-out infinite;
    }

    @keyframes kpiPulse {
      0%, 100% { opacity: 0.45; }
      50% { opacity: 0.9; }
    }

    .kpi-caption {
      font-size: 0.8125rem;
      color: var(--ref-text-on-dark-muted);
    }

    .window-bar-row {
      display: flex;
      align-items: center;
      gap: 0.65rem;
    }

    .window-bar {
      flex: 1;
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 4px;
    }

    .window-cell {
      height: 9px;
      border-radius: 2px;
      background-color: rgba(238, 234, 227, 0.1);

      &.is-lit {
        background-color: var(--ref-brand-primary);
        box-shadow: 0 0 8px 0 color-mix(in srgb, var(--ref-brand-primary) 55%, transparent);
      }
    }

    .ratio-pct {
      font-size: 0.75rem;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      color: var(--ref-text-on-dark-muted);
      flex-shrink: 0;
    }

    .kpi-role-title {
      font-size: 1.375rem;
      font-weight: 400;
      line-height: 1.25;
      color: var(--ref-text-on-dark);
      min-height: 2.85rem;
      display: flex;
      align-items: flex-end;
    }

    .kpi-role-pill {
      align-self: flex-start;
      display: inline-flex;
      padding: 0.22rem 0.65rem;
      border-radius: var(--ref-radius-pill);
      font-size: 0.6875rem;
      font-weight: 500;
      letter-spacing: 0.1em;
      background-color: rgba(242, 163, 58, 0.14);
      border: 1px solid rgba(242, 163, 58, 0.35);
      color: var(--ref-amber);
    }

    .workflows-section {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      padding-top: 1.35rem;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
    }

    .workflows-header {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
    }

    .workflows-heading {
      margin: 0;
      font-size: 1.25rem;
      font-weight: 400;
      color: var(--ref-text-on-dark);
    }

    .workflows-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 1rem;
    }

    .workflow-card {
      background-color: var(--ref-ink);
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: var(--ref-radius-lg);
      padding: 1.1rem 1.25rem;
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
      text-decoration: none;
      color: inherit;
      transition:
        transform var(--dur-switch) var(--ease-tactile),
        background-color var(--dur-glow) var(--ease-subtle),
        border-color var(--dur-glow) var(--ease-subtle),
        box-shadow var(--dur-switch) var(--ease-subtle);

      &:hover {
        transform: translateY(-3px);
        background-color: var(--ref-charcoal);
        border-color: color-mix(in srgb, var(--ref-brand-primary) 42%, rgba(238, 234, 227, 0.18));
        box-shadow: 0 18px 36px rgba(0, 0, 0, 0.32);

        .wf-icon {
          color: var(--ref-brand-primary);
          border-color: color-mix(in srgb, var(--ref-brand-primary) 42%, transparent);
        }

        .wf-arrow {
          color: var(--ref-text-on-dark);
          transform: translateX(4px);
        }
      }
    }

    .wf-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 0.35rem;
    }

    .wf-icon {
      width: 40px;
      height: 40px;
      border-radius: var(--ref-radius-md);
      background-color: var(--ref-dark-glass);
      border: 1px solid rgba(255, 255, 255, 0.08);
      color: var(--ref-text-on-dark);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: color var(--dur-glow) var(--ease-subtle), border-color var(--dur-glow) var(--ease-subtle);

      svg {
        width: 20px;
        height: 20px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.6;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
    }

    .wf-arrow {
      width: 16px;
      height: 16px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.7;
      stroke-linecap: round;
      stroke-linejoin: round;
      color: var(--ref-text-on-dark-muted);
      transition: color var(--dur-glow) var(--ease-subtle), transform var(--dur-switch) var(--ease-tactile);
    }

    .brand-swatches {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;

      .swatch {
        width: 12px;
        height: 12px;
        border-radius: 50%;
        border: 1px solid rgba(255, 255, 255, 0.25);
      }

      .swatch-primary { background-color: var(--ref-brand-primary); }
      .swatch-accent { background-color: var(--ref-brand-accent); }
    }

    .workflow-title {
      margin: 0;
      font-size: 1rem;
      font-weight: 500;
      line-height: 1.35;
      color: var(--ref-text-on-dark);
    }

    .wf-desc {
      margin: 0;
      font-size: 0.84rem;
      line-height: 1.5;
      color: var(--ref-text-on-dark-muted);
    }

    @media (max-width: 1120px) {
      .kpi-bento { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }

    @media (max-width: 1024px) {
      .workflows-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }

    @media (max-width: 640px) {
      .dashboard-page { gap: 1.75rem; }
      .dash-hero { align-items: stretch; padding-bottom: 1.35rem; }
      .dash-hero-actions { width: 100%; }
      .dash-cta-primary, .dash-cta-ghost { flex: 1 1 auto; justify-content: center; }
      .workflows-grid { grid-template-columns: 1fr; }
    }

    @media (max-width: 560px) {
      .kpi-bento { grid-template-columns: 1fr; }
      .kpi-card { min-height: 140px; }
    }

    @media (prefers-reduced-motion: reduce) {
      .kpi-skeleton { animation: none; opacity: 0.6; }
    }
  `]
})
export class DashboardHomeComponent implements OnInit {
  private readonly propertiesService = inject(PropertiesService);
  readonly authService = inject(AuthService);
  readonly i18n = inject(I18nService);
  readonly brandingTheme = inject(BrandingThemeService);

  readonly totalProperties = signal(0);
  readonly activeProperties = signal(0);
  readonly draftProperties = signal(0);
  readonly loadingMetrics = signal(true);

  readonly windowCells = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  readonly activeRatio = computed(() => {
    const total = this.totalProperties();
    if (total <= 0) return 0;
    return Math.min(100, Math.round((this.activeProperties() / total) * 100));
  });

  isCellLit(cellIndex: number): boolean {
    const threshold = (cellIndex + 1) * (100 / this.windowCells.length);
    return threshold <= this.activeRatio() || (this.activeRatio() > 0 && cellIndex === 0);
  }

  ngOnInit(): void {
    let pending = 3;
    const markDone = () => {
      pending -= 1;
      if (pending <= 0) {
        this.loadingMetrics.set(false);
      }
    };

    this.propertiesService.getProperties({ pageSize: 1 })
      .pipe(finalize(markDone))
      .subscribe({
        next: (res) => this.totalProperties.set(res.totalCount),
        error: () => {}
      });

    this.propertiesService.getProperties({ status: 'Active', pageSize: 1 })
      .pipe(finalize(markDone))
      .subscribe({
        next: (res) => this.activeProperties.set(res.totalCount),
        error: () => {}
      });

    this.propertiesService.getProperties({ status: 'Draft', pageSize: 1 })
      .pipe(finalize(markDone))
      .subscribe({
        next: (res) => this.draftProperties.set(res.totalCount),
        error: () => {}
      });
  }
}
