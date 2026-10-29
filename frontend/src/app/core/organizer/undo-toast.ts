import { afterRenderEffect, Component, inject } from '@angular/core';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { Toast } from 'primeng/toast';
import { UndoService } from './undo';

const KEY = 'undo';

/**
 * "… oldu · Geri al" at the bottom of the screen: a PrimeNG toast with its own key and a custom message. The message stays until
 * `UndoService` lapses it (8 s, held while it is hovered or focused), so the toast itself never expires.
 * The polite live region stays in the page even when empty, so a new message is announced.
 */
@Component({
  selector: 'app-undo-toast',
  imports: [Toast, Button],
  // Its own MessageService: nothing else can show up in, or clear, this toast.
  providers: [MessageService],
  template: `
    <div class="sr-only" aria-live="polite">{{ undo.current()?.message }}</div>
    <!-- Sits above the bulk bar when there is one (it publishes its height); the sum is not a utility, so it is a style. -->
    <p-toast
      [key]="key"
      position="bottom-center"
      [style]="{ bottom: 'calc(1.5rem + var(--bulk-bar-h, 0px))' }"
      [pt]="{ message: { role: 'group', 'aria-live': 'off', 'aria-label': 'Geri alma' } }"
      (mouseenter)="setHovered(true)"
      (mouseleave)="setHovered(false)"
      (focusin)="focusIn($event)"
      (focusout)="focusOut($event)"
    >
      <ng-template #message let-message>
        <div class="flex flex-1 items-center justify-between gap-4">
          <span>{{ message.summary }}</span>
          <!-- Never wraps: a two-line "Geri al" next to a long message reads as two buttons. -->
          <p-button class="shrink-0 whitespace-nowrap" label="Geri al" size="small" [text]="true" (onClick)="run()" />
        </div>
      </ng-template>
    </p-toast>
  `,
})
export class UndoToast {
  protected readonly undo = inject(UndoService);
  private readonly messages = inject(MessageService);
  protected readonly key = KEY;

  private hovered = false;
  private focused = false;
  /** What had focus before the toast took it, so Geri al can hand it back instead of dropping focus on the page. */
  private previous: Element | null = null;

  constructor() {
    // After the render: the toast listens to the service only once it exists, and a message sent before would be lost.
    afterRenderEffect(() => {
      const offer = this.undo.current();
      this.messages.clear(KEY);
      if (offer) this.messages.add({ key: KEY, severity: 'secondary', summary: offer.message, sticky: true, closable: false });
      else {
        // Clicking Geri al removes the element under the pointer, so its mouseleave and focusout never come: start the next offer clean.
        this.hovered = false;
        this.focused = false;
        this.previous = null;
      }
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
