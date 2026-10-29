import { Component, computed, effect, inject } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { isInProgress, TranscriptSummary } from '@core/api/models';
import { TranscriptsApi } from '@core/api/transcripts-api';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { ConfirmationService, MessageService } from 'primeng/api';
import { lastValueFrom } from 'rxjs';
import { FilterBar } from './filter-bar';
import { HistoryRow } from './history-row';
import { applyQuery, EMPTY_QUERY, isFiltered, ListQuery, parseQuery, toQueryParams } from './list-query';

const POLL_MS = 2000;
const ERROR_RETRY_MS = 5000;

@Component({
  selector: 'app-history-list',
  imports: [FilterBar, HistoryRow],
  host: { class: 'block' },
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
        <app-filter-bar [query]="query()" (queryChange)="setQuery($event)" [items]="items()" />

        @if (!shown().length) {
          <div class="rounded-2xl border border-surface-800 px-6 py-10 text-center">
            <p class="text-surface-400">Bu filtreyle kayıt yok</p>
            <button type="button" class="mt-3 rounded text-sm text-primary underline underline-offset-4" (click)="clearFilters()">Filtreleri temizle</button>
          </div>
        } @else {
          @if (filtered()) {
            <p class="mb-2 flex flex-wrap items-baseline gap-x-3 font-mono text-xs text-surface-400">
              <span aria-live="polite">{{ items().length }} kayıttan {{ shown().length }} tanesi gösteriliyor</span>
              <button type="button" class="rounded text-primary underline underline-offset-4" (click)="clearFilters()">Filtreleri temizle</button>
            </p>
          }
          <ul class="divide-y divide-surface-800 overflow-hidden rounded-2xl border border-surface-800 bg-surface-900/40">
            @for (item of shown(); track item.id) {
              <li app-history-row [item]="item" (remove)="confirmDelete(item)"></li>
            }
          </ul>
        }
      }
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
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });

  protected readonly list = rxResource({ stream: () => this.api.list() });
  protected readonly items = computed<TranscriptSummary[]>(() => (this.list.hasValue() ? this.list.value() : []));

  /** Filter, search and sort come from the URL, so a reload or a shared link shows the same list. */
  protected readonly query = computed(() => parseQuery(this.params()));
  protected readonly shown = computed(() => applyQuery(this.items(), this.query(), this.catalogStore.catalog()));
  protected readonly filtered = computed(() => isFiltered(this.query(), this.catalogStore.catalog()));

  constructor() {
    // The list still works without colors and tags, so a failed load is not an error here; the catalog is empty until it succeeds.
    this.catalogStore.load().catch(() => undefined);

    // Keep refreshing only while something is still being processed.
    effect(onCleanup => {
      // Also retry after an error, e.g. while the backend restarts.
      const failed = !!this.list.error();
      if (!failed && !this.items().some(t => isInProgress(t.status))) return;
      const handle = setTimeout(() => this.list.reload(), failed ? ERROR_RETRY_MS : POLL_MS);
      onCleanup(() => clearTimeout(handle));
    });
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
}
