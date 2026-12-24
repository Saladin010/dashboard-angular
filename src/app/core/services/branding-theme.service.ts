import { Injectable, inject, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { BrandingService } from './branding.service';
import { OfficeBrandingDto } from '../models/branding.model';

export const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;
export const DEFAULT_PRIMARY_COLOR = '#10b981';
export const DEFAULT_PRIMARY_HOVER = '#059669';
export const DEFAULT_ACCENT_COLOR = '#38bdf8';

export interface BrandThemeTokens {
  primary: string;
  primaryHover: string;
  brandAccent: string;
  brandPrimaryContrast: '#ffffff' | '#0f172a';
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

function relativeLuminance(hex: string): number {
  const [r8, g8, b8] = parseHexRgb(hex);
  const toLinear = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r8) + 0.7152 * toLinear(g8) + 0.0722 * toLinear(b8);
}

function contrastRatio(lumA: number, lumB: number): number {
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function darkenHex(hex: string, factor = 0.85): string {
  const [r, g, b] = parseHexRgb(hex);
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n * factor)));
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(clamp(r))}${toHex(clamp(g))}${toHex(clamp(b))}`;
}

export function isValidHexColor(value: string | null | undefined): value is string {
  return typeof value === 'string' && HEX_COLOR_REGEX.test(value.trim());
}

export function computeBrandTokens(
  primaryColor?: string | null,
  accentColor?: string | null
): BrandThemeTokens {
  const primary = isValidHexColor(primaryColor) ? primaryColor.trim() : DEFAULT_PRIMARY_COLOR;
  const brandAccent = isValidHexColor(accentColor) ? accentColor.trim() : DEFAULT_ACCENT_COLOR;
  const primaryHover =
    primary.toLowerCase() === DEFAULT_PRIMARY_COLOR
      ? DEFAULT_PRIMARY_HOVER
      : darkenHex(primary, 0.85);

  const lumPrimary = relativeLuminance(primary);
  const lumWhite = 1.0;
  const lumDark = relativeLuminance('#0f172a');
  const whiteContrast = contrastRatio(lumPrimary, lumWhite);
  const darkContrast = contrastRatio(lumPrimary, lumDark);
  const brandPrimaryContrast: '#ffffff' | '#0f172a' =
    whiteContrast >= darkContrast ? '#ffffff' : '#0f172a';

  return {
    primary,
    primaryHover,
    brandAccent,
    brandPrimaryContrast
  };
}

@Injectable({
  providedIn: 'root'
})
export class BrandingThemeService {
  private readonly authService = inject(AuthService);
  private readonly brandingService = inject(BrandingService);

  readonly branding = signal<OfficeBrandingDto | null>(null);
  readonly tokens = signal<BrandThemeTokens>(
    computeBrandTokens(DEFAULT_PRIMARY_COLOR, DEFAULT_ACCENT_COLOR)
  );
  readonly isLoaded = signal(false);

  load(force = false): void {
    if (!this.authService.isAuthenticated() || this.authService.isSuperAdmin()) {
      this.resetToDefaults();
      return;
    }

    if (this.isLoaded() && !force) {
      return;
    }

    this.brandingService.getBranding().subscribe({
      next: (dto) => {
        if (this.authService.isSuperAdmin() || !this.authService.isAuthenticated()) {
          this.resetToDefaults();
          return;
        }
        this.applyBranding(dto);
        this.isLoaded.set(true);
      },
      error: () => {
        // Keep defaults if branding fetch fails
      }
    });
  }

  applyBranding(dto: OfficeBrandingDto): void {
    this.branding.set(dto);
    this.applyColors(dto.primaryColor, dto.accentColor);
  }

  applyColors(primaryColor?: string | null, accentColor?: string | null): BrandThemeTokens {
    const computedTokens = computeBrandTokens(primaryColor, accentColor);
    this.tokens.set(computedTokens);
    this.writeCssVariables(computedTokens);
    return computedTokens;
  }

  resetToDefaults(): void {
    this.branding.set(null);
    this.isLoaded.set(false);
    const defaults = computeBrandTokens(DEFAULT_PRIMARY_COLOR, DEFAULT_ACCENT_COLOR);
    this.tokens.set(defaults);
    this.writeCssVariables(defaults);
  }

  private writeCssVariables(tokens: BrandThemeTokens): void {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const style = document.documentElement.style;
    style.setProperty('--primary', tokens.primary);
    style.setProperty('--primary-hover', tokens.primaryHover);
    style.setProperty('--brand-primary', tokens.primary);
    style.setProperty('--brand-primary-hover', tokens.primaryHover);
    style.setProperty('--brand-accent', tokens.brandAccent);
    style.setProperty('--brand-primary-contrast', tokens.brandPrimaryContrast);
  }
}
