import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, input, output } from '@angular/core';
import { TranscriptSummary } from '@core/api/models';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { ColorMenu } from './color-menu';
import { TagMenu } from './tag-menu';

const BUTTON =
  'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm hover:bg-surface-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const NEUTRAL = `${BUTTON} border-surface-700 text-surface-0`;
const DANGER = `${BUTTON} border-red-400/50 text-red-300`;
const QUIET = `${BUTTON} border-transparent text-surface-200`;

/** CSS variable with the bar's height, so whatever else sits at the bottom of the screen (the undo toast) can stay above it. */
const HEIGHT_VAR = '--bulk-bar-h';

/**
 * "N kayıt seçili · Renk ▾ · Etiket ▾ · Sil · Seçimi bırak", stuck to the bottom of the screen so it stays reachable in a long list.
 * It only reports what was chosen; the list does the saving. The list shows it only while something is selected.
 */
@Component({
  selector: 'app-bulk-bar',
  imports: [ColorMenu, TagMenu],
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

      <button type="button" [class]="neutral" aria-haspopup="dialog" (click)="colorMenu.toggle($event)">
        Renk <i class="pi pi-angle-down text-xs" aria-hidden="true"></i>
      </button>
      <app-color-menu #colorMenu [current]="commonColor()" (pick)="colorChange.emit($event)" />

      <button type="button" [class]="neutral" aria-haspopup="dialog" (click)="tagMenu.toggle($event)">
        Etiket <i class="pi pi-angle-down text-xs" aria-hidden="true"></i>
      </button>
      <app-tag-menu #tagMenu [items]="items()" (add)="tagAdd.emit($event)" (remove)="tagRemove.emit($event)" (create)="tagCreate.emit($event)" />

      <button type="button" [class]="danger" (click)="remove.emit()">Sil</button>
      <button type="button" [class]="quiet" (click)="clear.emit()">Seçimi bırak</button>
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

  protected readonly neutral = NEUTRAL;
  protected readonly danger = DANGER;
  protected readonly quiet = QUIET;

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
