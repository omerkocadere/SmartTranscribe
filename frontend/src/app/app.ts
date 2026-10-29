import { Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranscriptsApi } from '@core/api/transcripts-api';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { Toast } from 'primeng/toast';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Toast, ConfirmDialog],
  template: `
    <header class="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 pt-6 pb-4">
      <a routerLink="/" class="group flex items-center gap-3 no-underline" aria-label="SmartTranscribe ana sayfa">
        <span class="rec-dot" aria-hidden="true"></span>
        <span class="font-display text-2xl tracking-tight text-surface-0">SmartTranscribe</span>
      </a>
      <nav class="mr-auto" aria-label="Ana gezinti">
        <a
          routerLink="/kayitlar"
          routerLinkActive="text-primary!"
          ariaCurrentWhenActive="page"
          class="text-sm text-surface-300 no-underline hover:text-primary"
          >Kayıtlar</a
        >
      </nav>
      @if (health.hasValue()) {
        <span class="flex items-center gap-2 rounded-full border border-surface-800 px-3 py-1 text-sm text-surface-400">
          <span
            class="size-1.5 rounded-full"
            [class.bg-emerald-400]="health.value().azureConfigured"
            [class.bg-red-400]="!health.value().azureConfigured"
            aria-hidden="true"
          ></span>
          MAI-Transcribe-2 · {{ health.value().azureConfigured ? 'bağlı' : 'ayarlanmamış' }}
        </span>
      }
    </header>

    @if (health.hasValue() && !health.value().azureConfigured) {
      <div role="alert" class="mx-auto mb-4 max-w-7xl px-5">
        <div class="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <i class="pi pi-exclamation-triangle mr-2" aria-hidden="true"></i>
          Azure anahtarı ayarlanmamış. README'deki kurulum adımlarına bakın.
        </div>
      </div>
    }

    <main class="mx-auto max-w-7xl px-5 pb-24">
      <router-outlet />
    </main>

    <p-toast position="bottom-right" />
    <!-- Closed, PrimeNG leaves an empty dialog host with role="alertdialog" in the page; the pass-through takes the role off it
         (the open dialog's own container keeps it), so it is not an unnamed dialog to assistive technology. -->
    <p-confirmdialog [pt]="confirmPt" />
  `,
})
export class App {
  private readonly api = inject(TranscriptsApi);
  protected readonly health = rxResource({ stream: () => this.api.health() });
  protected readonly confirmPt = { host: { role: null } };
}
