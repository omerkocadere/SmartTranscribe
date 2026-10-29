import { Component, computed, DestroyRef, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranscriptSummary } from '@core/api/models';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { TONES } from '@core/organizer/tones';
import { InputText } from 'primeng/inputtext';
import { ListQuery, SortKey, toQueryParams } from './list-query';

const SORT_OPTIONS: readonly { value: SortKey; label: string }[] = [
  { value: 'yeni', label: 'Yeniden eskiye' },
  { value: 'eski', label: 'Eskiden yeniye' },
  { value: 'renk', label: 'Renge göre' },
  { value: 'isim', label: 'İsme göre' },
];

const SEARCH_DELAY_MS = 250;

const CHIP = 'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const CHIP_PRESSED = 'border-primary bg-primary/15 text-surface-0';
const CHIP_IDLE = 'border-surface-700 bg-surface-900 text-surface-200 hover:border-surface-500';
// "Soluk" without dropping below AA: a quieter text color rather than opacity.
const CHIP_EMPTY = 'border-surface-800 bg-surface-900 text-surface-400 hover:border-surface-600';

/** Two queries with the same key produce the same URL. */
const queryKey = (q: ListQuery): string => JSON.stringify(toQueryParams(q));

const toggled = (ids: string[], id: string): string[] => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

interface Chip {
  key: string;
  label: string;
  count: number;
  pressed: boolean;
  /** Tone of a color chip, drawn as a dot. */
  hex?: string;
  class: string;
  toggle: () => void;
}

interface ChipGroup {
  id: string;
  label: string;
  chips: Chip[];
}

/** Color and tag filters with live counts, plus search and sort. The query it edits lives in the URL (see HistoryList). */
@Component({
  selector: 'app-filter-bar',
  imports: [InputText],
  host: { class: 'mb-4 flex flex-col gap-3' },
  template: `
    <div class="flex flex-wrap items-center gap-3">
      <input
        pInputText
        type="search"
        class="w-full sm:w-72"
        aria-label="Kayıtlarda ara"
        placeholder="Ad veya notta ara"
        [value]="search()"
        (input)="onSearch($event)"
      />
      <select
        class="rounded-md border border-surface-700 bg-surface-950 px-3 py-2 text-sm leading-tight text-surface-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        aria-label="Sırala"
        (change)="onSort($event)"
      >
        @for (option of sortOptions; track option.value) {
          <option [value]="option.value" [selected]="option.value === query().sort">{{ option.label }}</option>
        }
      </select>
      <button
        type="button"
        class="ml-auto rounded text-sm text-primary underline underline-offset-4 hover:text-primary-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        (click)="manage.emit()"
      >
        Renkleri ve etiketleri yönet
      </button>
    </div>

    @for (group of groups(); track group.id) {
      <div class="flex items-baseline gap-3">
        <span [id]="group.id" class="w-14 shrink-0 text-xs font-medium tracking-wide text-surface-400 uppercase">{{ group.label }}</span>
        <div role="group" [attr.aria-labelledby]="group.id" class="flex flex-wrap gap-2">
          @for (chip of group.chips; track chip.key) {
            <button type="button" [class]="chip.class" [attr.aria-pressed]="chip.pressed" (click)="chip.toggle()">
              @if (chip.hex) {
                <span class="size-2 rounded-full" [style.background]="chip.hex" aria-hidden="true"></span>
              }
              {{ chip.label }} · {{ chip.count }}
            </button>
          }
        </div>
      </div>
    }
  `,
})
export class FilterBar {
  private readonly store = inject(OrganizerCatalogStore);
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  readonly query = model.required<ListQuery>();
  /** All recordings: the counts on the chips never shrink with the current filter. */
  readonly items = input.required<TranscriptSummary[]>();
  readonly manage = output<void>();

  protected readonly sortOptions = SORT_OPTIONS;
  /** What the search box shows. It runs ahead of `query().q` while typing, so the URL catching up never rewrites it. */
  protected readonly search = signal('');
  /**
   * URL form of the queries this bar wrote that the list has not sent back yet, oldest first. The list sends each one back once its
   * navigation commits (possibly late, or without a blank search the URL drops); a query that matches none of them came from outside.
   */
  private readonly pending: string[] = [];
  /** URL form of the last query known to be in the URL: the one the bar was given, or the last echo. */
  private confirmed: string | null = null;
  private lastWritten: ListQuery | null = null;

