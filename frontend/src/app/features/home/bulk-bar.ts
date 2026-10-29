import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, input, output } from '@angular/core';
import { TranscriptSummary } from '@core/api/models';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { Button } from 'primeng/button';
import { ColorMenu } from './color-menu';
import { TagMenu } from './tag-menu';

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
    <div class="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3">
      <span data-count class="mr-auto font-medium text-surface-0">
        {{ items().length }} kayıt seçili
        @if (hiddenCount() > 0) {
          <span class="font-normal text-surface-300">({{ hiddenCount() }} tanesi gizli)</span>
        }
      </span>

      <p-button label="Renk" icon="pi pi-angle-down" iconPos="right" severity="secondary" [outlined]="true" [pt]="dialogPt" (onClick)="colorMenu.toggle($event)" />
      <app-color-menu #colorMenu [current]="commonColor()" (pick)="colorChange.emit($event)" />

      <p-button label="Etiket" icon="pi pi-angle-down" iconPos="right" severity="secondary" [outlined]="true" [pt]="dialogPt" (onClick)="tagMenu.toggle($event)" />
      <app-tag-menu #tagMenu [items]="items()" (add)="tagAdd.emit($event)" (remove)="tagRemove.emit($event)" (create)="tagCreate.emit($event)" />

      <p-button label="Sil" severity="danger" [outlined]="true" (onClick)="remove.emit()" />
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

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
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
