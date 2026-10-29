import { Component, effect, inject } from '@angular/core';
import { UndoService } from './undo';

/** "… oldu · Geri al" at the bottom of the screen. The live region stays in the page even when empty, so a new message is announced. */
@Component({
  selector: 'app-undo-toast',
  // Sits above the bulk bar when there is one (it publishes its height); `bottom` has to be a style because the sum is not a utility.
  host: { class: 'pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4', style: 'bottom: calc(1.5rem + var(--bulk-bar-h, 0px))' },
  template: `
    <div aria-live="polite">
      @if (undo.current(); as offer) {
        <div
          class="pointer-events-auto flex items-center gap-4 rounded-xl border border-surface-700 bg-surface-900 py-2 pr-2 pl-4 text-sm text-surface-0 shadow-lg"
          (mouseenter)="setHovered(true)"
          (mouseleave)="setHovered(false)"
          (focusin)="focusIn($event)"
          (focusout)="focusOut($event)"
        >
          <span>{{ offer.message }}</span>
          <button type="button" class="rounded-lg px-3 py-1.5 font-medium text-primary hover:bg-surface-800" (click)="run()">Geri al</button>
        </div>
      }
    </div>
  `,
})
export class UndoToast {
  protected readonly undo = inject(UndoService);

  private hovered = false;
  private focused = false;
  /** What had focus before the toast took it, so Geri al can hand it back instead of dropping focus on the page. */
  private previous: Element | null = null;

  constructor() {
    // Clicking Geri al removes the element under the pointer, so its mouseleave and focusout never come: start the next offer clean.
    effect(() => {
      if (this.undo.current() !== null) return;
      this.hovered = false;
      this.focused = false;
      this.previous = null;
    });
  }

  protected setHovered(hovered: boolean): void {
    this.hovered = hovered;
    this.hold();
  }

  protected focusIn(event: FocusEvent): void {
    this.previous = event.relatedTarget instanceof Element && !(event.currentTarget as Element).contains(event.relatedTarget) ? event.relatedTarget : this.previous;
    this.focused = true;
    this.hold();
  }

  protected focusOut(event: FocusEvent): void {
    // Moving between the toast's own controls is not leaving it.
    if (event.relatedTarget instanceof Node && (event.currentTarget as Element).contains(event.relatedTarget)) return;
    this.focused = false;
    this.hold();
  }

  protected run(): void {
    const restore = this.previous;
    this.previous = null;
    void this.undo.undo();
    if (restore?.isConnected && restore instanceof HTMLElement) restore.focus();
  }

  private hold(): void {
    if (this.hovered || this.focused) this.undo.pause();
    else this.undo.resume();
  }
}
