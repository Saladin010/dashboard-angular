import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RevealOnScrollDirective, TextLineRevealDirective } from './index';

@Component({
  standalone: true,
  imports: [RevealOnScrollDirective, TextLineRevealDirective],
  template: `
    <div id="slide" appRevealOnScroll [revealStaggerIndex]="2">Slide</div>
    <div id="clip" [appRevealOnScroll]="'clip'" [revealDelay]="120">Clip</div>
    <div id="fade" [appRevealOnScroll]="'fade'" [revealOnce]="false">Fade</div>
    <div id="headline" appTextLineReveal [revealDelay]="80">
      <span class="re-text-reveal__line">Title</span>
    </div>
  `
})
class MotionHostComponent {}

describe('Motion Directives', () => {
  let fixture: ComponentFixture<MotionHostComponent>;
  let createdObservers: MockIntersectionObserver[];
  let originalIO: typeof IntersectionObserver;
  let originalMatchMedia: typeof window.matchMedia;

  class MockIntersectionObserver {
    callback: IntersectionObserverCallback;
    elements = new Set<Element>();
    disconnected = false;

    constructor(callback: IntersectionObserverCallback) {
      this.callback = callback;
      createdObservers.push(this);
    }

    observe(el: Element): void {
      this.elements.add(el);
    }

    unobserve(el: Element): void {
      this.elements.delete(el);
    }

    disconnect(): void {
      this.disconnected = true;
      this.elements.clear();
    }

    trigger(target: Element, isIntersecting: boolean): void {
      this.callback(
        [{ target, isIntersecting } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver
      );
    }
  }

  beforeEach(async () => {
    createdObservers = [];
    originalIO = window.IntersectionObserver;
    originalMatchMedia = window.matchMedia;

    (window as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver =
      MockIntersectionObserver as unknown as typeof IntersectionObserver;
    window.matchMedia = (() => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia;

    await TestBed.configureTestingModule({
      imports: [MotionHostComponent]
    }).compileComponents();

    fixture = TestBed.createComponent(MotionHostComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    (window as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver =
      originalIO;
    window.matchMedia = originalMatchMedia;
  });

  it('adds reveal classes, stagger index, and toggles visibility on intersect', () => {
    const slide = fixture.nativeElement.querySelector('#slide') as HTMLElement;
    const clip = fixture.nativeElement.querySelector('#clip') as HTMLElement;
    const fade = fixture.nativeElement.querySelector('#fade') as HTMLElement;
    const headline = fixture.nativeElement.querySelector('#headline') as HTMLElement;
    const line = headline.querySelector('.re-text-reveal__line') as HTMLElement;

    expect(slide.classList.contains('re-reveal')).toBeTrue();
    expect(slide.style.getPropertyValue('--stagger-index')).toBe('2');
    expect(clip.classList.contains('re-reveal--clip')).toBeTrue();
    expect(clip.style.transitionDelay).toBe('120ms');
    expect(fade.classList.contains('re-reveal--fade')).toBeTrue();
    expect(headline.classList.contains('re-text-reveal')).toBeTrue();
    expect(line.style.transitionDelay).toBe('80ms');

    // Trigger slide (revealOnce = true -> disconnects)
    createdObservers[0].trigger(slide, true);
    expect(slide.classList.contains('is-visible')).toBeTrue();
    expect(createdObservers[0].disconnected).toBeTrue();

    // Trigger fade (revealOnce = false -> toggles off on exit)
    createdObservers[2].trigger(fade, true);
    expect(fade.classList.contains('is-visible')).toBeTrue();
    createdObservers[2].trigger(fade, false);
    expect(fade.classList.contains('is-visible')).toBeFalse();

    // Trigger headline text reveal
    createdObservers[3].trigger(headline, true);
    expect(headline.classList.contains('is-visible')).toBeTrue();

    // Clean disconnect on destroy
    fixture.destroy();
    expect(createdObservers.every((o) => o.disconnected)).toBeTrue();
  });

  it('reveals immediately without observing when prefers-reduced-motion is enabled', async () => {
    createdObservers = [];
    window.matchMedia = ((q: string) => ({
      matches: q.includes('prefers-reduced-motion'),
      media: q,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false
    })) as unknown as typeof window.matchMedia;

    const reducedFixture = TestBed.createComponent(MotionHostComponent);
    reducedFixture.detectChanges();

    const slide = reducedFixture.nativeElement.querySelector('#slide') as HTMLElement;
    const headline = reducedFixture.nativeElement.querySelector('#headline') as HTMLElement;
    expect(slide.classList.contains('is-visible')).toBeTrue();
    expect(headline.classList.contains('is-visible')).toBeTrue();
    expect(createdObservers.length).toBe(0);
    reducedFixture.destroy();
  });
});
