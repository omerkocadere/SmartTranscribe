import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, input, output } from '@angular/core';
import { TranscriptSummary } from '@core/api/models';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { Button } from 'primeng/button';
import { ColorMenu } from './color-menu';
import { TagMenu } from './tag-menu';

/** The bar's action whose request is on its way. */
export type BulkBusy = 'color' | 'tag' | 'delete';

/** CSS variable with the bar's height, so whatever else sits at the bottom of the screen (the undo toast) can stay above it. */
const HEIGHT_VAR = '--bulk-bar-h';

/**
 * "N kayıt seçili · Renk ▾ · Etiket ▾ · Sil · Seçimi bırak", stuck to the bottom of the screen so it stays reachable in a long list.
 * It only reports what was chosen; the list does the saving. The list shows it only while something is selected.
 */
@Component({
  selector: 'app-bulk-bar',
  imports: [ColorMenu, TagMenu, Button],
  host: {
    class: 'fixed inset-x-0 bottom-0 z-40 border-t border-surface-700 bg-surface-900',
    role: 'region',
    'aria-label': 'Toplu işlemler',
  },
  template: `
    <div class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3">
      <span data-count class="mr-auto font-medium text-surface-0">
        {{ items().length }} kayıt seçili
        @if (hiddenCount() > 0) {
          <span class="font-normal text-surface-300">({{ hiddenCount() }} tanesi gizli)</span>
        }
      </span>

      <p-button
        data-action="color"
        label="Renk"
        icon="pi pi-angle-down"
        iconPos="right"
        severity="secondary"
        [outlined]="true"
        [pt]="dialogPt"
        [loading]="busy() === 'color'"
        [disabled]="waitsFor('color')"
        (onClick)="colorMenu.toggle($event)"
      />
      <app-color-menu #colorMenu [current]="commonColor()" (pick)="colorChange.emit($event)" />

      <p-button
        data-action="tag"
        label="Etiket"
        icon="pi pi-angle-down"
        iconPos="right"
        severity="secondary"
        [outlined]="true"
        [pt]="dialogPt"
        [loading]="busy() === 'tag'"
        [disabled]="waitsFor('tag')"
        (onClick)="tagMenu.toggle($event)"
      />
      <app-tag-menu #tagMenu [items]="items()" (add)="tagAdd.emit($event)" (remove)="tagRemove.emit($event)" (create)="tagCreate.emit($event)" />

      <p-button data-action="delete" label="Sil" severity="danger" [outlined]="true" [loading]="busy() === 'delete'" [disabled]="waitsFor('delete')" (onClick)="remove.emit()" />
      <p-button label="Seçimi bırak" severity="secondary" [text]="true" (onClick)="clear.emit()" />
    </div>
  `,
})
export class BulkBar {
  private readonly catalog = inject(OrganizerCatalogStore);

  /** Every selected recording, hidden ones included: the actions apply to all of them. */
  readonly items = input.required<TranscriptSummary[]>();
  /** How many of them the filter hides. */
  readonly hiddenCount = input(0);
  /** The action whose request is on its way: its button shows it, and the other two wait for it. */
  readonly busy = input<BulkBusy | null>(null);

  /** The color id to give them all, or null to remove the color. */
  readonly colorChange = output<string | null>();
  readonly tagAdd = output<string>();
  readonly tagRemove = output<string>();
  /** A tag name that does not exist yet. */
  readonly tagCreate = output<string>();
  /** Asks to delete them; the list confirms first. */
  readonly remove = output<void>();
  readonly clear = output<void>();

  /** PrimeNG's button has no input for it: these two open a popover. */
  protected readonly dialogPt = { root: { 'aria-haspopup': 'dialog' } };

  /** The color they all show, if it is one; a color that left the catalog shows as none. */
  protected readonly commonColor = computed(() => {
    const shown = this.items().map((t) => (t.colorId !== null && this.catalog.colorById(t.colorId) ? t.colorId : null));
    return shown.length > 0 && shown.every((id) => id === shown[0]) ? shown[0] : null;
  });

  /** Another action is on its way: this one waits. */
  protected waitsFor(action: BulkBusy): boolean {
    const busy = this.busy();
    return busy !== null && busy !== action;
  }

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    const injector = inject(Injector);

    // A busy button is off, and a button that is off cannot keep focus: when its request is through, focus goes back to it
    // (unless it has gone somewhere on its own meanwhile).
    let previous: BulkBusy | null = null;
    effect(() => {
      const busy = this.busy();
      const finished = busy === null ? previous : null;
      previous = busy;
      if (finished === null) return;
      afterNextRender(
        () => {
          if (document.activeElement && document.activeElement !== document.body) return;
          host.querySelector<HTMLElement>(`[data-action="${finished}"] button`)?.focus();
        },
        { injector },
      );
    });

    const root = document.documentElement;
    const publish = () => root.style.setProperty(HEIGHT_VAR, `${host.offsetHeight}px`);

    afterNextRender(() => {
      publish();
      // The bar grows when its buttons wrap on a narrow screen.
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(publish);
      observer.observe(host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
    destroyRef.onDestroy(() => root.style.removeProperty(HEIGHT_VAR));
  }
}
