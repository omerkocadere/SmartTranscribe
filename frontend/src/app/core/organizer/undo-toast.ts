import { Component, inject } from '@angular/core';
import { UndoService } from './undo';

/** "… oldu · Geri al" at the bottom of the screen. The live region stays in the page even when empty, so a new message is announced. */
@Component({
  selector: 'app-undo-toast',
  host: { class: 'pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4' },
  template: `
    <div aria-live="polite">
      @if (undo.current(); as offer) {
        <div class="pointer-events-auto flex items-center gap-4 rounded-xl border border-surface-700 bg-surface-900 py-2 pr-2 pl-4 text-sm text-surface-0 shadow-lg">
          <span>{{ offer.message }}</span>
          <button type="button" class="rounded-lg px-3 py-1.5 font-medium text-primary hover:bg-surface-800" (click)="undo.undo()">Geri al</button>
        </div>
      }
    </div>
  `,
})
export class UndoToast {
  protected readonly undo = inject(UndoService);
}
