import { Component } from '@angular/core';
import { UndoToast } from '@core/organizer/undo-toast';
import { HistoryList } from './history-list';
import { UploadPanel } from './upload-panel';

@Component({
  selector: 'app-home-page',
  imports: [UploadPanel, HistoryList, UndoToast],
  template: `
    <div class="pt-8 pb-10">
      <p class="mb-3 font-mono text-xs tracking-[0.2em] text-primary uppercase">Türkçe · konuşmacı ayrımlı · saat damgalı</p>
      <h1 class="font-display text-5xl leading-[1.05] text-surface-0 md:text-6xl">
        Konuşmaları <em class="text-primary">yazıya</em> dök.
      </h1>
      <p class="mt-4 max-w-xl text-surface-400">
        Telefon görüşmesi ya da toplantı kaydını bırak; kimin ne zaman ne dediğini okunabilir bir metin olarak al.
      </p>
    </div>

    <app-upload-panel />
    <app-history-list class="mt-14" />
    <app-undo-toast />
  `,
})
export class HomePage {}
