import { Component, computed, DestroyRef, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { BulkDeleteResult, BulkOrganizeRequest, BulkOrganizeResult, isInProgress, OrganizerTag, TranscriptSummary } from '@core/api/models';
import { TranscriptsApi } from '@core/api/transcripts-api';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { UndoService } from '@core/organizer/undo';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { lastValueFrom } from 'rxjs';
import { ManageDialog } from '../organizer/manage-dialog';
import { BulkBar } from './bulk-bar';
import { FilterBar } from './filter-bar';
import { HistoryRow } from './history-row';
import { applyQuery, EMPTY_QUERY, isFiltered, ListQuery, parseQuery, toQueryParams } from './list-query';
import { Selection } from './selection';

const POLL_MS = 2000;
const ERROR_RETRY_MS = 5000;

@Component({
  selector: 'app-history-list',
  imports: [FilterBar, HistoryRow, BulkBar, ManageDialog, Button, Checkbox, FormsModule],
  host: {
    class: 'block',
    // Room under the last row for the bulk bar, which is stuck to the bottom of the screen.
    '[class.pb-24]': 'selectedItems().length > 0',
    '(document:keydown.escape)': 'onEscape($event)',
  },
  template: `
    <section aria-labelledby="history-title">
      <div class="mb-4 flex items-baseline justify-between">
        <h2 id="history-title" class="font-display text-3xl text-surface-0">Geçmiş dökümler</h2>
        @if (items().length && !filtered()) {
          <span class="font-mono text-xs text-surface-400">{{ items().length }} kayıt</span>
        }
      </div>

      @if (list.isLoading() && !list.hasValue()) {
        <p class="text-sm text-surface-500">Yükleniyor…</p>
      } @else if (list.error()) {
        <p class="text-sm text-red-300">Liste alınamadı. Uygulama çalışıyor mu?</p>
      } @else if (!items().length) {
        <p class="rounded-2xl border border-surface-800 px-6 py-10 text-center text-surface-400">Henüz döküm yok. İlk kaydını yukarı bırak.</p>
      } @else {
        <app-filter-bar [query]="query()" (queryChange)="setQuery($event)" [items]="items()" (manage)="setManaging(true)" />

        @if (!shown().length) {
          <div class="rounded-2xl border border-surface-800 px-6 py-10 text-center">
            <p class="text-surface-400">Bu filtreyle kayıt yok</p>
            <p-button class="mt-3 block" label="Filtreleri temizle" size="small" link (onClick)="clearFilters()" />
          </div>
        } @else {
          @if (filtered()) {
            <p class="mb-2 flex flex-wrap items-baseline gap-x-3 font-mono text-xs text-surface-400">
              <span aria-live="polite">{{ items().length }} kayıttan {{ shown().length }} tanesi gösteriliyor</span>
              <p-button label="Filtreleri temizle" size="small" link (onClick)="clearFilters()" />
            </p>
          }
          <label class="mb-2 flex w-fit cursor-pointer items-center gap-3 pl-5 text-sm text-surface-300">
            <p-checkbox
              data-select-all
              [binary]="true"
              [ngModel]="allState() === 'all'"
              [indeterminate]="allState() === 'some'"
              [pt]="selectAllPt()"
              (onChange)="toggleAll()"
            />
            Tümünü seç
          </label>
          <ul class="divide-y divide-surface-800 overflow-hidden rounded-2xl border border-surface-800 bg-surface-900/40">
            @for (item of shown(); track item.id) {
              <li
                app-history-row
                [item]="item"
                [selected]="selection.ids().has(item.id)"
                [selectionVisible]="selectedItems().length > 0"
                (toggle)="toggleRow(item.id, $event.shift)"
                (remove)="confirmDelete(item)"
                (colorChange)="setColor([item.id], $event)"
              ></li>
            }
          </ul>
        }
      }

      <!-- Always in the page, so a change of the count is announced. -->
      <p class="sr-only" role="status">{{ selectedItems().length ? selectedItems().length + ' kayıt seçili' : '' }}</p>
      @if (selectedItems().length) {
        <app-bulk-bar
          [items]="selectedItems()"
          [hiddenCount]="hiddenCount()"
          (colorChange)="setColor(selectedIds(), $event)"
          (tagAdd)="changeTag($event, true)"
          (tagRemove)="changeTag($event, false)"
          (tagCreate)="createTag($event)"
          (remove)="confirmBulkDelete()"
          (clear)="clearSelection()"
        />
      }

      <app-manage-dialog [visible]="managing()" (visibleChange)="setManaging($event)" />
    </section>
  `,
})
export class HistoryList {
  private readonly api = inject(TranscriptsApi);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly catalogStore = inject(OrganizerCatalogStore);
  private readonly undo = inject(UndoService);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });

  protected readonly list = rxResource({ stream: () => this.api.list() });
  protected readonly items = computed<TranscriptSummary[]>(() => (this.list.hasValue() ? this.list.value() : []));

  /** Filter, search and sort come from the URL, so a reload or a shared link shows the same list. */
  protected readonly query = computed(() => parseQuery(this.params()));
  protected readonly shown = computed(() => applyQuery(this.items(), this.query(), this.catalogStore.catalog()));
  protected readonly filtered = computed(() => isFiltered(this.query(), this.catalogStore.catalog()));

  protected readonly selection = new Selection();
  /** Every selected recording that is in the list, hidden by the filter or not: the bulk actions apply to all of them. */
  protected readonly selectedItems = computed(() => {
    const ids = this.selection.ids();
    return this.items().filter((t) => ids.has(t.id));
  });
  protected readonly selectedIds = computed(() => this.selectedItems().map((t) => t.id));
  private readonly shownIds = computed(() => this.shown().map((t) => t.id));
  protected readonly allState = computed(() => this.selection.state(this.shownIds()));
  protected readonly hiddenCount = computed(() => {
    const visible = new Set(this.shownIds());
    return this.selectedItems().filter((t) => !visible.has(t.id)).length;
  });
  /** The manage dialog is open. */
  protected readonly managing = signal(false);
  private readonly selectAllBox = viewChild(Checkbox);
  /** PrimeNG draws the dash itself; the input's own `indeterminate` is what tells assistive technology it is "mixed". */
  protected readonly selectAllPt = computed(() => ({ input: { indeterminate: this.allState() === 'some' } }));

  /** A bulk request that comes back after the list was left must not offer an undo of a page that is gone. */
  private destroyed = false;
  /** A tag change is on its way: the menu still shows the old state, so another click on it would mean the wrong thing. */
  private tagging = false;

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
    effect(onCleanup => {
      // Also retry after an error, e.g. while the backend restarts.
      const failed = !!this.list.error();
      if (!failed && !this.items().some(t => isInProgress(t.status))) return;
      const handle = setTimeout(() => this.list.reload(), failed ? ERROR_RETRY_MS : POLL_MS);
      onCleanup(() => clearTimeout(handle));
    });
  }

  /** Colors and tags changed in the dialog show on the rows once it is closed. */
  protected setManaging(open: boolean): void {
    this.managing.set(open);
    if (!open) this.list.reload();
  }

  protected setQuery(query: ListQuery): void {
    // replaceUrl: typing in the search box must not fill the browser history.
    void this.router.navigate([], { relativeTo: this.route, queryParams: toQueryParams(query), replaceUrl: true });
  }

  /** Clears filters and search; the chosen sort stays. */
  protected clearFilters(): void {
    this.setQuery({ ...EMPTY_QUERY, sort: this.query().sort });
  }

  protected confirmDelete(item: TranscriptSummary): void {
    this.confirm.confirm({
      header: 'Döküm silinsin mi?',
      message: `"${item.name}" ve ses kaydı kalıcı olarak silinecek.`,
      icon: 'pi pi-trash',
      acceptLabel: 'Sil',
      rejectLabel: 'Vazgeç',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: async () => {
        try {
          await lastValueFrom(this.api.delete(item.id));
          this.list.reload();
        } catch {
          this.messages.add({ severity: 'error', summary: 'Silinemedi', detail: 'Döküm silinemedi; işleniyor olabilir.' });
        }
      },
    });
  }

  protected toggleRow(id: string, shift: boolean): void {
    this.selection.toggle(id, { range: shift, ordered: this.shownIds() });
  }

  /** Selects the filtered recordings, or unselects them when they all are; the hidden ones are not touched. */
  protected toggleAll(): void {
    this.selection.setAll(this.shownIds(), this.allState() !== 'all');
  }

  /** Focus goes to "select all": the bar, where it was, is gone. */
  protected clearSelection(): void {
    this.selection.clear();
    this.selectAllBox()?.focus();
  }

  /** Escape lets go of the selection, unless it belongs to something else: an open menu or dialog, or a text field. */
  protected onEscape(event: Event): void {
    if (!this.selectedItems().length) return;
    if (event.target instanceof Element && event.target.closest('input:not([type="checkbox"]), textarea, select, [contenteditable]')) return;
    // This runs before the menu's own handler closes it, so an open one is still in the page.
    if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
    // Focus may be in the bar, which goes away with the selection.
    this.clearSelection();
  }

  /**
   * Gives these recordings the color (null removes it) with one request, then offers to undo it.
   * Recordings that already have it are left out. Also used by the bulk bar.
   */
  protected async setColor(ids: string[], colorId: string | null): Promise<void> {
    const byId = new Map(this.items().map((t) => [t.id, t]));
    const before = new Map<string, string | null>();
    for (const id of new Set(ids)) {
      const item = byId.get(id);
      if (!item) continue;
      const previous = this.shownColorId(item);
      if (previous !== colorId) before.set(id, previous);
    }
    if (!before.size) return;

    const updated = await this.organize(this.colorRequest([...before.keys()], colorId), 'Renk değiştirilemedi.');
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
      updated = await this.organize(this.tagRequest(ids, tagId, add), 'Etiket değiştirilemedi.');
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
    let tag: OrganizerTag;
    try {
      tag = await this.catalogStore.createTag(name);
    } catch (error) {
      this.messages.add({ severity: 'error', summary: 'Etiket oluşturulamadı', detail: error instanceof Error ? error.message : undefined });
      return;
    }
    await this.changeTag(tag.id, true);
  }

  protected confirmBulkDelete(): void {
    const ids = this.selectedIds();
    if (!ids.length) return;
    this.confirm.confirm({
      header: 'Kayıtlar silinsin mi?',
      message: `${ids.length} kayıt ve ses dosyaları kalıcı olarak silinecek.`,
      icon: 'pi pi-trash',
      acceptLabel: 'Sil',
      rejectLabel: 'Vazgeç',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => this.deleteAll(ids),
    });
  }

  private async deleteAll(ids: string[]): Promise<void> {
    let result: BulkDeleteResult;
    try {
      result = await lastValueFrom(this.api.bulkDelete(ids));
    } catch {
      this.messages.add({ severity: 'error', summary: 'Silinemedi', detail: 'Kayıtlar silinemedi; işleniyor olabilir.' });
      return;
    }
    // Deleting is the one action that ends the selection; the ones that were skipped are not left selected either.
    this.clearSelection();
    this.list.reload();
    this.reportLeftovers('Bazı kayıtlar silinmedi', result, 'silinemedi');
  }

  /**
   * Sends one organize request, reloads the list and reports what was not applied.
   * Resolves with the updated ids, or null when the request itself failed.
   */
  private async organize(request: BulkOrganizeRequest, failure: string): Promise<string[] | null> {
    let result: BulkOrganizeResult;
    try {
      result = await lastValueFrom(this.api.bulkOrganize(request));
    } catch {
      this.messages.add({ severity: 'error', summary: failure });
      return null;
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
}
