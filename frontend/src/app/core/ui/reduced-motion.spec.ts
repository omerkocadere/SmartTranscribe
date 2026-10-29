import { TestBed } from '@angular/core/testing';
import { ReducedMotion } from './reduced-motion';

/** A `matchMedia` whose answer for reduced motion the test can change. */
function stubMotion(reduce: boolean) {
  const listeners = new Set<(event: { matches: boolean }) => void>();
  vi.stubGlobal('matchMedia', (media: string) => ({
    media,
    matches: reduce,
    addEventListener: (_: string, listener: (event: { matches: boolean }) => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: (event: { matches: boolean }) => void) => listeners.delete(listener),
  }));
  return { change: (matches: boolean) => listeners.forEach((listener) => listener({ matches })), listeners };
}

describe('ReducedMotion', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shimmers the skeletons when the system does not ask for less motion', () => {
    stubMotion(false);
    const motion = TestBed.inject(ReducedMotion);
    expect(motion.reduced()).toBe(false);
    expect(motion.skeletonAnimation()).toBe('wave');
  });

  it('stops the shimmer when the system asks for less motion', () => {
    stubMotion(true);
    const motion = TestBed.inject(ReducedMotion);
    expect(motion.reduced()).toBe(true);
    expect(motion.skeletonAnimation()).toBe('none');
  });

  it('follows a change of the setting while the app is open, and stops listening when it is gone', () => {
    const system = stubMotion(false);
    const motion = TestBed.inject(ReducedMotion);

    system.change(true);
    expect(motion.skeletonAnimation()).toBe('none');
    system.change(false);
    expect(motion.skeletonAnimation()).toBe('wave');

    TestBed.resetTestingModule();
    expect(system.listeners.size).toBe(0);
  });

  it('counts as no reduction where there is no matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(TestBed.inject(ReducedMotion).skeletonAnimation()).toBe('wave');
  });
});
