import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UndoToast } from '@core/organizer/undo-toast';
import { RecordingsTable } from './recordings-table';

/** Only the recordings and their filters, with room for a long list (10, 25 or 50 rows a page). */
@Component({
  selector: 'app-recordings-page',
  imports: [RouterLink, RecordingsTable, UndoToast],
  template: `
    <div class="mb-6 flex flex-wrap items-baseline justify-between gap-3 pt-4">
      <h1 id="recordings-title" class="font-display text-4xl text-surface-0">Kayıtlar</h1>
      <a routerLink="/" class="inline-flex items-center gap-2 text-sm text-surface-400 no-underline hover:text-primary">
        <i class="pi pi-arrow-left text-xs" aria-hidden="true"></i> Ana sayfa
      </a>
    </div>
    <app-recordings-table labelledBy="recordings-title" emptyText="Henüz döküm yok. Ana sayfadan bir kayıt yükleyebilirsin." />
    <app-undo-toast />
  `,
})
export class RecordingsPage {}
