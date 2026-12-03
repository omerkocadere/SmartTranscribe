import { formatDate, Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, computed, DestroyRef, effect, inject, Injector, input, linkedSignal, LOCALE_ID, ResourceStatus, signal, untracked, viewChild } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  BulkDeleteResult,
  BulkOrganizeRequest,
  BulkOrganizeResult,
  isInProgress,
  OrganizationUpdate,
  OrganizerTag,
  TranscriptSummary,
} from '@core/api/models';
import { TranscriptsApi } from '@core/api/transcripts-api';
import { formatClock } from '@core/format/time';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { OrganizationEvents } from '@core/organizer/organization-events';
import { TONES } from '@core/organizer/tones';
import { UndoService } from '@core/organizer/undo';
import { rememberFocus } from '@core/ui/focus-return';
import { ReducedMotion } from '@core/ui/reduced-motion';
import { ConfirmationService, MessageService, SortMeta } from 'primeng/api';
import { Button } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { Listbox } from 'primeng/listbox';
import { Skeleton } from 'primeng/skeleton';
import { Table, TableModule, TablePageEvent } from 'primeng/table';
import { Tag } from 'primeng/tag';
import { Tooltip } from 'primeng/tooltip';
import { lastValueFrom } from 'rxjs';
import { BulkBar, BulkBusy } from '../home/bulk-bar';
import { ColorMenu } from '../home/color-menu';
import { applyQuery, EMPTY_QUERY, isFiltered, ListPage, ListQuery, parsePage, parseQuery, SortKey, toPageParams, toQueryParams } from '../home/list-query';
import { Selection } from '../home/selection';
import { ManageDialog } from '../organizer/manage-dialog';
import { colorFilterValue, colorOptions, tagFilterValue, tagOptions, withColorFilter, withTagFilter } from './filter-options';
import { hasOpenOverlay } from './open-overlay';
import { ListReturn } from './list-return';
import { RecordingDrawer } from './recording-drawer';
import { SearchField } from './search-field';
import { STATUS_SEVERITY, statusText, TagSeverity } from './status-severity';

const POLL_MS = 2000;
const ERROR_RETRY_MS = 5000;
/** Page sizes on offer on both pages; the first is the default. */
const PAGE_SIZES: readonly number[] = [25, 50];
/** The URL key of the recording open in the drawer. */
const DRAWER_KEY = 'kayit';
/** The skeleton rows of the first load: how wide the name and the tags are varies, so they read as rows of different recordings. */
const SKELETON_ROWS = [
  { name: '15rem', tags: '4rem' },
  { name: '10rem', tags: '6rem' },
  { name: '13rem', tags: '3rem' },
  { name: '16rem', tags: '5rem' },
  { name: '9rem', tags: '4rem' },
  { name: '14rem', tags: '6rem' },
  { name: '11rem', tags: '3rem' },
  { name: '15rem', tags: '5rem' },
];
/** Controls inside a row that do their own thing: a click on them does not open the recording. */
const ROW_CONTROLS = 'a, button, input, label, p-checkbox, p-button, [role="button"], [role="checkbox"]';

/** The orders behind the sortable headers, as the table's field and direction (1 ascending, -1 descending). */
const SORT_COLUMNS: Record<SortKey, SortMeta> = {
  yeni: { field: 'createdAt', order: -1 },
  eski: { field: 'createdAt', order: 1 },
  isim: { field: 'name', order: 1 },
  'isim-ters': { field: 'name', order: -1 },
  // Kept for addresses that still carry it; no header sorts by color, so none shows as sorted.
  renk: { field: 'colorId', order: 1 },
};

/** One table row: the recording plus what its cells show. */
interface Row {
  item: TranscriptSummary;
  /** Null for no color, or one that is no longer in the catalog. */
  color: { id: string; name: string; hex: string } | null;
  /** In the order the recording carries them; tags that were deleted are skipped. */
  tags: OrganizerTag[];
  /** dd.MM.yyyy HH:mm */
  date: string;
  duration: string | null;
  statusText: string;
  severity: TagSeverity;
  inProgress: boolean;
}

/**
 * The recordings as a PrimeNG table: column filters for color and tags, sortable name and date, paging, selection with bulk
 * actions. Filter, search, sort and page live in the URL (`?renk=&etiket=&q=&sira=&sayfa=&satir=`), so a reload, a shared
 * link or coming back from a recording shows the same list.
 *
 * The table runs in lazy mode: it only shows the page it is given. Filtering and sorting stay with `applyQuery`, whose
 * semantics (colors "or", tags "and", "Renksiz"/"Etiketsiz", Turkish search) PrimeNG's own filters cannot express.
 * Selection is by id with our own checkboxes (`Selection`): PrimeNG's header checkbox has no "some" state, covers only the
 * page in lazy mode and has no Shift range.
 */
