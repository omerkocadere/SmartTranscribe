import { afterEach, beforeEach, MockInstance, vi } from 'vitest';

/**
 * Works around two jsdom gaps for specs that open PrimeNG overlays (popover, select panel, dialog, toast).
 *
 * 1. `getComputedStyle` throws "Cannot destructure property 'value' of 'Specificity.max(...)'" on elements that carry PrimeNG's overlay
 *    classes (seen with jsdom 28.1.0 and its selector engine @asamuzakjp/dom-selector 6.8.1, once `p-listbox` styles are in the page;
 *    jsdom's style-rules.js gets an empty specificity list for a matched rule). PrimeNG's motion code asks for the transition and
 *    animation durations of every overlay it opens or closes; when that throws, the animation never finishes (`whenStable` hangs) or the
 *    rejection is reported as an unhandled error. A failing lookup now answers "no animation", which is what jsdom would have said.
 *    No upstream issue has been filed; drop this when a newer jsdom no longer throws.
 * 2. jsdom has no `matchMedia`, which PrimeNG asks for ("prefers reduced motion") when an overlay such as the select panel opens.
 *    The stub lives only for the test and is removed afterwards.
 */
export function supportOverlaysInJsdom(): void {
  let spy: MockInstance<typeof window.getComputedStyle> | undefined;
  let addedMatchMedia = false;

  beforeEach(() => {
    if (!window.matchMedia) {
      addedMatchMedia = true;
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
      });
    }
    const real = window.getComputedStyle.bind(window);
    const none = { transitionDuration: '0s', transitionDelay: '0s', animationDuration: '0s', animationDelay: '0s', getPropertyValue: () => '' };
    spy = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
      try {
        return real(element, pseudo);
      } catch {
        return none as unknown as CSSStyleDeclaration;
      }
    });
  });

  afterEach(() => {
    spy?.mockRestore();
    spy = undefined;
    if (addedMatchMedia) {
      delete (window as { matchMedia?: unknown }).matchMedia;
      addedMatchMedia = false;
    }
  });
}
