import { Component, computed, ElementRef, input, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OrganizationUpdate, TranscriptSummary } from '@core/api/models';
import { OrganizationEvents } from '@core/organizer/organization-events';
import { ButtonDirective } from 'primeng/button';
import { Drawer } from 'primeng/drawer';
import { TranscriptView } from '../transcript/transcript-view';
import { hasOpenOverlay } from './open-overlay';

/** What Escape belongs to while it is typed into: a text field gives its edit up, the drawer stays. */
const TEXT_FIELDS = 'textarea, [contenteditable="true"], input:not([readonly], [type="checkbox"], [type="radio"], [type="range"], [type="button"])';

/**
 * A recording opened from the list without leaving it: a big drawer from the right that holds the whole recording view
 * (header, audio, conversation with its editing, organize card, speakers). The list stays where it was; the color, tags and
 * note saved here are handed to the list to show on the row in place.
 *
 * The view is created when the drawer opens and destroyed when it closes: closing saves what is still waiting and stops the audio.
 */
@Component({
  selector: 'app-recording-drawer',
  imports: [Drawer, ButtonDirective, RouterLink, TranscriptView],
  providers: [
    // The list patches its own row from `saved`; the app-wide signal would make it fetch the whole list again.
    { provide: OrganizationEvents, useFactory: () => new OrganizationEvents() },
  ],
  host: {
    // The drawer's own Escape handling is off: it would close the drawer under an edit or an open dropdown that Escape belongs to.
    '(document:keydown.escape)': 'onEscape($event)',
  },
  template: `
    <p-drawer
      [visible]="true"
      position="right"
      [modal]="true"
      [dismissible]="true"
      [closeOnEscape]="false"
      [blockScroll]="true"
      [style]="drawerStyle"
      [pt]="drawerPt()"
      ariaCloseLabel="Kapat"
      (onShow)="focusTitle()"
      (visibleChange)="$event || closed.emit()"
    >
      <ng-template #header>
        <div class="flex min-w-0 flex-1 items-center gap-4">
          <!-- Focus starts here, not on a button: a Space meant for the player must not close the drawer. -->
          <span #title tabindex="-1" class="min-w-0 flex-1 truncate text-lg font-semibold text-surface-0 outline-none">{{ item().name }}</span>
          <!-- An anchor made a button: the way to the recording's own page is a link, and a link opens in a new tab on demand. -->
          <a pButton severity="secondary" size="small" [outlined]="true" [routerLink]="['/t', item().id]">
            <i class="pi pi-external-link" aria-hidden="true"></i> Tam sayfada aç
          </a>
        </div>
      </ng-template>

      <!-- The drawer's header and padding take more of the window height than a page's: the view's sticky column needs to know. -->
      <!-- An article: the view's <header> is then the recording's own, not a second page banner (the drawer has no <main> around it). -->
      <article class="[--view-chrome:11.5rem]" [attr.aria-label]="'Kayıt: ' + item().name">
        <app-transcript-view [id]="item().id" (organizationSaved)="saved.emit($event)" />
      </article>
    </p-drawer>
  `,
})
export class RecordingDrawer {
  readonly item = input.required<TranscriptSummary>();
  /** The drawer is gone (closed with its button, Esc or a click outside). */
  readonly closed = output<void>();
  /** Color, tags and note as saved: the list shows them on the row without fetching anything. */
  readonly saved = output<{ id: string } & OrganizationUpdate>();

  /** Wide enough for the conversation and the 22 rem side column side by side; the whole width on a phone. */
  protected readonly drawerStyle = { width: 'min(94vw, 90rem)' };
  /** A modal dialog named after the recording (PrimeNG's own is an unnamed "complementary" region). */
  protected readonly drawerPt = computed(() => ({
    root: { role: 'dialog', 'aria-modal': 'true', 'aria-label': `Kayıt: ${this.item().name}` },
  }));
  private readonly title = viewChild<ElementRef<HTMLElement>>('title');

  /** Opening moves focus into the drawer; closing gives it back to the row (the list does that). */
  protected focusTitle(): void {
    this.title()?.nativeElement.focus();
  }

  /** Escape closes the drawer, unless it is for something in it: a text being edited, an open dropdown, popover or dialog. */
  protected onEscape(event: Event): void {
    if (event.defaultPrevented) return;
    if (event.target instanceof Element && event.target.closest(TEXT_FIELDS)) return;
    if (hasOpenOverlay(document, true)) return;
    this.closed.emit();
  }
}
