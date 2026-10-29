import { computed, DestroyRef, inject, Service, signal } from '@angular/core';

/**
 * Whether the person's system asks for less motion (`prefers-reduced-motion: reduce`); it follows a change made while the app is open.
 * The skeletons' shimmer is the only motion of ours it governs: `skeletonAnimation` is what their `animation` input takes.
 */
@Service()
export class ReducedMotion {
  private readonly state = signal(false);
  readonly reduced = this.state.asReadonly();
  /** "none" when motion is reduced, else PrimeNG's own shimmer. */
  readonly skeletonAnimation = computed(() => (this.state() ? 'none' : 'wave'));

  constructor() {
    // No `matchMedia` in a test DOM: motion is not reduced there.
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    this.state.set(query.matches);
    const onChange = (event: MediaQueryListEvent) => this.state.set(event.matches);
    query.addEventListener('change', onChange);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', onChange));
  }
}
