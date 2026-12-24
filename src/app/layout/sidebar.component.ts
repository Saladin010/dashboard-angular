import { Component, inject, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { I18nService } from '../core/services/i18n.service';
import { AuthService } from '../core/services/auth.service';
import { BrandingThemeService } from '../core/services/branding-theme.service';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    <div
      class="sidebar-overlay"
      [class.is-visible]="mobileOpen()"
      (click)="closeMenu.emit()"
      aria-hidden="true"
    ></div>

    <aside class="sidebar" [class.mobile-open]="mobileOpen()" [attr.data-dir]="i18n.dir()">
      <div class="sidebar-header">
        <div class="brand">
          @if (!authService.isSuperAdmin() && brandingTheme.branding()?.logoUrl; as logoUrl) {
            <img [src]="logoUrl" alt="Office logo" class="brand-logo-img" />
          } @else {
            <div class="brand-icon ref-latin">3D</div>
          }
          <div class="brand-text">
            <h2>
              {{
                !authService.isSuperAdmin()
                  ? (brandingTheme.branding()?.displayName || brandingTheme.branding()?.defaultContactName || i18n.t('app.title'))
                  : i18n.t('app.title')
              }}
            </h2>
            <span>{{ i18n.t('app.subtitle') }}</span>
          </div>
        </div>

        <button
          type="button"
          class="mobile-close-btn"
          (click)="closeMenu.emit()"
          aria-label="Close menu"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>

      <nav class="sidebar-nav">
        @if (authService.isSuperAdmin()) {
          <a
            routerLink="/admin/tenants"
            routerLinkActive="active"
            class="nav-link"
            (click)="closeMenu.emit()"
          >
            <svg class="nav-svg" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5M9 10h1m4 0h1m-6 3h1m4 0h1" />
            </svg>
            <span class="nav-item-label">{{ i18n.t('app.tenants') }}</span>
            <span class="nav-dot" aria-hidden="true"></span>
          </a>

          <a
            routerLink="/admin/furniture"
            routerLinkActive="active"
            class="nav-link"
            (click)="closeMenu.emit()"
          >
            <svg class="nav-svg" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2v-5Zm4 5v2m12-2v2" />
            </svg>
            <span class="nav-item-label">{{ i18n.t('app.sharedFurniture') }}</span>
            <span class="nav-dot" aria-hidden="true"></span>
          </a>
        } @else {
          <a
            routerLink="/dashboard"
            routerLinkActive="active"
            [routerLinkActiveOptions]="{ exact: true }"
            class="nav-link"
            (click)="closeMenu.emit()"
          >
            <svg class="nav-svg" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 13h8V3H3v10Zm10 8h8V11h-8v10ZM3 21h8v-4H3v4Zm10-12h8V3h-8v6Z" />
            </svg>
            <span class="nav-item-label">{{ i18n.t('app.dashboard') }}</span>
            <span class="nav-dot" aria-hidden="true"></span>
          </a>

          <a
            routerLink="/properties"
            routerLinkActive="active"
            class="nav-link"
            (click)="closeMenu.emit()"
          >
            <svg class="nav-svg" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9 21v-6h6v6" />
            </svg>
            <span class="nav-item-label">{{ i18n.t('app.properties') }}</span>
            <span class="nav-dot" aria-hidden="true"></span>
          </a>

          <a
            routerLink="/scans"
            routerLinkActive="active"
            class="nav-link"
            (click)="closeMenu.emit()"
          >
            <svg class="nav-svg" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 8V6a2 2 0 0 1 2-2h2M4 16v2a2 2 0 0 0 2 2h2m8-16h2a2 2 0 0 1 2 2v2m-4 12h2a2 2 0 0 0 2-2v-2M12 8l4 2.3v4.4L12 17l-4-2.3v-4.4L12 8Z" />
            </svg>
            <span class="nav-item-label">{{ i18n.t('app.scans') }}</span>
            <span class="nav-dot" aria-hidden="true"></span>
          </a>

          <a
            routerLink="/studio"
            routerLinkActive="active"
            class="nav-link"
            (click)="closeMenu.emit()"
          >
            <svg class="nav-svg" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 10L3 7m9 5 9-5m-9 5v10" />
            </svg>
            <span class="nav-item-label">{{ i18n.t('scans.studio') }}</span>
            <span class="nav-dot" aria-hidden="true"></span>
          </a>

          <a
            routerLink="/furniture"
            routerLinkActive="active"
            class="nav-link"
            (click)="closeMenu.emit()"
          >
            <svg class="nav-svg" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2v-5Zm4 5v2m12-2v2" />
            </svg>
            <span class="nav-item-label">{{ i18n.t('app.furniture') }}</span>
            <span class="nav-dot" aria-hidden="true"></span>
          </a>

          @if (authService.isAdmin()) {
            <a
              routerLink="/agents"
              routerLinkActive="active"
              class="nav-link"
              (click)="closeMenu.emit()"
            >
              <svg class="nav-svg" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m7-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
              <span class="nav-item-label">{{ i18n.t('app.users') }}</span>
              <span class="nav-dot" aria-hidden="true"></span>
            </a>

            <a
              routerLink="/settings/branding"
              routerLinkActive="active"
              class="nav-link"
              (click)="closeMenu.emit()"
            >
              <svg class="nav-svg" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 22a10 10 0 1 1 10-10c0 2.5-2 4-4.5 4H16a1.5 1.5 0 0 0-1.5 1.5c0 .4.15.77.4 1.06.35.4.55.9.55 1.44 0 1.1-.9 2-2 2h-1.45ZM7.5 10.5h.01M10.5 7.5h.01M14.5 7.5h.01M17.5 10.5h.01" />
              </svg>
              <span class="nav-item-label">{{ i18n.t('app.branding') }}</span>
              <span class="nav-dot" aria-hidden="true"></span>
            </a>
          }
        }
      </nav>

      <div class="sidebar-footer">
        <div class="user-profile">
          <div class="user-avatar">
            {{ (authService.currentUser()?.fullName || 'U').charAt(0) }}
          </div>
          <div class="user-details">
            <span class="user-name">{{ authService.currentUser()?.fullName }}</span>
            <span class="user-role-badge type-eyebrow">
              {{
                authService.isSuperAdmin()
                  ? i18n.t('app.superAdmin')
                  : (authService.isAdmin() ? i18n.t('app.admin') : i18n.t('app.agent'))
              }}
            </span>
          </div>
        </div>

        <div class="footer-actions">
          <button type="button" class="btn-lang" (click)="i18n.toggleLanguage()">
            <svg class="btn-svg" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-9.5 10h19M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z" />
            </svg>
            <span>{{ i18n.currentLang() === 'ar' ? 'English' : 'العربية' }}</span>
          </button>

          <button
            type="button"
            class="btn-logout"
            (click)="logout()"
            [title]="i18n.t('app.logout')"
            [attr.aria-label]="i18n.t('app.logout')"
          >
            <svg class="btn-svg" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9" />
            </svg>
          </button>
        </div>
      </div>
    </aside>
  `,
  styles: [`
    .sidebar-overlay {
      display: none;
      position: fixed;
      inset: 0;
      background-color: rgba(20, 19, 18, 0.72);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      z-index: 900;
      opacity: 0;
      pointer-events: none;
      transition: opacity var(--dur-switch) var(--ease-subtle);

      &.is-visible {
        opacity: 1;
        pointer-events: auto;
      }
    }

    .sidebar {
      width: 272px;
      height: 100vh;
      background-color: var(--ref-ink, #1c1b19);
      border-inline-end: 1px solid var(--ref-border-dark);
      display: flex;
      flex-direction: column;
      position: sticky;
      top: 0;
      user-select: none;
      flex-shrink: 0;
      font-family: var(--font-ref-stack);
    }

    .sidebar-header {
      min-height: 76px;
      padding: 1rem 1.25rem;
      border-bottom: 1px solid var(--ref-border-dark);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-width: 0;

      .brand-icon {
        width: 40px;
        height: 40px;
        background-color: var(--ref-brand-primary);
        color: var(--ref-brand-contrast);
        border-radius: var(--ref-radius-md);
        display: flex;
        align-items: center;
        justify-content: center;
        font-weight: 500;
        font-size: 1rem;
        flex-shrink: 0;
      }

      .brand-logo-img {
        width: 40px;
        height: 40px;
        border-radius: var(--ref-radius-md);
        object-fit: cover;
        border: 1px solid var(--ref-border-dark);
        background-color: var(--ref-obsidian);
        flex-shrink: 0;
      }

      .brand-text {
        display: flex;
        flex-direction: column;
        gap: 0.12rem;
        min-width: 0;

        h2 {
          font-size: 0.9375rem;
          font-weight: 500;
          color: var(--ref-text-on-dark);
          line-height: 1.2;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        span {
          font-size: 0.6875rem;
          line-height: 1.3;
          color: var(--ref-text-on-dark-muted);
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
      }
    }

    .mobile-close-btn {
      display: none;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      border: 1px solid var(--ref-border-dark);
      color: var(--ref-text-on-dark);
      align-items: center;
      justify-content: center;
      flex-shrink: 0;

      svg {
        width: 16px;
        height: 16px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.75;
        stroke-linecap: round;
      }

      &:hover {
        background-color: var(--ref-dark-glass);
      }
    }

    .sidebar-nav {
      flex: 1;
      padding: 1.15rem 0.85rem;
      display: flex;
      flex-direction: column;
      gap: 0.3rem;
      overflow-y: auto;
    }

    .nav-link {
      display: flex;
      align-items: center;
      gap: 0.7rem;
      padding: 0.72rem 0.95rem;
      border-radius: var(--ref-radius-md);
      border: 1px solid transparent;
      color: var(--ref-text-on-dark-muted);
      font-weight: 500;
      font-size: 0.9375rem;
      transition:
        color var(--dur-color) var(--ease-subtle),
        background-color var(--dur-glow) var(--ease-subtle),
        border-color var(--dur-glow) var(--ease-subtle),
        transform var(--dur-switch) var(--ease-tactile);

      .nav-svg {
        width: 18px;
        height: 18px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.6;
        stroke-linecap: round;
        stroke-linejoin: round;
        flex-shrink: 0;
      }

      .nav-item-label {
        flex: 1;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .nav-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background-color: var(--ref-amber);
        box-shadow: var(--ref-shadow-glow-sm);
        opacity: 0;
        transform: scale(0.6);
        flex-shrink: 0;
        transition:
          opacity var(--dur-glow) var(--ease-subtle),
          transform var(--dur-switch) var(--ease-tactile),
          background-color var(--dur-glow) var(--ease-subtle),
          box-shadow var(--dur-glow) var(--ease-subtle);
      }

      &:hover {
        background-color: var(--ref-dark-glass);
        color: var(--ref-text-on-dark);
        transform: translateX(-3px);

        .nav-dot {
          opacity: 1;
          transform: scale(1);
        }
      }

      &.active {
        background-color: rgba(238, 234, 227, 0.09);
        border-color: var(--ref-border-dark);
        color: var(--ref-text-on-dark);

        .nav-dot {
          opacity: 1;
          transform: scale(1);
          background-color: var(--ref-brand-primary);
          box-shadow: 0 0 10px 2px color-mix(in srgb, var(--ref-brand-primary) 55%, transparent);
        }
      }
    }

    .sidebar[data-dir='ltr'] .nav-link:hover {
      transform: translateX(3px);
    }

    .sidebar-footer {
      padding: 1.1rem 1.15rem;
      border-top: 1px solid var(--ref-border-dark);
      background-color: var(--ref-obsidian, #141312);
      display: flex;
      flex-direction: column;
      gap: 0.9rem;
    }

    .user-profile {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-width: 0;

      .user-avatar {
        width: 38px;
        height: 38px;
        border-radius: 50%;
        background-color: var(--ref-charcoal);
        color: var(--ref-text-on-dark);
        display: flex;
        align-items: center;
        justify-content: center;
        font-weight: 500;
        font-size: 0.9375rem;
        border: 1px solid var(--ref-brand-primary);
        flex-shrink: 0;
      }

      .user-details {
        display: flex;
        flex-direction: column;
        gap: 0.1rem;
        min-width: 0;

        .user-name {
          font-size: 0.875rem;
          font-weight: 500;
          color: var(--ref-text-on-dark);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .user-role-badge {
          font-size: 0.6875rem;
          color: var(--ref-amber);
        }
      }
    }

    .footer-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;

      .btn-svg {
        width: 15px;
        height: 15px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.7;
        stroke-linecap: round;
        stroke-linejoin: round;
      }

      .btn-lang {
        flex: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 0.45rem;
        font-size: 0.8125rem;
        font-weight: 500;
        color: var(--ref-text-on-dark);
        padding: 0.48rem 0.85rem;
        border-radius: var(--ref-radius-pill);
        background-color: var(--ref-dark-glass);
        border: 1px solid var(--ref-border-dark);
        transition:
          background-color var(--dur-switch) var(--ease-tactile),
          color var(--dur-switch) var(--ease-tactile);

        &:hover {
          background-color: var(--ref-text-on-dark);
          color: var(--ref-ink);
        }
      }

      .btn-logout {
        width: 36px;
        height: 36px;
        border-radius: 50%;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: #f87171;
        background-color: rgba(239, 68, 68, 0.12);
        border: 1px solid rgba(239, 68, 68, 0.25);
        flex-shrink: 0;
        transition: background-color var(--dur-glow) var(--ease-subtle);

        &:hover {
          background-color: rgba(239, 68, 68, 0.24);
        }
      }
    }

    @media (max-width: 768px) {
      .sidebar-overlay { display: block; }
      .mobile-close-btn { display: inline-flex; }

      .sidebar {
        position: fixed;
        top: 0;
        bottom: 0;
        inset-inline-start: 0;
        z-index: 950;
        transform: translateX(100%);
        transition:
          transform var(--dur-ui) var(--ease-tactile),
          box-shadow var(--dur-ui) var(--ease-subtle);

        &[data-dir='ltr'] {
          transform: translateX(-100%);
        }

        &.mobile-open {
          transform: translateX(0);
          box-shadow: 0 24px 48px rgba(0, 0, 0, 0.55);
        }
      }
    }
  `]
})
export class SidebarComponent {
  readonly i18n = inject(I18nService);
  readonly authService = inject(AuthService);
  readonly brandingTheme = inject(BrandingThemeService);
  readonly mobileOpen = input(false);
  readonly closeMenu = output<void>();

  logout(): void {
    this.authService.logout().subscribe();
  }
}
