import { TestBed } from '@angular/core/testing';
import { UndoService } from './undo';
import { supportOverlaysInJsdom } from '../../testing/jsdom-style';
import { UndoToast } from './undo-toast';

describe('UndoToast', () => {
  supportOverlaysInJsdom();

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
    expect(el.querySelector('p-toast')!.textContent).toContain('3 kayıtta renk ‘Yapıldı’ oldu');
    expect(el.querySelector('button')!.textContent!.trim()).toBe('Geri al');
    // A long message must not squeeze it onto two lines.
    expect(el.querySelector('p-button')!.classList).toContain('whitespace-nowrap');
    // The polite region is the one announcement; PrimeNG's own assertive alert would say it twice.
    expect(el.querySelector('[role="alert"], [aria-live="assertive"]')).toBeNull();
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

  describe('timing', () => {
    afterEach(() => vi.useRealTimers());

    it('does not lapse while focus is inside, and lapses after the time that was left once focus leaves', async () => {
      vi.useFakeTimers();
      const { fixture, el, undo } = render();
      undo.offer('x', async () => undefined);
      fixture.detectChanges(); // whenStable would wait on the fake clock
      const button = el.querySelector('button')!;

      vi.advanceTimersByTime(3000);
      button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      vi.advanceTimersByTime(8000);
      expect(undo.current()).not.toBeNull();

      button.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      vi.advanceTimersByTime(4999);
      expect(undo.current()).not.toBeNull();
      vi.advanceTimersByTime(1);
      expect(undo.current()).toBeNull();
    });

    it('does not lapse while the pointer is over it', async () => {
      vi.useFakeTimers();
      const { fixture, el, undo } = render();
      undo.offer('x', async () => undefined);
      fixture.detectChanges(); // whenStable would wait on the fake clock
      const card = el.querySelector('p-toast')!;

      card.dispatchEvent(new MouseEvent('mouseenter'));
      vi.advanceTimersByTime(20_000);
      expect(undo.current()).not.toBeNull();

      card.dispatchEvent(new MouseEvent('mouseleave'));
      vi.advanceTimersByTime(8000);
      expect(undo.current()).toBeNull();
    });

    it('keeps waiting when the pointer leaves but focus is still inside', async () => {
      vi.useFakeTimers();
      const { fixture, el, undo } = render();
      undo.offer('x', async () => undefined);
      fixture.detectChanges(); // whenStable would wait on the fake clock
      const button = el.querySelector('button')!;
      const card = el.querySelector('p-toast')!;

      button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      card.dispatchEvent(new MouseEvent('mouseenter'));
      card.dispatchEvent(new MouseEvent('mouseleave'));
      vi.advanceTimersByTime(20_000);
      expect(undo.current()).not.toBeNull();
      undo.dismiss();
    });
  });

  describe('after the offer is gone', () => {
    afterEach(() => vi.useRealTimers());

    it('forgets that the pointer was over it: clicking Geri al removes the element, so mouseleave never comes', async () => {
      vi.useFakeTimers();
      const { fixture, el, undo } = render();
      undo.offer('x', async () => undefined);
      fixture.detectChanges(); // whenStable would wait on the fake clock
      el.querySelector('p-toast')!.dispatchEvent(new MouseEvent('mouseenter'));
      el.querySelector('button')!.click();
      fixture.detectChanges();
      expect(undo.current()).toBeNull();

      // The next offer is on its own: nobody is over it, so it lapses once focus has come and gone.
      undo.offer('y', async () => undefined);
      fixture.detectChanges();
      const button = el.querySelector('button')!;
      button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      button.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      vi.advanceTimersByTime(8000);
      expect(undo.current()).toBeNull();
    });

    it('forgets what had focus before the toast once the offer is gone, so a later Geri al does not steal focus back to it', async () => {
      vi.useFakeTimers();
      const { fixture, el, undo } = render();
      const stale = document.createElement('button');
      const current = document.createElement('button');
      document.body.append(stale, current, el);
      undo.offer('x', async () => undefined);
      fixture.detectChanges();
      el.querySelector('button')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: stale }));
      vi.advanceTimersByTime(60_000); // paused by the focus: still there
      undo.dismiss(); // e.g. the list was left
      fixture.detectChanges();

      undo.offer('y', async () => undefined);
      fixture.detectChanges();
      current.focus();
      el.querySelector('button')!.click(); // activated without focus ever entering the toast
      fixture.detectChanges();

      expect(document.activeElement).toBe(current);
      stale.remove();
      current.remove();
      el.remove();
    });
  });

  describe('focus', () => {
    it('goes back to what had it before the toast, when Geri al is used', async () => {
      const { fixture, el, undo } = render();
      const before = document.createElement('button');
      document.body.append(before, el);
      before.focus();
      undo.offer('x', async () => undefined);
      await fixture.whenStable();

      const button = el.querySelector('button')!;
      button.focus();
      expect(document.activeElement).toBe(button);
      button.click();
      await fixture.whenStable();

      expect(document.activeElement).toBe(before);
      before.remove();
      el.remove();
    });

    it('is left alone when what had focus before is gone', async () => {
      const { fixture, el, undo } = render();
      const before = document.createElement('button');
      document.body.append(before, el);
      before.focus();
      undo.offer('x', async () => undefined);
      await fixture.whenStable();

      el.querySelector('button')!.focus();
      before.remove();
      el.querySelector('button')!.click();
      await fixture.whenStable();

      expect(document.activeElement).not.toBe(before);
      el.remove();
    });
  });
});
