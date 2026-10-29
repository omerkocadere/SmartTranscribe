import { afterEach, beforeEach, vi } from 'vitest';

/**
 * jsdom's `getComputedStyle` sometimes throws ("Cannot destructure property 'value' of 'Specificity.max(...)'") on elements that
 * carry PrimeNG's overlay classes. PrimeNG's motion code asks for the transition/animation durations of every overlay it opens or
 * closes; when that throws, the animation never finishes (`whenStable` hangs) or the rejection is reported as an unhandled error.
 * Call this in a spec that opens overlays: a failing lookup then answers "no animation", which is what jsdom would have said.
 * jsdom also has no `matchMedia`, which PrimeNG asks for ("prefers reduced motion") when an overlay such as the select panel opens.
 */
export function supportOverlaysInJsdom(): void {
  beforeEach(() => {
    if (!window.matchMedia) {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
      });
    }
    const real = window.getComputedStyle.bind(window);
    const none = { transitionDuration: '0s', transitionDelay: '0s', animationDuration: '0s', animationDelay: '0s', getPropertyValue: () => '' };
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      try {
        return real(element, pseudo);
      } catch {
        return none as unknown as CSSStyleDeclaration;
      }
    });
  });
  afterEach(() => vi.restoreAllMocks());
}
