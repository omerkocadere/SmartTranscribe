import { Component, DestroyRef, inject, signal } from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  NavigationStart,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { TranscriptsApi } from '@core/api/transcripts-api';
import { ConfirmDialog } from 'primeng/confirmdialog';
import { ProgressBar } from 'primeng/progressbar';
import { Toast } from 'primeng/toast';

/** A page change shorter than this shows no bar at all: a flash of one is worse than none. */
const PROGRESS_DELAY_MS = 150;

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ProgressBar, Toast, ConfirmDialog],
  template: `
    <!-- A thin bar across the top while a page is on its way (its code, if it is loaded on demand, included). Above every overlay. -->
    @if (navigating()) {
      <p-progressbar class="fixed inset-x-0 top-0 z-[2000] block h-1" mode="indeterminate" aria-label="Sayfa yükleniyor" />
    }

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
  // The dialog's close (x) button is icon-only and PrimeNG's confirm dialog gives it no name (axe: button-name): it is named here.
  protected readonly confirmPt = { host: { role: null }, pcCloseButton: { root: { 'aria-label': 'Kapat' } } };

  /** A page change has been on its way for longer than `PROGRESS_DELAY_MS`: from its start to its end, cancel or failure. */
  protected readonly navigating = signal(false);

  constructor() {
    // The change in flight: the bar belongs to it, and only its own end takes the bar away (a newer change cancels it, in either order).
    let current: number | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearTimeout(timer);
      timer = undefined;
      current = null;
      this.navigating.set(false);
    };
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));

    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event instanceof NavigationStart) {
          current = event.id;
          // One that follows another already shown keeps the bar; otherwise the bar waits a moment.
          if (!this.navigating() && timer === undefined) {
            timer = setTimeout(() => {
              timer = undefined;
              this.navigating.set(true);
            }, PROGRESS_DELAY_MS);
          }
        } else if (
          (event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError || event instanceof NavigationSkipped) &&
          event.id === current
        ) {
          stop();
        }
      });
  }
}
