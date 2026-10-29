import { Component, computed, inject, input, output, viewChild } from '@angular/core';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { TONES } from '@core/organizer/tones';
import { Popover } from 'primeng/popover';

/**
 * The colors of the catalog, in its order, plus "Rengi kaldır". It only reports the choice; whoever opens it
 * (the row stripe, the bulk bar, the recording page) passes its own button to `toggle` and does the saving.
 */
@Component({
  selector: 'app-color-menu',
  imports: [Popover],
  template: `
    <p-popover ariaLabel="Renk seç" (onHide)="closed()">
      <div role="menu" aria-label="Renk" class="flex w-52 max-w-full flex-col" (keydown)="move($event)">
        @for (c of colors(); track c.id) {
          <!-- The popover moves focus to its [autofocus] element: the current color, else the first one. -->
          <button
            type="button"
            role="menuitemradio"
            class="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-surface-0 hover:bg-surface-800 focus-visible:bg-surface-800"
            [attr.aria-checked]="c.id === current()"
            [attr.autofocus]="c.id === focused() ? '' : null"
            (click)="choose(c.id)"
          >
            <span class="size-3 shrink-0 rounded-full" [style.background]="c.hex" aria-hidden="true"></span>
            <span class="min-w-0 flex-1 truncate">{{ c.name }}</span>
            @if (c.id === current()) {
              <i class="pi pi-check text-xs" aria-hidden="true"></i>
            }
          </button>
        }
        <button
          type="button"
          role="menuitem"
          class="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-surface-300 hover:bg-surface-800 focus-visible:bg-surface-800"
          [class.mt-1]="colors().length"
          [attr.autofocus]="focused() === null ? '' : null"
          (click)="choose(null)"
        >
          <i class="pi pi-times size-3 shrink-0 text-xs" aria-hidden="true"></i>
          Rengi kaldır
        </button>
      </div>
    </p-popover>
  `,
})
export class ColorMenu {
  private readonly catalog = inject(OrganizerCatalogStore);
  private readonly popover = viewChild.required(Popover);

  /** The color the recording has now, marked in the menu. A color that is no longer in the catalog counts as none. */
  readonly current = input<string | null>(null);
  readonly pick = output<string | null>();

  protected readonly colors = computed(() => this.catalog.catalog().colors.map((c) => ({ id: c.id, name: c.name, hex: TONES[c.tone].hex })));

  /** Where focus lands on open. */
  protected readonly focused = computed(() => {
    const colors = this.colors();
    return colors.find((c) => c.id === this.current())?.id ?? colors[0]?.id ?? null;
  });

  /** The popover forgets its trigger before it reports closing, so the menu remembers it to hand focus back. */
  private trigger: HTMLElement | null = null;

  toggle(event: Event): void {
    this.trigger = event.currentTarget as HTMLElement;
    this.popover().toggle(event);
  }

  protected choose(colorId: string | null): void {
    this.popover().hide();
    this.pick.emit(colorId);
  }

  /** Escape (or any close) leaves focus inside a popover that is about to vanish; put it back on the trigger. A click elsewhere keeps its own focus. */
  protected closed(): void {
    const active = document.activeElement;
    if (!active || active === document.body || this.popover().container?.contains(active)) this.trigger?.focus();
  }

  /** Arrow keys, Home and End walk the entries; Tab and Escape behave as everywhere else. */
  protected move(event: KeyboardEvent): void {
    const keys: Record<string, (index: number, last: number) => number> = {
      ArrowDown: (i, last) => (i >= last ? 0 : i + 1),
      ArrowUp: (i, last) => (i <= 0 ? last : i - 1),
      Home: () => 0,
      End: (_, last) => last,
    };
    const step = keys[event.key];
    if (!step) return;
    const entries = Array.from((event.currentTarget as HTMLElement).querySelectorAll('button'));
    entries[step(entries.indexOf(document.activeElement as HTMLButtonElement), entries.length - 1)]?.focus();
    event.preventDefault();
  }
}
