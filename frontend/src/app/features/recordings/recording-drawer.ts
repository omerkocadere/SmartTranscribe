import { Component, computed, ElementRef, inject, input, linkedSignal, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranscriptSummary } from '@core/api/models';
import { ReducedMotion } from '@core/ui/reduced-motion';
import { ButtonDirective } from 'primeng/button';
import { Drawer } from 'primeng/drawer';
import { Skeleton } from 'primeng/skeleton';
import { TranscriptSkeleton } from '../transcript/transcript-skeleton';
import { TranscriptView } from '../transcript/transcript-view';
import { hasOpenOverlay } from './open-overlay';

/**
 * What Escape belongs to while it is typed into: a text field gives its edit up, the drawer stays. The hidden input of a dropdown
 * (a role="combobox" that nothing can be typed in) is not one: with its panel closed, Escape is the drawer's again.
 */
const TEXT_FIELDS = 'textarea, [contenteditable="true"], input:not([readonly], [role="combobox"], [type="checkbox"], [type="radio"], [type="range"], [type="button"])';

/**
 * A recording opened from the list without leaving it: a big drawer from the right that holds the whole recording view
 * (header, audio, conversation with its editing, organize card, speakers). The list stays where it was; the color, tags and
 * note saved here reach it through the app-wide `OrganizationEvents`, which shows them on the row in place, also when the last
 * save only goes out as the drawer closes.
 *
 * The view is created when the drawer opens and destroyed when it closes: closing saves what is still waiting and stops the audio.
 * The drawer can open before the list has its recording (a reload of the address): it waits with a skeleton, and the view takes
 * its place once the list has it. The recording's name is said once, in the header: the view's own title is off here.
 *
 * Used the way PrimeNG shows it: the `p-drawer` stays on the page and `visible` opens and closes it. It must not be taken off the
 * page when it is closed: PrimeNG puts the dimmed mask in the body and removes it, and lifts the scroll lock, when the mask's leave
 * animation ends, which a destroyed drawer never reports (the page then stayed covered and could not be clicked or scrolled).
 * The content is PrimeNG's `content` template, which it creates while the drawer is shown and drops once it has left; the id and
 * the recording are remembered until then, so the drawer does not change under its own closing animation.
 */
@Component({
  selector: 'app-recording-drawer',
  imports: [Drawer, ButtonDirective, RouterLink, Skeleton, TranscriptSkeleton, TranscriptView],
  host: {
    // The drawer's own Escape handling is off: it would close the drawer under an edit or an open dropdown that Escape belongs to.
    '(document:keydown.escape)': 'onEscape($event)',
  },
  template: `
    <p-drawer
      [visible]="visible()"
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
          <span #title tabindex="-1" class="min-w-0 flex-1 truncate text-lg font-semibold text-surface-0 outline-none">
            @if (shownItem(); as item) {
              {{ item.name }}
            } @else {
              <span class="sr-only">Kayıt yükleniyor…</span>
              <p-skeleton width="min(100%, 14rem)" height="1.25rem" [animation]="animation()" />
            }
          </span>
          <!-- An anchor made a button: the way to the recording's own page is a link, and a link opens in a new tab on demand. -->
          <a pButton severity="secondary" size="small" [outlined]="true" [routerLink]="['/t', shownId()]">
            <i class="pi pi-external-link" aria-hidden="true"></i> Tam sayfada aç
          </a>
        </div>
      </ng-template>

      <ng-template #content>
        <!-- The drawer's header and padding take more of the window height than a page's: the view's sticky column needs to know. -->
        <!-- An article: the view's <header> is then the recording's own, not a second page banner (the drawer has no <main> around it). -->
        <article class="[--view-chrome:11.5rem] [--view-sticky-top:0px]" [attr.aria-label]="label()" [attr.aria-busy]="shownItem() ? null : 'true'">
          @if (shownItem(); as item) {
            <app-transcript-view [id]="item.id" [showTitle]="false" />
          } @else {
            <app-transcript-skeleton [showTitle]="false" />
          }
        </article>
      </ng-template>
    </p-drawer>
  `,
})
export class RecordingDrawer {
  /** The recording's id, from the address; null while no recording is open (the drawer is closed). */
  readonly id = input<string | null>(null);
  /** The recording as the list has it; null while the list is still on its way. */
  readonly item = input<TranscriptSummary | null>(null);
  /** The drawer was closed (with its button, Esc or a click outside): the address drops the recording. */
  readonly closed = output<void>();

  protected readonly visible = computed(() => this.id() !== null);
  /** The id and the recording that were open last: kept while the drawer slides out, when the address no longer has them. */
  protected readonly shownId = linkedSignal<string | null, string | null>({
    source: this.id,
    computation: (id, previous) => id ?? previous?.value ?? null,
  });
  protected readonly shownItem = linkedSignal<TranscriptSummary | null, TranscriptSummary | null>({
    source: this.item,
    computation: (item, previous) => item ?? (this.id() === null ? (previous?.value ?? null) : null),
  });

  /** Wide enough for the conversation and the 22 rem side column side by side; the whole width on a phone. */
  protected readonly drawerStyle = { width: 'min(94vw, 90rem)' };
  /** A modal dialog named after the recording (PrimeNG's own is an unnamed "complementary" region). */
  protected readonly label = computed(() => {
    const item = this.shownItem();
    return item ? `Kayıt: ${item.name}` : 'Kayıt yükleniyor';
  });
  protected readonly drawerPt = computed(() => ({
    root: { role: 'dialog', 'aria-modal': 'true', 'aria-label': this.label() },
  }));
  protected readonly animation = inject(ReducedMotion).skeletonAnimation;
  private readonly title = viewChild<ElementRef<HTMLElement>>('title');

  /** Opening moves focus into the drawer; closing gives it back to the row (the list does that). */
  protected focusTitle(): void {
    this.title()?.nativeElement.focus();
  }

  /** Escape closes the drawer, unless it is for something in it: a text being edited, an open dropdown, popover or dialog. */
  protected onEscape(event: Event): void {
    if (!this.visible() || event.defaultPrevented) return;
    if (event.target instanceof Element && event.target.closest(TEXT_FIELDS)) return;
    if (hasOpenOverlay(document, true)) return;
    this.closed.emit();
  }
}
