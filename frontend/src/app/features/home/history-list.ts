import { DatePipe } from '@angular/common';
import { Component, effect, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { isInProgress, JobStatus, STATUS_LABELS, TranscriptSummary } from '@core/api/models';
import { TranscriptsApi } from '@core/api/transcripts-api';
import { formatClock } from '@core/format/time';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { Tag } from 'primeng/tag';
import { lastValueFrom } from 'rxjs';

type TagSeverity = 'success' | 'info' | 'warn' | 'danger' | 'secondary' | 'contrast';

const SEVERITY: Record<JobStatus, TagSeverity> = {
  queued: 'secondary',
  converting: 'info',
  transcribing: 'info',
  ready: 'success',
  failed: 'danger',
};

const POLL_MS = 2000;
const ERROR_RETRY_MS = 5000;

@Component({
  selector: 'app-history-list',
  imports: [RouterLink, DatePipe, Tag, Button],
  host: { class: 'block' },
  template: `
    <section aria-labelledby="history-title">
      <div class="mb-4 flex items-baseline justify-between">
        <h2 id="history-title" class="font-display text-3xl text-surface-0">Geçmiş dökümler</h2>
        @if (items().length) {
          <span class="font-mono text-xs text-surface-500">{{ items().length }} kayıt</span>
        }
      </div>

      @if (list.isLoading() && !list.hasValue()) {
        <p class="text-sm text-surface-500">Yükleniyor…</p>
      } @else if (list.error()) {
        <p class="text-sm text-red-300">Liste alınamadı. Uygulama çalışıyor mu?</p>
      } @else if (!items().length) {
        <p class="rounded-2xl border border-surface-800 px-6 py-10 text-center text-surface-400">Henüz döküm yok. İlk kaydını yukarı bırak.</p>
      } @else {
        <ul class="divide-y divide-surface-800 overflow-hidden rounded-2xl border border-surface-800 bg-surface-900/40">
          @for (item of items(); track item.id) {
            <li class="group flex items-center gap-4 px-4 py-3 transition-colors hover:bg-surface-800/40">
              <a [routerLink]="['/t', item.id]" class="flex min-w-0 flex-1 items-center gap-4 no-underline">
                <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-800 text-surface-300 group-hover:text-primary">
                  <i class="pi pi-file" aria-hidden="true"></i>
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate font-medium text-surface-0">{{ item.name }}</span>
                  <span class="block font-mono text-xs text-surface-500">
                    {{ item.createdAt | date: 'dd.MM.yyyy HH:mm' }}
                    @if (item.durationSeconds !== null) {
                      · {{ clock(item.durationSeconds) }}
                    }
                    @if (item.estimatedCostUsd !== null) {
                      · ~\${{ item.estimatedCostUsd.toFixed(4) }}
                    }
                  </span>
                </span>
                <p-tag [value]="statusText(item)" [severity]="severity[item.status]" [rounded]="true" />
              </a>
              <p-button
                icon="pi pi-trash"
                severity="secondary"
                [text]="true"
                [rounded]="true"
                [disabled]="inProgress(item)"
                [ariaLabel]="item.name + ' dökümünü sil'"
                (onClick)="confirmDelete(item)"
              />
            </li>
          }
        </ul>
      }
    </section>
  `,
})
export class HistoryList {
  private readonly api = inject(TranscriptsApi);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  protected readonly list = rxResource({ stream: () => this.api.list() });
  protected readonly severity = SEVERITY;

  protected items(): TranscriptSummary[] {
    return this.list.hasValue() ? this.list.value() : [];
  }

  constructor() {
    // Keep refreshing only while something is still being processed.
    effect(onCleanup => {
      // Also retry after an error, e.g. while the backend restarts.
      const failed = !!this.list.error();
      if (!failed && !this.items().some(t => isInProgress(t.status))) return;
      const handle = setTimeout(() => this.list.reload(), failed ? ERROR_RETRY_MS : POLL_MS);
      onCleanup(() => clearTimeout(handle));
    });
  }

  protected clock(seconds: number): string {
    return formatClock(seconds * 1000);
  }

  protected inProgress(item: TranscriptSummary): boolean {
    return isInProgress(item.status);
  }

  protected statusText(item: TranscriptSummary): string {
    const label = STATUS_LABELS[item.status];
    return item.status === 'transcribing' && item.partsTotal > 1 ? `${label} ${item.partsDone}/${item.partsTotal}` : label;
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
