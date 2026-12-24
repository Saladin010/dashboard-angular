import { Component, inject, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { I18nService } from '../core/services/i18n.service';
import { AuthService } from '../core/services/auth.service';
import { BrandingThemeService } from '../core/services/branding-theme.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [CommonModule],
  template: `
    <header class="top-header">
      <div class="header-content">
        <div class="header-start">
          <button
            type="button"
            class="menu-toggle-btn"
            [class.is-open]="mobileOpen()"
            [attr.aria-expanded]="mobileOpen()"
            (click)="menuToggle.emit()"
            aria-label="Toggle Menu"
          >
            <span class="bar bar-top" aria-hidden="true"></span>
            <span class="bar bar-bottom" aria-hidden="true"></span>
          </button>

          <div class="system-status">
            @if (!authService.isSuperAdmin() && brandingTheme.branding()?.logoUrl; as logoUrl) {
              <img [src]="logoUrl" alt="Logo" class="header-brand-logo" />
            } @else {
              <span class="status-pulse" aria-hidden="true"></span>
            }
            <span class="status-text">
              {{
                !authService.isSuperAdmin()
                  ? (brandingTheme.branding()?.displayName || brandingTheme.branding()?.defaultContactName || 'RealEstate3D API Live')
                  : 'RealEstate3D Platform Admin'
              }}
            </span>
            @if (authService.isSuperAdmin() || !brandingTheme.branding()?.logoUrl) {
              <span class="mobile-wordmark ref-latin" aria-hidden="true">
                <strong>RealEstate</strong><span>3D</span>
              </span>
            }
          </div>
        </div>

        <div class="header-end">
          <button type="button" class="lang-toggle-btn" (click)="i18n.toggleLanguage()">
            <span class="lang-dot" aria-hidden="true"></span>
            <span>{{ i18n.currentLang() === 'ar' ? 'English' : 'العربية' }}</span>
          </button>

          <div class="user-chip">
            <span class="role-tag type-eyebrow">
              {{
                authService.isSuperAdmin()
                  ? 'SUPER ADMIN'
                  : (authService.isAdmin() ? 'ADMIN' : 'AGENT')
              }}
            </span>
            <span class="chip-divider" aria-hidden="true"></span>
            <span class="user-email ref-latin">{{ authService.currentUser()?.email }}</span>
          </div>
        </div>
      </div>
    </header>
  `,
  styles: [`
    .top-header {
      height: 76px;
      position: sticky;
      top: 0;
      z-index: 40;
      background-color: rgba(20, 19, 18, 0.86);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--ref-border-dark);
      padding-inline: clamp(1rem, 2.5vw, 2.5rem);
      display: flex;
      align-items: center;
      font-family: var(--font-ref-stack);
    }

    .header-content {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      min-width: 0;
    }

    .header-start {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-width: 0;
    }

    /* Circular minimalist toggle mirroring _reference/section-02-nav-mobile.png */
    .menu-toggle-btn {
      display: none;
      position: relative;
      width: 42px;
      height: 42px;
      border-radius: 50%;
      border: 1px solid var(--ref-border-dark);
      background-color: var(--ref-ink);
      color: var(--ref-text-on-dark);
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      cursor: pointer;
      transition:
        background-color var(--dur-glow) var(--ease-subtle),
        border-color var(--dur-glow) var(--ease-subtle);

      &:hover {
        background-color: var(--ref-ink-hover);
      }

      .bar {
        position: absolute;
        width: 18px;
        height: 1.5px;
        border-radius: 1px;
        background-color: currentColor;
        transition: transform var(--dur-switch) var(--ease-tactile);
      }

      .bar-top { transform: translateY(-3.5px); }
      .bar-bottom { transform: translateY(3.5px); }

      &.is-open {
        .bar-top { transform: translateY(0) rotate(45deg); }
        .bar-bottom { transform: translateY(0) rotate(-45deg); }
      }
    }

    .system-status {
      display: inline-flex;
      align-items: center;
      gap: 0.6rem;
      font-size: 0.875rem;
      font-weight: 500;
      color: var(--ref-text-on-dark);
      min-width: 0;

      .status-pulse {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background-color: var(--ref-brand-primary);
        box-shadow: 0 0 10px 2px color-mix(in srgb, var(--ref-brand-primary) 55%, transparent);
        flex-shrink: 0;
      }

      .header-brand-logo {
        width: 26px;
        height: 26px;
        border-radius: var(--ref-radius-md);
        object-fit: cover;
        border: 1px solid var(--ref-border-dark);
        flex-shrink: 0;
      }

      .status-text {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .mobile-wordmark {
        display: none;
        font-size: 0.9375rem;
        line-height: 1;
        letter-spacing: -0.02em;
        color: var(--ref-text-on-dark);
        strong { font-weight: 500; }
        span { font-weight: 300; color: var(--ref-text-on-dark-muted); }
      }
    }

    .header-end {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      flex-shrink: 0;
    }

    .lang-toggle-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      padding: 0.45rem 1rem;
      border-radius: var(--ref-radius-pill);
      background-color: transparent;
      border: 1px solid var(--ref-border-dark);
      color: var(--ref-text-on-dark);
      font-family: var(--font-ref-stack);
      font-size: 0.8125rem;
      font-weight: 500;
      white-space: nowrap;
      transition:
        background-color var(--dur-switch) var(--ease-tactile),
        color var(--dur-switch) var(--ease-tactile),
        border-color var(--dur-switch) var(--ease-tactile);

      .lang-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background-color: var(--ref-amber);
        box-shadow: var(--ref-shadow-glow-sm);
      }

      &:hover {
        background-color: var(--ref-text-on-dark);
        border-color: var(--ref-text-on-dark);
        color: var(--ref-ink);
      }
    }

    .user-chip {
      display: inline-flex;
      align-items: center;
      gap: 0.6rem;
      background-color: var(--ref-dark-glass);
      padding: 0.38rem 0.9rem;
      border-radius: var(--ref-radius-pill);
      border: 1px solid var(--ref-border-dark);

      .role-tag {
        font-size: 0.6875rem;
        color: var(--ref-amber);
        white-space: nowrap;
      }

      .chip-divider {
        width: 1px;
        height: 12px;
        background-color: var(--ref-border-dark);
      }

      .user-email {
        font-size: 0.8125rem;
        color: var(--ref-text-on-dark-muted);
        white-space: nowrap;
      }
    }

    @media (max-width: 768px) {
      .top-header {
        height: 68px;
        padding-inline: 1rem;
      }

      .menu-toggle-btn { display: inline-flex; }
      .status-text,
      .status-pulse,
      .chip-divider,
      .user-email { display: none; }
      .system-status .mobile-wordmark { display: inline-flex; }

      .lang-toggle-btn {
        padding: 0.42rem 0.85rem;
      }

      .user-chip {
        padding: 0.38rem 0.72rem;
      }
    }
  `]
})
export class HeaderComponent {
  readonly i18n = inject(I18nService);
  readonly authService = inject(AuthService);
  readonly brandingTheme = inject(BrandingThemeService);
  readonly mobileOpen = input(false);
  readonly menuToggle = output<void>();
}
