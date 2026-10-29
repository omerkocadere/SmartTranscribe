import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UndoToast } from '@core/organizer/undo-toast';
import { RecordingsTable } from '../recordings/recordings-table';
import { UploadPanel } from './upload-panel';

@Component({
  selector: 'app-home-page',
  imports: [RouterLink, UploadPanel, RecordingsTable, UndoToast],
  template: `
    <div class="pt-8 pb-10">
      <p class="mb-3 font-mono text-sm tracking-[0.2em] text-primary uppercase">Türkçe · konuşmacı ayrımlı · saat damgalı</p>
      <h1 class="font-display text-5xl leading-[1.05] text-surface-0 md:text-6xl">
        Konuşmaları <em class="text-primary">yazıya</em> dök.
      </h1>
      <p class="mt-4 max-w-xl text-surface-400">
        Telefon görüşmesi ya da toplantı kaydını bırak; kimin ne zaman ne dediğini okunabilir bir metin olarak al.
      </p>
    </div>

    <app-upload-panel />

    <section class="mt-14" aria-labelledby="history-title">
      <h2 id="history-title" class="mb-4 font-display text-3xl text-surface-0">Geçmiş dökümler</h2>
      <app-recordings-table [compact]="true" labelledBy="history-title" emptyText="Henüz döküm yok. İlk kaydını yukarı bırak." />
      <a routerLink="/kayitlar" class="mt-3 inline-flex items-center gap-2 text-sm text-primary no-underline hover:underline">
        Tüm kayıtlar <i class="pi pi-arrow-right text-sm" aria-hidden="true"></i>
      </a>
    </section>
    <app-undo-toast />
  `,
})
export class HomePage {}