  /** Ids that left the catalog count as absent: a recording pointing at one has no color / no tag. */
  private readonly counts = computed(() => {
    const { colors, tags } = this.store.catalog();
    const knownColors = new Set(colors.map((c) => c.id));
    const knownTags = new Set(tags.map((t) => t.id));
    const byColor = new Map<string, number>();
    const byTag = new Map<string, number>();
    let noColor = 0;
    let untagged = 0;

    for (const item of this.items()) {
      if (item.colorId !== null && knownColors.has(item.colorId)) byColor.set(item.colorId, (byColor.get(item.colorId) ?? 0) + 1);
      else noColor++;

      const own = new Set(item.tagIds.filter((id) => knownTags.has(id)));
      for (const id of own) byTag.set(id, (byTag.get(id) ?? 0) + 1);
      if (own.size === 0) untagged++;
    }
    return { byColor, byTag, noColor, untagged };
  });

  protected readonly groups = computed<ChipGroup[]>(() => {
    const { colors, tags } = this.store.catalog();
    const counts = this.counts();
    const q = this.query();

    const chip = (key: string, label: string, count: number, pressed: boolean, toggle: () => void, hex?: string): Chip => ({
      key,
      label,
      count,
      pressed,
      hex,
      class: `${CHIP} ${pressed ? CHIP_PRESSED : count === 0 ? CHIP_EMPTY : CHIP_IDLE}`,
      toggle,
    });

    return [
      {
        id: 'filter-colors',
        label: 'Renk',
        chips: [
          ...colors.map((c) => chip(c.id, c.name, counts.byColor.get(c.id) ?? 0, q.colors.includes(c.id), () => this.toggleColor(c.id), TONES[c.tone].hex)),
          chip('no-color', 'Renksiz', counts.noColor, q.noColor, () => this.write((x) => ({ ...x, noColor: !x.noColor }))),
        ],
      },
      {
        id: 'filter-tags',
        label: 'Etiket',
        chips: [
          ...[...tags]
            .sort((a, b) => a.name.localeCompare(b.name, 'tr'))
            .map((t) => chip(t.id, t.name, counts.byTag.get(t.id) ?? 0, q.tags.includes(t.id), () => this.toggleTag(t.id))),
          chip('untagged', 'Etiketsiz', counts.untagged, q.untagged, () => this.toggleUntagged()),
        ],
      },
    ];
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));

    effect(() => {
      const query = this.query();
      untracked(() => {
        if (query === this.lastWritten) return; // the bar's own write, seen at once
        const key = queryKey(query);
        const echo = this.pending.indexOf(key);
        if (echo >= 0) {
          // Our write came back; older ones were superseded and will not.
          this.pending.splice(0, echo + 1);
          this.confirmed = key;
        } else if (key !== this.confirmed) {
          // Replaced from outside ("Filtreleri temizle", back button): what is typed or pending is obsolete.
          this.pending.length = 0;
          this.confirmed = key;
          clearTimeout(this.searchTimer);
          this.search.set(query.q);
        }
      });
    });
  }

  private write(change: (q: ListQuery) => ListQuery): void {
    const next = change(this.query());
    const key = queryKey(next);
    // Back to what the URL already has: no navigation happens, so nothing is coming back and older writes are moot.
    if (key === this.confirmed) this.pending.length = 0;
    else this.pending.push(key);
    this.lastWritten = next;
    this.query.set(next);
  }

  private toggleColor(id: string): void {
    this.write((q) => ({ ...q, colors: toggled(q.colors, id) }));
  }

  /** Tags narrow ("and"); "Etiketsiz" is the opposite, so picking a tag turns it off. */
  private toggleTag(id: string): void {
    this.write((q) => ({ ...q, untagged: false, tags: toggled(q.tags, id) }));
  }

  /** Switching it on drops the tag selection; clicking it again just turns it off. */
  private toggleUntagged(): void {
    this.write((q) => ({ ...q, untagged: !q.untagged, tags: [] }));
  }

  protected onSearch(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.search.set(text);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.write((q) => ({ ...q, q: text })), SEARCH_DELAY_MS);
  }

  protected onSort(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    const sort = SORT_OPTIONS.find((o) => o.value === value)?.value;
    if (sort) this.write((q) => ({ ...q, sort }));
  }
}
