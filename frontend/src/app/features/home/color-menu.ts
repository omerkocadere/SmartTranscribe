import { Component, computed, inject, input, linkedSignal, output, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { TONES } from '@core/organizer/tones';
import { Listbox } from 'primeng/listbox';
import { Popover } from 'primeng/popover';

/** The "Rengi kaldır" entry's value; no color id is ever empty. */
const REMOVE = '';

/**
 * The colors of the catalog, in its order, plus "Rengi kaldır". It only reports the choice; whoever opens it
 * (the row stripe, the bulk bar, the recording page) passes its own button to `toggle` and does the saving.
 */
@Component({
  selector: 'app-color-menu',
  imports: [Popover, Listbox, FormsModule],
  template: `
    <p-popover ariaLabel="Renk seç" (onShow)="shown()" (onHide)="closed()">
      <p-listbox
        class="block w-52 max-w-full"
        ariaLabel="Renk"
        optionLabel="name"
        optionValue="id"
        [options]="options()"
        [checkmark]="true"
        [highlightOnSelect]="false"
        [autoOptionFocus]="!hasCurrent()"
        [ngModel]="selected()"
        (ngModelChange)="selected.set($event)"
        (onClick)="choose($event.option.id)"
      >
        <ng-template #item let-option>
          @if (option.id === remove) {
            <span class="flex items-center gap-2 text-surface-300">
              <i class="pi pi-times size-3 shrink-0 text-sm" aria-hidden="true"></i>
              {{ option.name }}
            </span>
          } @else {
            <span class="flex items-center gap-2">
              <span class="size-3 shrink-0 rounded-full" [style.background]="option.hex" aria-hidden="true"></span>
              <span class="min-w-0 flex-1 truncate">{{ option.name }}</span>
            </span>
          }
        </ng-template>
      </p-listbox>
    </p-popover>
  `,
})
export class ColorMenu {
  private readonly catalog = inject(OrganizerCatalogStore);
  private readonly popover = viewChild.required(Popover);
  private readonly listbox = viewChild.required(Listbox);

  /** The color the recording has now, marked in the menu. A color that is no longer in the catalog counts as none. */
  readonly current = input<string | null>(null);
  readonly pick = output<string | null>();

  protected readonly remove = REMOVE;

  private readonly colors = computed(() => this.catalog.catalog().colors.map((c) => ({ id: c.id, name: c.name, hex: TONES[c.tone].hex })));
  protected readonly options = computed(() => [...this.colors(), { id: REMOVE, name: 'Rengi kaldır', hex: '' }]);
  protected readonly hasCurrent = computed(() => this.colors().some((c) => c.id === this.current()));

  /** What the list marks. The list changes it itself on a click, so it is put back to the current color every time the menu opens. */
  protected readonly selected = linkedSignal<string | null>(() => (this.hasCurrent() ? this.current() : null));

  /** The popover forgets its trigger before it reports closing, so the menu remembers it to hand focus back. */
  private trigger: HTMLElement | null = null;

  toggle(event: Event): void {
    this.trigger = event.currentTarget as HTMLElement;
    this.popover().toggle(event);
  }

  /** Focus goes into the list (on the current color, else the first), so the arrow keys work at once. */
  protected shown(): void {
    this.selected.set(this.hasCurrent() ? this.current() : null);
    this.listbox().listViewChild()?.nativeElement.focus();
  }

  protected choose(colorId: string): void {
    this.popover().hide();
    this.pick.emit(colorId === REMOVE ? null : colorId);
  }

  /** Escape (or any close) leaves focus inside a popover that is about to vanish; put it back on the trigger. A click elsewhere keeps its own focus. */
  protected closed(): void {
    const active = document.activeElement;
    if (!active || active === document.body || this.popover().container?.contains(active)) this.trigger?.focus();
  }
}
