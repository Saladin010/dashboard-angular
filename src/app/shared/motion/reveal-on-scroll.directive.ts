import {
  DestroyRef,
  Directive,
  ElementRef,
  Input,
  OnInit,
  Renderer2,
  inject
} from '@angular/core';

export type RevealVariant = 'slide' | 'fade' | 'clip' | 'quote';

@Directive({
  selector: '[appRevealOnScroll]',
  standalone: true
})
export class RevealOnScrollDirective implements OnInit {
  private readonly el = inject(ElementRef<HTMLElement>);
  private readonly renderer = inject(Renderer2);
  private readonly destroyRef = inject(DestroyRef);

  @Input('appRevealOnScroll') variant: RevealVariant | '' = 'slide';
  @Input() revealThreshold = 0.15;
  @Input() revealDelay?: number;
  @Input() revealStaggerIndex?: number;
  @Input() revealOnce = true;

  private observer: IntersectionObserver | null = null;

  ngOnInit(): void {
    const host = this.el.nativeElement;
    const mode: RevealVariant = this.variant || 'slide';

    this.renderer.addClass(host, 're-reveal');
    if (mode !== 'slide') {
      this.renderer.addClass(host, `re-reveal--${mode}`);
    }

    if (this.revealStaggerIndex !== undefined) {
      host.style.setProperty('--stagger-index', String(this.revealStaggerIndex));
    }
    if (this.revealDelay !== undefined && this.revealDelay >= 0) {
      this.renderer.setStyle(host, 'transitionDelay', `${this.revealDelay}ms`);
    }

    if (this.prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      this.renderer.addClass(host, 'is-visible');
      return;
    }

    const observerThreshold = mode === 'clip' ? 0 : this.revealThreshold;

    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            this.renderer.addClass(host, 'is-visible');
            if (this.revealOnce) {
              this.disconnect();
            }
          } else if (!this.revealOnce) {
            this.renderer.removeClass(host, 'is-visible');
          }
        }
      },
      { threshold: observerThreshold }
    );

    this.observer.observe(host);

    // Chromium clips IntersectionObserver rects against clip-path: inset(0 0 100% 0),
    // so check the unclipped layout box on the next frame for clip reveals.
    if (mode === 'clip' && typeof requestAnimationFrame === 'function') {
      const rafId = requestAnimationFrame(() => {
        const rect = host.getBoundingClientRect();
        if (rect.height > 0 && rect.width > 0 && rect.top < window.innerHeight && rect.bottom > 0) {
          this.renderer.addClass(host, 'is-visible');
          if (this.revealOnce) {
            this.disconnect();
          }
        }
      });
      this.destroyRef.onDestroy(() => cancelAnimationFrame(rafId));
    }

    this.destroyRef.onDestroy(() => this.disconnect());
  }

  private disconnect(): void {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
  }

  private prefersReducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }
}
