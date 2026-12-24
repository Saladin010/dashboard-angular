import { Component, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SidebarComponent } from './sidebar.component';
import { HeaderComponent } from './header.component';
import { I18nService } from '../core/services/i18n.service';
import { AuthService } from '../core/services/auth.service';
import { BrandingThemeService } from '../core/services/branding-theme.service';

@Component({
  selector: 'app-layout',
  standalone: true,
  imports: [CommonModule, RouterModule, SidebarComponent, HeaderComponent],
  host: {
    '(document:keydown.escape)': 'closeMobileMenu()'
  },
  template: `
    <div class="app-layout" [attr.dir]="i18n.dir()">
      <app-sidebar [mobileOpen]="mobileMenuOpen()" (closeMenu)="closeMobileMenu()"></app-sidebar>

      <div class="main-wrapper">
        <app-header
          [mobileOpen]="mobileMenuOpen()"
          (menuToggle)="toggleMobileMenu()"
        ></app-header>

        <main class="page-content">
          <router-outlet></router-outlet>
        </main>
      </div>
    </div>
  `,
  styles: [`
    .app-layout {
      display: flex;
      min-height: 100vh;
      width: 100%;
      background-color: var(--ref-obsidian, #141312);
      color: var(--ref-text-on-dark, #eeeae3);
      font-family: var(--font-ref-stack);
      overflow-x: clip;
    }

    .main-wrapper {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .page-content {
      flex: 1;
      padding: 1.75rem clamp(1rem, 2.5vw, 2.5rem);
      max-width: var(--ref-container-max, 1440px);
      width: 100%;
      margin: 0 auto;
    }

    @media (max-width: 768px) {
      .page-content {
        padding: 1rem;
      }
    }
  `]
})
export class LayoutComponent {
  readonly i18n = inject(I18nService);
  private readonly authService = inject(AuthService);
  private readonly brandingTheme = inject(BrandingThemeService);
  readonly mobileMenuOpen = signal(false);

  constructor() {
    effect(() => {
      const user = this.authService.currentUser();
      if (!user || user.role === 'SuperAdmin') {
        this.brandingTheme.resetToDefaults();
      } else {
        this.brandingTheme.load();
      }
    });
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update((open) => !open);
  }

  closeMobileMenu(): void {
    if (this.mobileMenuOpen()) {
      this.mobileMenuOpen.set(false);
    }
  }
}
