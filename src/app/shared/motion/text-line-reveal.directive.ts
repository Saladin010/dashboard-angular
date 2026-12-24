import {
  DestroyRef,
  Directive,
  ElementRef,
  Input,
  OnInit,
  Renderer2,
  inject
} from '@angular/core';

@Directive({
  selector: '[appTextLineReveal]',
  standalone: true
})
export class TextLineRevealDirective implements OnInit {
  private readonly el = inject(ElementRef<HTMLElement>);
  private readonly renderer = inject(Renderer2);
  private readonly destroyRef = inject(DestroyRef);

  @Input() revealThreshold = 0.15;
  @Input() revealDelay?: number;
  @Input() revealStaggerIndex?: number;
  @Input() revealOnce = true;

  private observer: IntersectionObserver | null = null;

  ngOnInit(): void {
    const host = this.el.nativeElement;
    this.renderer.addClass(host, 're-text-reveal');

    if (this.revealStaggerIndex !== undefined) {
      host.style.setProperty('--stagger-index', String(this.revealStaggerIndex));
    }
    if (this.revealDelay !== undefined && this.revealDelay >= 0) {
      const inner = host.querySelector('.re-text-reveal__line') as HTMLElement | null;
      if (inner) {
        this.renderer.setStyle(inner, 'transitionDelay', `${this.revealDelay}ms`);
      }
    }

    if (this.prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      this.renderer.addClass(host, 'is-visible');
      return;
    }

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
      { threshold: this.revealThreshold }
    );

    this.observer.observe(host);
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