@Component({
  selector: 'app-recordings-table',
  imports: [FormsModule, TableModule, Button, Checkbox, Listbox, Skeleton, Tag, Tooltip, SearchField, ColorMenu, BulkBar, ManageDialog, RecordingDrawer],
  host: {
    class: 'block',
    // Room under the last row for the bulk bar, which is stuck to the bottom of the screen.
    '[class.pb-24]': 'selectedItems().length > 0',
    '(document:keydown.escape)': 'onEscape($event)',
  },
  template: `
    @if (initialLoading() || items().length) {
      <div class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <app-search-field [query]="query()" (queryChange)="setQuery($event)" />
        @if (filtered() && !initialLoading()) {
          <span class="font-mono text-sm text-surface-400" aria-live="polite">{{ items().length }} kayıttan {{ shown().length }} tanesi gösteriliyor</span>
          @if (shown().length) {
            <p-button label="Filtreleri temizle" size="small" [link]="true" (onClick)="clearFilters()" />
          }
        }
        <!-- Busy while the first load or a "Yenile" is on its way (the button is off then, so a second press cannot restart it); the quiet polls do not show. -->
        <p-button
          class="ml-auto"
          label="Yenile"
          icon="pi pi-refresh"
          severity="secondary"
          size="small"
          [text]="true"
          [loading]="busy()"
          (onClick)="refresh()"
        />
        <p-button label="Renkleri ve etiketleri yönet" severity="secondary" size="small" [link]="true" [pt]="dialogButtonPt" (onClick)="openManage()" />
      </div>

      <!-- [loading] with a loadingbody: until the list first arrives the body is skeleton rows (PrimeNG's mask and spinner are off, they would cover them). -->
      <p-table
        [value]="rows()"
        dataKey="item.id"
        [rowTrackBy]="trackRow"
        [lazy]="true"
        [loading]="initialLoading()"
        [showLoader]="false"
        [paginator]="!initialLoading()"
        [rows]="page().rows"
        [first]="first()"
        [totalRecords]="shown().length"
        [rowsPerPageOptions]="pageSizeOptions"
        [showCurrentPageReport]="true"
        currentPageReportTemplate="{first}–{last} / {totalRecords}"
        size="small"
        [rowHover]="true"
        class="scroll-mt-4"
        [tableStyle]="tableStyle"
        [pt]="tablePt()"
        (onSort)="onSort($event)"
        (onPage)="onPage($event)"
      >
        <ng-template #header>
          <tr>
            <th class="w-10">
              <p-checkbox
                data-select-all
                ariaLabel="Tümünü seç"
                [binary]="true"
                [ngModel]="allState() === 'all'"
                [indeterminate]="allState() === 'some'"
                [pt]="selectAllPt()"
                (onChange)="toggleAll()"
              />
            </th>
            <th class="w-36">
              <span class="flex items-center gap-1">
                Renk
                <p-column-filter
                  field="colorId"
                  display="menu"
                  [showMatchModes]="false"
                  [showOperator]="false"
                  [showAddButton]="false"
                  [showClearButton]="false"
                  [showApplyButton]="false"
                  [pt]="colorFilterPt()"
                >
                  <ng-template #filtericon>
                    <i data-filter-icon [class]="colorFilter().length ? 'pi pi-filter-fill text-primary' : 'pi pi-filter'" aria-hidden="true"></i>
                  </ng-template>
                  <ng-template #filter>
                    <p-listbox
                      class="block w-60 max-w-full rounded-none! border-0! bg-transparent!"
                      ariaLabel="Renk"
                      optionLabel="label"
                      optionValue="value"
                      [options]="colorOptions()"
                      [multiple]="true"
                      [checkmark]="true"
                      [highlightOnSelect]="false"
                      [metaKeySelection]="false"
                      [showToggleAll]="false"
                      [ngModel]="colorFilter()"
                      (onChange)="pickColors($event.value)"
                    >
                      <ng-template #item let-option>
                        <span class="flex min-w-0 flex-1 items-center gap-2">
                          @if (option.hex) {
                            <span class="size-3 shrink-0 rounded-full" [style.background]="option.hex" aria-hidden="true"></span>
                          }
                          <span class="min-w-0 flex-1 truncate">{{ option.label }}</span>
                          <span class="font-mono text-sm text-surface-400">{{ option.count }}</span>
                        </span>
                      </ng-template>
                    </p-listbox>
                  </ng-template>
                </p-column-filter>
              </span>
            </th>
            <th pSortableColumn="name">
              <span class="flex items-center gap-2">Ad <p-sort-icon field="name" /></span>
            </th>
            <th class="w-32 xl:w-48">
              <span class="flex items-center gap-1">
                Etiketler
                <p-column-filter
                  field="tagIds"
                  display="menu"
                  [showMatchModes]="false"
                  [showOperator]="false"
                  [showAddButton]="false"
                  [showClearButton]="false"
                  [showApplyButton]="false"
                  [pt]="tagFilterPt()"
                >
                  <ng-template #filtericon>
                    <i data-filter-icon [class]="tagFilter().length ? 'pi pi-filter-fill text-primary' : 'pi pi-filter'" aria-hidden="true"></i>
                  </ng-template>
                  <ng-template #filter>
                    <p-listbox
                      class="block w-64 max-w-full rounded-none! border-0! bg-transparent!"
                      ariaLabel="Etiket"
                      optionLabel="label"
                      optionValue="value"
                      scrollHeight="16rem"
                      filterPlaceHolder="Etiket ara"
                      [filter]="tagOptions().length > 8"
                      [options]="tagOptions()"
                      [multiple]="true"
                      [checkmark]="true"
                      [highlightOnSelect]="false"
                      [metaKeySelection]="false"
                      [showToggleAll]="false"
                      [ngModel]="tagFilter()"
                      (onChange)="pickTags($event.value)"
                    >
                      <ng-template #item let-option>
                        <span class="flex min-w-0 flex-1 items-center gap-2">
                          <span class="min-w-0 flex-1 truncate">{{ option.label }}</span>
                          <span class="font-mono text-sm text-surface-400">{{ option.count }}</span>
                        </span>
                      </ng-template>
                    </p-listbox>
                  </ng-template>
                </p-column-filter>
              </span>
            </th>
            <th pSortableColumn="createdAt" class="w-40">
              <span class="flex items-center gap-2">Tarih <p-sort-icon field="createdAt" /></span>
            </th>
            @if (!compact()) {
              <th class="hidden w-24 xl:table-cell">Süre</th>
            }
            <th class="w-12">Not</th>
            <th class="w-32">Durum</th>
            <th class="w-20"><span class="sr-only">İşlemler</span></th>
          </tr>
        </ng-template>

        <ng-template #body let-row>
          <!-- The whole row opens the recording: a click anywhere but on its controls, or Enter while the row has focus.
               No role="link" on it: the row stays a table row for assistive technology. -->
          <tr
            tabindex="0"
            [attr.data-id]="row.item.id"
            [attr.data-selected]="selectedIdSet().has(row.item.id) ? '' : null"
            class="cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary data-selected:bg-primary/10!"
            (click)="openRow($event, row.item.id)"
            (keydown.enter)="openRowFromKeyboard($event, row.item.id)"
          >
            <!-- The row's color: a 4 px stripe along its left edge, the full height of the row. -->
            <td data-color-line [style.box-shadow]="row.color ? 'inset 4px 0 0 ' + row.color.hex : null">
              <p-checkbox
                [binary]="true"
                [ngModel]="selectedIdSet().has(row.item.id)"
                [ariaLabel]="row.item.name + ' kaydını seç'"
                (mousedown)="$event.shiftKey && $event.preventDefault()"
                (click)="toggleRow(row.item.id, $event.shiftKey)"
              />
            </td>
            <td>
              <p-button
                severity="secondary"
                size="small"
                [text]="true"
                [pt]="dialogButtonPt"
                [ariaLabel]="'Rengi değiştir: ' + (row.color?.name ?? 'Renk yok')"
                (onClick)="toggleColor(row.item.id, $event)"
              >
                @if (row.color; as c) {
                  <span class="size-2 shrink-0 rounded-full" [style.background]="c.hex" aria-hidden="true"></span>
                  <span data-color-name class="max-w-24 truncate" [style.color]="c.hex">{{ c.name }}</span>
                } @else {
                  <span class="text-surface-400" aria-hidden="true">—</span>
                }
              </p-button>
            </td>
            <!-- Plain text: the row is what opens the recording. The hidden hint tells keyboard and screen reader users how. -->
            <td>
              <span data-name class="block truncate font-medium text-surface-0">{{ row.item.name }}</span>
              <span class="sr-only"> — açmak için Enter</span>
            </td>
            <td>
              @if (row.tags.length) {
                <span class="flex flex-wrap gap-1">
                  @for (tag of row.tags; track tag.id) {
                    <p-tag data-tag severity="secondary" [value]="tag.name" [pt]="tagPt"><span aria-hidden="true">#</span></p-tag>
                  }
                </span>
              }
            </td>
            <td class="font-mono text-sm whitespace-nowrap text-surface-300">{{ row.date }}</td>
            @if (!compact()) {
              <td class="hidden font-mono text-sm text-surface-300 xl:table-cell">{{ row.duration ?? '—' }}</td>
            }
            <td>
              @if (row.item.note) {
                <!-- The note shows on hover and on keyboard focus; screen readers get it from the label. A click is a row click. -->
                <i
                  data-note-icon
                  class="pi pi-comment rounded p-1 text-surface-300 focus-visible:outline-2 focus-visible:outline-primary"
                  tabindex="0"
                  role="img"
                  [attr.aria-label]="'Not: ' + row.item.name + ': ' + row.item.note"
                  [pTooltip]="row.item.note"
                  tooltipPosition="left"
                  tooltipEvent="both"
                  [showDelay]="150"
                  [hideOnEscape]="true"
                  [autoHide]="false"
                  [tooltipStyleClass]="noteTooltipClass"
                ></i>
              }
            </td>
            <td><p-tag [value]="row.statusText" [severity]="row.severity" [rounded]="true" /></td>
            <td class="text-right whitespace-nowrap">
              <p-button
                icon="pi pi-external-link"
                severity="secondary"
                size="small"
                [text]="true"
                [rounded]="true"
                [ariaLabel]="row.item.name + ' dökümünü aç'"
                [pTooltip]="row.item.name + ' dökümünü aç'"
                tooltipPosition="left"
                (onClick)="openPage(row.item.id)"
              />
              <p-button
                icon="pi pi-trash"
                severity="secondary"
                size="small"
                [text]="true"
                [rounded]="true"
                [disabled]="row.inProgress"
                [loading]="deleting().includes(row.item.id)"
                [ariaLabel]="row.item.name + ' dökümünü sil'"
                [pTooltip]="row.item.name + ' dökümünü sil'"
                tooltipPosition="left"
                (onClick)="confirmDelete(row.item)"
              />
            </td>
          </tr>
        </ng-template>

        <ng-template #emptymessage>
          <tr>
            <td [attr.colspan]="columnCount()">
              <div class="flex flex-col items-center gap-2 py-8 text-center">
                <p class="text-surface-400">Bu filtreyle kayıt yok</p>
                <p-button label="Filtreleri temizle" size="small" [link]="true" (onClick)="clearFilters()" />
              </div>
            </td>
          </tr>
        </ng-template>

        <!-- Shaped like a row (same columns, same 2.25 rem height) so the table does not jump when the data comes. Hidden from assistive
             technology: the status below says the list is loading. -->
        <ng-template #loadingbody>
          @for (row of skeletonRows; track row) {
            <tr data-skeleton-row aria-hidden="true" class="h-9">
              <td><p-skeleton width="1.25rem" height="1.25rem" borderRadius="0.25rem" [animation]="animation()" /></td>
              <td><p-skeleton width="5rem" height="1rem" [animation]="animation()" /></td>
              <td><p-skeleton [width]="row.name" height="1rem" [animation]="animation()" /></td>
              <td><p-skeleton [width]="row.tags" height="1.25rem" borderRadius="1rem" [animation]="animation()" /></td>
              <td><p-skeleton width="8rem" height="1rem" [animation]="animation()" /></td>
              @if (!compact()) {
                <td class="hidden xl:table-cell"><p-skeleton width="3rem" height="1rem" [animation]="animation()" /></td>
              }
              <td><p-skeleton width="1.25rem" height="1.25rem" [animation]="animation()" /></td>
              <td><p-skeleton width="5rem" height="1.5rem" borderRadius="1rem" [animation]="animation()" /></td>
              <td class="text-right"><p-skeleton class="ml-auto" width="4rem" height="1.5rem" [animation]="animation()" /></td>
            </tr>
          }
        </ng-template>
      </p-table>
    } @else if (!list.hasValue()) {
      <!-- The load failed: the words, and a way to try again (it also tries on its own every few seconds). -->
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2" data-load-error>
        <p class="text-sm text-red-300" role="alert">Liste alınamadı. Uygulama çalışıyor mu?</p>
        <p-button label="Tekrar dene" icon="pi pi-refresh" severity="secondary" size="small" [outlined]="true" [loading]="list.isLoading()" (onClick)="list.reload()" />
      </div>
    } @else {
      <p class="rounded-2xl border border-surface-800 px-6 py-10 text-center text-surface-400">{{ emptyText() }}</p>
    }

    <!-- Always in the page, so a change of what it says is announced: the list is loading, the list is here. -->
    <span class="sr-only" aria-live="polite" data-load-status>{{ loadStatus() }}</span>

    <!-- Always in the page, so a change of the count is announced. -->
    <p class="sr-only" role="status">{{ selectedItems().length ? selectedItems().length + ' kayıt seçili' : '' }}</p>
    @if (selectedItems().length) {
      <app-bulk-bar
        [items]="selectedItems()"
        [hiddenCount]="hiddenCount()"
        [busy]="bulkBusy()"
        (colorChange)="setColor(selectedIds(), $event, 'color')"
        (tagAdd)="changeTag($event, true)"
        (tagRemove)="changeTag($event, false)"
        (tagCreate)="createTag($event)"
        (remove)="confirmBulkDelete()"
        (clear)="clearSelection()"
      />
    }

    <!-- One color menu for the whole table, opened next to the row's button: none per row. -->
    <app-color-menu [current]="colorTarget()?.colorId ?? null" (pick)="pickColor($event)" />

    <!-- Created when it opens (?kayit=<id>), gone when it closes. It opens while the list is still on its way, with a skeleton for the recording. -->
    <!-- Always on the page, like PrimeNG's own drawer example: taking it off when it closes leaves its mask over the page. -->
    <app-recording-drawer [id]="drawerShown()" [item]="drawerItem()" (closed)="closeDrawer()" />


    <app-manage-dialog [visible]="managing()" (visibleChange)="setManaging($event)" (closed)="manageClosed()" />
  `,
})
export class RecordingsTable {
  private readonly api = inject(TranscriptsApi);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly catalogStore = inject(OrganizerCatalogStore);
  private readonly undo = inject(UndoService);
  private readonly listReturn = inject(ListReturn);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });

  /** The home page's narrower version: no duration column. */
  readonly compact = input(false);
  /** Id of the heading that names the table. */
  readonly labelledBy = input<string>();
  /** What to say when there is no recording at all. */
  readonly emptyText = input('Henüz döküm yok.');

  private readonly locale = inject(LOCALE_ID);
  protected readonly list = rxResource({ stream: () => this.api.list() });
  protected readonly items = computed<TranscriptSummary[]>(() => (this.list.hasValue() ? this.list.value() : []));
  /** A load failed and none has succeeded since: the error stays on screen while "Tekrar dene" or the automatic retry is on its way. */
  private readonly loadFailed = linkedSignal<ResourceStatus, boolean>({
    source: this.list.status,
    computation: (status, previous) => (status === 'error' ? true : status === 'resolved' || status === 'local' ? false : (previous?.value ?? false)),
  });
  /** The first load is on its way: no list to show yet, and no failure to show instead. */
  protected readonly initialLoading = computed(() => !this.list.hasValue() && !this.loadFailed());
  protected readonly skeletonRows = SKELETON_ROWS;
  protected readonly animation = inject(ReducedMotion).skeletonAnimation;

  protected readonly query = computed(() => parseQuery(this.params()));
  /** PrimeNG wants a mutable array. */
  protected readonly pageSizeOptions = [...PAGE_SIZES];
  /** The page and page size in the URL; the page may be past the end, see `first`. */
  protected readonly page = computed(() => parsePage(this.params(), PAGE_SIZES));
  protected readonly shown = computed(() => applyQuery(this.items(), this.query(), this.catalogStore.catalog()));
  protected readonly filtered = computed(() => isFiltered(this.query(), this.catalogStore.catalog()));
  /** Index of the first row shown. A page past the end (after a filter or a delete) shows the last one. */
  protected readonly first = computed(() => {
    const { page, rows } = this.page();
    const last = Math.max(1, Math.ceil(this.shown().length / rows));
    return (Math.min(page, last) - 1) * rows;
  });

  protected readonly colorOptions = computed(() => colorOptions(this.items(), this.catalogStore.catalog()));
  protected readonly tagOptions = computed(() => tagOptions(this.items(), this.catalogStore.catalog()));
  protected readonly colorFilter = computed(() => colorFilterValue(this.query(), this.catalogStore.catalog()));
  protected readonly tagFilter = computed(() => tagFilterValue(this.query(), this.catalogStore.catalog()));

  protected readonly selection = new Selection();
  /** Every selected recording that is in the list, hidden by the filter or on another page: the bulk actions apply to all of them. */
  protected readonly selectedItems = computed(() => {
    const ids = this.selection.ids();
    return this.items().filter((t) => ids.has(t.id));
  });
  protected readonly selectedIds = computed(() => this.selectedItems().map((t) => t.id));
  private readonly shownIds = computed(() => this.shown().map((t) => t.id));
  /** "Tümünü seç" covers what the filter shows, on every page. */
  protected readonly allState = computed(() => this.selection.state(this.shownIds()));
  protected readonly hiddenCount = computed(() => {
    const visible = new Set(this.shownIds());
    return this.selectedItems().filter((t) => !visible.has(t.id)).length;
  });

  /** One view model per row, built once per data change (not per render); the selection is looked up separately. */
  protected readonly rows = computed<Row[]>(() => {
    const catalog = this.catalogStore.catalog();
    const first = this.first();
    return this.shown()
      .slice(first, first + this.page().rows)
      .map((item) => {
        const color = item.colorId === null ? undefined : catalog.colors.find((c) => c.id === item.colorId);
        const { status, durationSeconds } = item;
        return {
          item,
          color: color ? { id: color.id, name: color.name, hex: TONES[color.tone].hex } : null,
          tags: item.tagIds.flatMap((id) => catalog.tags.find((t) => t.id === id) ?? []),
          date: formatDate(item.createdAt, 'dd.MM.yyyy HH:mm', this.locale),
          duration: durationSeconds === null ? null : formatClock(durationSeconds * 1000),
          statusText: statusText(item),
          severity: STATUS_SEVERITY[status],
          inProgress: isInProgress(status),
        };
      });
  });
  protected readonly trackRow = (_: number, row: Row) => row.item.id;

  /** The recording open in the drawer (`?kayit=<id>`), once the list has it. */
  private readonly drawerId = computed(() => this.params().get(DRAWER_KEY));
  protected readonly drawerItem = computed(() => {
    const id = this.drawerId();
    return id === null ? null : (this.items().find((t) => t.id === id) ?? null);
  });
  /** The id of the drawer that is up: the recording is in the list, or the list is still on its way and the drawer waits for it. Else null. */
  protected readonly drawerShown = computed(() => {
    const id = this.drawerId();
    return id !== null && (this.drawerItem() !== null || this.initialLoading()) ? id : null;
  });
  /** The drawer was opened from this list, so its URL is a history entry of its own and closing it is going back. */
  private drawerPushed = false;
  /** "Yenile" was pressed and its request is on its way. The quiet polls and the reloads after a change do not set it. */
  protected readonly refreshing = signal(false);
  /** The bulk bar's action whose request is on its way. */
  protected readonly bulkBusy = signal<BulkBusy | null>(null);
  /** The recordings whose delete button was pressed and whose request is on its way. */
  protected readonly deleting = signal<readonly string[]>([]);
  /** The table is being filled: the first load or "Yenile". Assistive technology hears it as busy and as a status. */
  protected readonly busy = computed(() => this.initialLoading() || this.refreshing());
  protected readonly loadStatus = computed(() => (this.busy() ? 'Yükleniyor…' : this.list.hasValue() ? 'Liste yüklendi' : ''));
  /**
   * The whole note, line breaks kept, long words wrapped. One taller than the screen scrolls inside the tooltip, which stays
   * open while the pointer is on it ([autoHide]=false). Font, width and colors: the theme's tooltip tokens.
   */
  protected readonly noteTooltipClass =
    '[&_.p-tooltip-text]:whitespace-pre-line [&_.p-tooltip-text]:wrap-anywhere [&_.p-tooltip-text]:max-h-[80vh] [&_.p-tooltip-text]:overflow-y-auto ' +
    // The theme's shadow token takes one value; the 1px ring that sets the light tooltip off a hovered row is drawn here, with its drop shadow.
    '[&_.p-tooltip-text]:ring-1 [&_.p-tooltip-text]:ring-surface-300 [&_.p-tooltip-text]:shadow-2xl';
  protected readonly selectedIdSet = this.selection.ids;

  /** The recording whose color menu is open; the shared menu follows it. */
  private readonly colorId = signal<string | null>(null);
  protected readonly colorTarget = computed(() => {
    const item = this.items().find((t) => t.id === this.colorId());
    return item ? { id: item.id, colorId: this.shownColorId(item) } : null;
  });
  private readonly colorMenu = viewChild.required(ColorMenu);

  protected readonly columnCount = computed(() => (this.compact() ? 8 : 9));
  protected readonly tablePt = computed(() => ({
    table: { 'aria-labelledby': this.labelledBy() ?? null, 'aria-busy': this.busy() ? 'true' : null },
    // The header is as large as the rows: 0.875rem.
    thead: { class: 'text-sm' },
  }));
  /** The filter funnel and its menu are named after the column; PrimeNG's own label is the same for every column. */
  protected readonly colorFilterPt = computed(() => this.filterPt('Renk', this.colorFilter().length));
  protected readonly tagFilterPt = computed(() => this.filterPt('Etiket', this.tagFilter().length));
  /** PrimeNG's button has no input for it: these open a popover or a dialog. */
  protected readonly dialogButtonPt = { root: { 'aria-haspopup': 'dialog' } };
  /**
   * Fixed column widths (set on the header cells): the columns keep their places while a filter, a search or a page changes what
   * the rows hold, and a long name is cut with "…" instead of widening its column. Below this width the table scrolls on its own.
   */
  protected readonly tableStyle = { 'table-layout': 'fixed', 'min-width': '52rem' };
  /** A long tag name is cut inside its column, not pushed over the next one. */
  protected readonly tagPt = { root: { class: 'max-w-full' }, label: { class: 'truncate' } };
  /** PrimeNG draws the dash itself; the input's own `indeterminate` is what tells assistive technology it is "mixed". */
  protected readonly selectAllPt = computed(() => ({ input: { indeterminate: this.allState() === 'some' } }));

  /** The manage dialog is open. */
  protected readonly managing = signal(false);
  private readonly table = viewChild(Table);
  private readonly location = inject(Location);
  private readonly injector = inject(Injector);

  /** A bulk request that comes back after the list was left must not offer an undo of a page that is gone. */
  private destroyed = false;
  /** A tag change is on its way: the menu still shows the old state, so another click on it would mean the wrong thing. */
  private tagging = false;
  /** Where focus goes back to when the manage dialog closes. */
  private restoreManageFocus: (() => void) | null = null;

  constructor() {
    // The list still works without colors and tags, so a failed load is not an error here; the catalog is empty until it succeeds.
    this.catalogStore.load().catch(() => undefined);

    // The offer's undo belongs to this list (it reloads it); left behind, it would reappear on the next visit.
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.undo.dismiss();
    });

    // What is gone from the list (deleted elsewhere) leaves the selection. A failed load has no list to compare with.
    effect(() => {
      if (!this.list.hasValue()) return;
      const ids = this.items().map((t) => t.id);
      untracked(() => this.selection.retain(ids));
    });

    // Keep refreshing only while something is still being processed.
    effect((onCleanup) => {
      // Also retry after an error, e.g. while the backend restarts.
      const failed = !!this.list.error();
      if (!failed && !this.items().some((t) => isInProgress(t.status))) return;
      const handle = setTimeout(() => this.list.reload(), failed ? ERROR_RETRY_MS : POLL_MS);
      onCleanup(() => clearTimeout(handle));
    });

    // "Yenile" is done once its request is.
    effect(() => {
      if (!this.list.isLoading()) untracked(() => this.refreshing.set(false));
    });

    // The drawer's entry left the URL (Back, or a navigation elsewhere): it is not ours to go back from any more.
    effect(() => {
      if (this.drawerId() === null) this.drawerPushed = false;
    });

    // A drawer address for a recording the list does not have (deleted, or a wrong link) closes with a word.
    effect(() => {
      const id = this.drawerId();
      if (id === null || !this.list.hasValue() || this.drawerItem()) return;
      untracked(() => {
        this.messages.add({ severity: 'warn', summary: 'Kayıt bulunamadı.' });
        this.setDrawer(null, true);
      });
    });

    // A color, tag or note saved after this list loaded: on a recording page, or in the drawer (its last save can finish after
    // the drawer is gone). It says what it wrote, which shows on the row at once; one that does not say makes the list fetch.
    const events = inject(OrganizationEvents);
    let seen = events.saved();
    effect(() => {
      const saved = events.saved();
      if (saved === seen) return;
      seen = saved;
      untracked(() => {
        const organization = events.last();
        if (organization) this.patchRow(organization);
        else this.list.reload();
      });
    });

    // The recording page leads back to this very list: filters, search, sort and page included.
    effect(() => {
      const params = this.params();
      untracked(() => {
        // The drawer is not part of the list's address: coming back opens the list, not the drawer.
        const queryParams = Object.fromEntries(params.keys.filter((key) => key !== DRAWER_KEY).map((key) => [key, params.get(key)]));
        this.listReturn.remember(this.router.serializeUrl(this.router.createUrlTree([], { relativeTo: this.route, queryParams })));
      });
    });

    // The sort comes from the URL. Set on the table directly (PrimeNG's own way to sort without sorting): binding it as an input
    // makes a lazy table announce every step of an outside change as a sort of its own.
    effect(() => {
      const table = this.table();
      const meta = SORT_COLUMNS[this.query().sort];
      if (!table) return;
      untracked(() => {
        if (table.sortField === meta.field && table.sortOrder === meta.order) return;
        table.sortField = meta.field;
        table.sortOrder = meta.order;
        table.tableService.onSort(meta);
      });
    });
  }

  /** Filter, search or sort changed: back to the first page, the page size stays. */
  protected setQuery(query: ListQuery): void {
    this.navigate(query, { page: 1, rows: this.page().rows });
  }

  /** Clears filters and search; the chosen sort stays. */
  protected clearFilters(): void {
    this.setQuery({ ...EMPTY_QUERY, sort: this.query().sort });
  }

  protected pickColors(picked: string[]): void {
    this.setQuery(withColorFilter(this.query(), picked));
  }

  protected pickTags(picked: string[]): void {
    this.setQuery(withTagFilter(this.query(), this.tagFilter(), picked));
  }

  /** A click on a sortable header. */
  protected onSort(meta: SortMeta): void {
    const sort = (Object.keys(SORT_COLUMNS) as SortKey[]).find((k) => SORT_COLUMNS[k].field === meta.field && SORT_COLUMNS[k].order === meta.order);
    if (sort) this.setQuery({ ...this.query(), sort });
  }

  protected onPage(event: TablePageEvent): void {
    const rows = event.rows;
    this.navigate(this.query(), { page: Math.floor(event.first / rows) + 1, rows });
    // The paginator is under the rows: after its click the new page should start at its first row, not at its last.
    const table = this.table()?.el.nativeElement as HTMLElement | undefined;
    if (table && table.getBoundingClientRect().top < 0) table.scrollIntoView({ block: 'start' });
  }

  private navigate(query: ListQuery, page: ListPage): void {
    const queryParams = { ...toQueryParams(query), ...toPageParams(page, PAGE_SIZES) };
    const current = { ...toQueryParams(this.query()), ...toPageParams(this.page(), PAGE_SIZES) };
    if (JSON.stringify(queryParams) === JSON.stringify(current)) return;
    // replaceUrl: typing in the search box or paging must not fill the browser history.
    void this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl: true });
  }

  protected openManage(): void {
    this.restoreManageFocus = rememberFocus();
    this.managing.set(true);
  }

  /** Colors and tags changed in the dialog show on the rows once it is closed. */
  protected setManaging(open: boolean): void {
    this.managing.set(open);
    if (!open) this.list.reload();
  }

  /** PrimeNG's dialog does not hand focus back; the button that opened it gets it. */
  protected manageClosed(): void {
    this.restoreManageFocus?.();
    this.restoreManageFocus = null;
  }

  protected confirmDelete(item: TranscriptSummary): void {
    const restoreFocus = rememberFocus();
    this.confirm.confirm({
      header: 'Döküm silinsin mi?',
      message: `"${item.name}" ve ses kaydı kalıcı olarak silinecek.`,
      icon: 'pi pi-trash',
      acceptLabel: 'Sil',
      rejectLabel: 'Vazgeç',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: async () => {
        this.deleting.update((ids) => [...ids, item.id]);
        try {
          await lastValueFrom(this.api.delete(item.id));
        } catch {
          this.deleting.update((ids) => ids.filter((id) => id !== item.id));
          this.messages.add({ severity: 'error', summary: 'Silinemedi', detail: 'Döküm silinemedi; işleniyor olabilir.' });
          // The button is off while it is busy: it can take focus once it is drawn as on again.
          afterNextRender(() => restoreFocus(), { injector: this.injector });
          return;
        }
        if (this.drawerId() === item.id) {
          this.drawerPushed = false;
          this.setDrawer(null, true);
        } else {
          // Gone at once, not when the list has been fetched again: its button is not to be pressed a second time meanwhile.
          this.list.update((items) => items?.filter((t) => t.id !== item.id));
        }
        this.deleting.update((ids) => ids.filter((id) => id !== item.id));
        this.list.reload();
        // Its row, and the button that had focus, are going away: "Tümünü seç" heads the same table.
        this.focusSelectAll();
      },
      reject: () => restoreFocus(),
    });
  }

  /**
   * A click on the row opens its drawer, unless it was meant for a control in the row (checkbox, color, open, delete)
   * or it ends a text selection. The note icon is not a control: a click on it is a row click.
   */
  protected openRow(event: MouseEvent, id: string): void {
    if (event.target instanceof Element && event.target.closest(ROW_CONTROLS)) return;
    const selection = document.getSelection();
    if (selection && !selection.isCollapsed && selection.toString().trim()) return;
    this.openDrawer(id);
  }

  /** Enter on the row itself; Enter on a control inside it is that control's. */
  protected openRowFromKeyboard(event: Event, id: string): void {
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    this.openDrawer(id);
  }

  /** The recording's own page, straight from its row. */
  protected openPage(id: string): void {
    void this.router.navigate(['/t', id]);
  }

  /** Opening is a history entry of its own: Back closes the drawer. */
  private openDrawer(id: string): void {
    this.drawerPushed = true;
    this.setDrawer(id, false);
  }

  /** Back to the list as it was; focus goes to the row the drawer was opened from. */
  protected closeDrawer(): void {
    const id = this.drawerId();
    if (this.drawerPushed) {
      this.drawerPushed = false;
      this.location.back();
    } else {
      // Opened from a reload or a shared link: there is no list entry behind it to go back to.
      this.setDrawer(null, true);
    }
    if (id) afterNextRender(() => this.rowElement(id)?.focus(), { injector: this.injector });
  }

  private setDrawer(id: string | null, replaceUrl: boolean): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { [DRAWER_KEY]: id }, queryParamsHandling: 'merge', replaceUrl });
  }

  private rowElement(id: string): HTMLElement | null {
    const host: HTMLElement | undefined = this.table()?.el.nativeElement;
    return Array.from(host?.querySelectorAll<HTMLElement>('tr[data-id]') ?? []).find((row) => row.dataset['id'] === id) ?? null;
  }

  /** What was saved (in the drawer, or on a recording page), shown on its row at once: nothing is fetched. */
  private patchRow({ id, ...organization }: { id: string } & OrganizationUpdate): void {
    this.list.update((items) => items?.map((t) => (t.id === id ? { ...t, ...organization } : t)));
  }

  /** "Yenile": fetch the list again and show it as it comes. */
  protected refresh(): void {
    this.refreshing.set(true);
    this.list.reload();
  }

  protected toggleRow(id: string, shift: boolean): void {
    this.selection.toggle(id, { range: shift, ordered: this.shownIds() });
  }

  /** Selects the filtered recordings, or unselects them when they all are; the hidden ones are not touched. */
  protected toggleAll(): void {
    this.selection.setAll(this.shownIds(), this.allState() !== 'all');
  }

  /** Focus goes to "Tümünü seç": the bar, where it was, is gone. */
  protected clearSelection(): void {
    this.selection.clear();
    this.focusSelectAll();
  }

  /** Escape lets go of the selection, unless it belongs to something else: the open drawer, a menu or dialog, or a text field. */
  protected onEscape(event: Event): void {
    if (!this.selectedItems().length) return;
    // The drawer closes first; this runs before it is gone from the address.
    if (this.drawerId() !== null) return;
    if (event.target instanceof Element && event.target.closest('input:not([type="checkbox"], [role="combobox"]), textarea, select, [contenteditable]')) return;
    // This runs before the menu's own handler closes it, so an open one is still in the page.
    if (hasOpenOverlay()) return;
    // Focus may be in the bar, which goes away with the selection.
    this.clearSelection();
  }

  protected toggleColor(id: string, event: Event): void {
    this.colorId.set(id);
    this.colorMenu().toggle(event);
  }

  protected pickColor(colorId: string | null): void {
    const target = this.colorTarget();
    if (target) void this.setColor([target.id], colorId);
  }

  /**
   * Gives these recordings the color (null removes it) with one request, then offers to undo it.
   * Recordings that already have it are left out. Also used by the bulk bar, which passes what it shows as busy meanwhile.
   */
  protected async setColor(ids: string[], colorId: string | null, busy: BulkBusy | null = null): Promise<void> {
    const byId = new Map(this.items().map((t) => [t.id, t]));
    const before = new Map<string, string | null>();
    for (const id of new Set(ids)) {
      const item = byId.get(id);
      if (!item) continue;
      const previous = this.shownColorId(item);
      if (previous !== colorId) before.set(id, previous);
    }
    if (!before.size) return;

    const updated = await this.organize(this.colorRequest([...before.keys()], colorId), 'Renk değiştirilemedi.', busy);
    if (!updated?.length) return;

    const name = colorId === null ? null : this.catalogStore.colorById(colorId)?.name;
    const message = name == null ? `${updated.length} kayıtta renk kaldırıldı` : `${updated.length} kayıtta renk ‘${name}’ oldu`;
    const restore = new Map(updated.map((id) => [id, before.get(id) ?? null]));
    this.offerUndo(message, () => this.restoreColors(restore));
  }

  /** Adds the tag to the selected recordings that lack it, or removes it from those that have it, with one request. */
  protected async changeTag(tagId: string, add: boolean): Promise<void> {
    const tag = this.catalogStore.tagById(tagId);
    const ids = this.selectedItems()
      .filter((t) => t.tagIds.includes(tagId) !== add)
      .map((t) => t.id);
    if (!tag || !ids.length || this.tagging) return;

    this.tagging = true;
    let updated: string[] | null;
    try {
      updated = await this.organize(this.tagRequest(ids, tagId, add), 'Etiket değiştirilemedi.', 'tag');
    } finally {
      this.tagging = false;
    }
    if (!updated?.length) return;

    const message = add ? `${updated.length} kayda ‘${tag.name}’ etiketi eklendi` : `${updated.length} kayıttan ‘${tag.name}’ etiketi çıkarıldı`;
    // Only what was changed goes back; the rest was never different.
    this.offerUndo(message, () => this.restoreTags(updated, tagId, !add));
  }

  /** The name was typed in the tag menu: create it, then add it to the selection. */
  protected async createTag(name: string): Promise<void> {
    // "Etiket" is busy from the creating on, through adding the new tag to the selection (changeTag, which keeps it busy itself).
    this.bulkBusy.set('tag');
    try {
      let tag: OrganizerTag;
      try {
        tag = await this.catalogStore.createTag(name);
      } catch (error) {
        // A refusal arrives as a plain Error with the server's Turkish message; a failed refresh after the tag was created
        // arrives as the raw HTTP error. The tag exists then, so saying it could not be created would be wrong.
        const refused = error instanceof Error && !(error instanceof HttpErrorResponse);
        this.messages.add(
          refused
            ? { severity: 'error', summary: 'Etiket oluşturulamadı', detail: error.message }
            : { severity: 'warn', summary: 'Etiket oluşturuldu', detail: 'Etiket oluşturuldu, ancak liste yenilenemedi.' },
        );
        return;
      }
      await this.changeTag(tag.id, true);
    } finally {
      this.bulkBusy.set(null);
    }
  }

  protected confirmBulkDelete(): void {
    const ids = this.selectedIds();
    if (!ids.length) return;
    const restoreFocus = rememberFocus();
    this.confirm.confirm({
      header: 'Kayıtlar silinsin mi?',
      message: `${ids.length} kayıt ve ses dosyaları kalıcı olarak silinecek.`,
      icon: 'pi pi-trash',
      acceptLabel: 'Sil',
      rejectLabel: 'Vazgeç',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => this.deleteAll(ids, restoreFocus),
      reject: () => restoreFocus(),
    });
  }

  private async deleteAll(ids: string[], restoreFocus: () => void): Promise<void> {
    let result: BulkDeleteResult;
    this.bulkBusy.set('delete');
    try {
      result = await lastValueFrom(this.api.bulkDelete(ids));
    } catch {
      this.bulkBusy.set(null);
      this.messages.add({ severity: 'error', summary: 'Silinemedi', detail: 'Kayıtlar silinemedi; işleniyor olabilir.' });
      // "Sil" is off while it is busy: it can take focus once it is drawn as on again.
      afterNextRender(() => restoreFocus(), { injector: this.injector });
      return;
    }
    this.bulkBusy.set(null);
    // Deleting is the one action that ends the selection; the ones that were skipped are not left selected either.
    // The bar goes with it, so focus moves to "Tümünü seç".
    this.clearSelection();
    this.list.reload();
    this.reportLeftovers('Bazı kayıtlar silinmedi', result, 'silinemedi');
  }

  private focusSelectAll(): void {
    const host: HTMLElement | undefined = this.table()?.el.nativeElement;
    host?.querySelector<HTMLInputElement>('[data-select-all] input')?.focus();
  }

  /**
   * Sends one organize request, reloads the list and reports what was not applied.
   * Resolves with the updated ids, or null when the request itself failed.
   */
  private async organize(request: BulkOrganizeRequest, failure: string, busy: BulkBusy | null): Promise<string[] | null> {
    let result: BulkOrganizeResult;
    this.bulkBusy.set(busy);
    try {
      result = await lastValueFrom(this.api.bulkOrganize(request));
    } catch {
      this.messages.add({ severity: 'error', summary: failure });
      return null;
    } finally {
      this.bulkBusy.set(null);
    }
    this.list.reload();
    this.reportLeftovers('Bazı kayıtlar değişmedi', result, 'değiştirilemedi');
    return result.updated;
  }

  /** What a bulk request left alone, said once per kind. `failedVerb` completes "şu an kullanımda olduğu için …". */
  private reportLeftovers(summary: string, result: { notFound: string[]; failed: string[]; skipped?: string[] }, failedVerb: string): void {
    const warn = (detail: string) => this.messages.add({ severity: 'warn', summary, detail });
    if (result.notFound.length) warn(`${result.notFound.length} kayıt bulunamadı; değişiklik uygulanmadı.`);
    if (result.skipped?.length) warn(`${result.skipped.length} kayıt işlendiği için silinmedi.`);
    if (result.failed.length) warn(`${result.failed.length} kayıt şu an kullanımda olduğu için ${failedVerb}; tekrar deneyin.`);
  }

  private offerUndo(message: string, undo: () => Promise<void>): void {
    if (!this.destroyed) this.undo.offer(message, undo);
  }

  /** A color that was deleted is shown as no color, so that is also what an undo has to restore. */
  private shownColorId(item: TranscriptSummary): string | null {
    return item.colorId !== null && this.catalogStore.colorById(item.colorId) ? item.colorId : null;
  }

  /** One request per previous color, however many recordings share it. */
  private async restoreColors(previous: Map<string, string | null>): Promise<void> {
    const groups = new Map<string | null, string[]>();
    for (const [id, colorId] of previous) groups.set(colorId, [...(groups.get(colorId) ?? []), id]);
    try {
      await Promise.all([...groups].map(([colorId, ids]) => lastValueFrom(this.api.bulkOrganize(this.colorRequest(ids, colorId)))));
    } catch {
      this.messages.add({ severity: 'error', summary: 'Geri alınamadı.' });
    }
    this.list.reload();
  }

  private async restoreTags(ids: string[], tagId: string, add: boolean): Promise<void> {
    try {
      await lastValueFrom(this.api.bulkOrganize(this.tagRequest(ids, tagId, add)));
    } catch {
      this.messages.add({ severity: 'error', summary: 'Geri alınamadı.' });
    }
    this.list.reload();
  }

  private colorRequest(ids: string[], colorId: string | null): BulkOrganizeRequest {
    return { ids, setColor: true, colorId, addTagIds: [], removeTagIds: [] };
  }

  private tagRequest(ids: string[], tagId: string, add: boolean): BulkOrganizeRequest {
    return { ids, setColor: false, colorId: null, addTagIds: add ? [tagId] : [], removeTagIds: add ? [] : [tagId] };
  }

  private filterPt(column: string, picked: number) {
    const name = picked ? `${column} filtresi, ${picked} seçili` : `${column} filtresi`;
    return {
      pcColumnFilterButton: { root: { 'aria-label': name } },
      // The menu is one card: the list inside it draws no border or background of its own, and the list's own 4 px is the only padding.
      filterOverlay: { 'aria-label': `${column} filtresi`, class: 'p-0!' },
      // Both of its buttons (clear, apply) are off, which leaves the bar empty but padded: a blank strip under the last option.
      filterButtonBar: { class: 'hidden!' },
      // The rule is a column with a gap, and its second item (the remove-rule button, off here) is empty: the gap is the strip below the last option.
      filterRule: { class: 'gap-0' },
    };
  }
}
