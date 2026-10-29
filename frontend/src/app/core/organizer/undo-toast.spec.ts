import { TestBed } from '@angular/core/testing';
import { UndoService } from './undo';
import { UndoToast } from './undo-toast';

describe('UndoToast', () => {
  function render() {
    const fixture = TestBed.createComponent(UndoToast);
    return { fixture, el: fixture.nativeElement as HTMLElement, undo: TestBed.inject(UndoService) };
  }

  it('is a polite live region that is already there, empty, before anything is offered', async () => {
    const { fixture, el } = render();
    await fixture.whenStable();
    expect(el.querySelector('[aria-live="polite"]')).not.toBeNull();
    expect(el.querySelector('button')).toBeNull();
  });

  it('announces the message inside the live region, with a Geri al button', async () => {
    const { fixture, el, undo } = render();
    undo.offer('3 kayıtta renk ‘Yapıldı’ oldu', async () => undefined);
    await fixture.whenStable();

    expect(el.querySelector('[aria-live="polite"]')!.textContent).toContain('3 kayıtta renk ‘Yapıldı’ oldu');
    expect(el.querySelector('button')!.textContent!.trim()).toBe('Geri al');
    undo.dismiss();
  });

  it('runs the undo on click and goes away', async () => {
    const { fixture, el, undo } = render();
    const run = vi.fn(async () => undefined);
    undo.offer('x', run);
    await fixture.whenStable();

    el.querySelector('button')!.click();
    await fixture.whenStable();

    expect(run).toHaveBeenCalledTimes(1);
    expect(el.querySelector('button')).toBeNull();
  });
});
