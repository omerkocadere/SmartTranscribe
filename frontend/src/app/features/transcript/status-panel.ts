import { Component, computed, input, output } from '@angular/core';
import { JobStatus, RetryMode, STATUS_LABELS, TranscriptDetail } from '@core/api/models';
import { Button } from 'primeng/button';

const STEPS: JobStatus[] = ['queued', 'converting', 'transcribing', 'ready'];

/** Progress while a job runs, and the error with the matching retry buttons when it failed. */
@Component({
  selector: 'app-status-panel',
  imports: [Button],
  host: { class: 'block' },
  template: `
    @let d = detail();
    @if (d.status === 'failed') {
      <div role="alert" class="rounded-2xl border border-red-500/30 bg-red-500/10 p-5">
        <p class="flex items-start gap-3 text-red-100">
          <i class="pi pi-times-circle mt-0.5 text-red-300" aria-hidden="true"></i>
          <span>{{ d.errorMessage }}</span>
        </p>
        <div class="mt-4 flex flex-wrap gap-2">
          @switch (d.failureKind) {
            @case ('diarizationFailed') {
              <p-button label="30 dakikalık parçalarla tekrar dene" icon="pi pi-th-large" (onClick)="retry.emit('chunked')" />
              <p-button label="Kişi ayrımı olmadan tekrar dene" severity="secondary" [outlined]="true" (onClick)="retry.emit('noDiarization')" />
            }
            @case ('conversion') {
              <span class="text-sm text-red-200/80">Dosyayı yeniden yükleyin.</span>
            }
            @default {
              <p-button label="Tekrar dene" icon="pi pi-refresh" (onClick)="retry.emit('same')" />
            }
          }
        </div>
      </div>
    } @else if (d.status !== 'ready') {
      <div class="rounded-2xl border border-surface-800 bg-surface-900/60 p-6" aria-live="polite">
        <ol class="grid gap-3 sm:grid-cols-4">
          @for (step of steps; track step; let i = $index) {
            <li class="flex items-center gap-3">
              <span
                class="grid size-7 shrink-0 place-items-center rounded-full border text-xs"
                [class.border-primary]="i <= currentIndex()"
                [class.text-primary]="i <= currentIndex()"
                [class.border-surface-700]="i > currentIndex()"
                [class.text-surface-500]="i > currentIndex()"
              >
                @if (i < currentIndex()) {
                  <i class="pi pi-check text-[0.65rem]" aria-hidden="true"></i>
                } @else if (i === currentIndex()) {
                  <span class="rec-dot !size-2" aria-hidden="true"></span>
                } @else {
                  {{ i + 1 }}
                }
              </span>
              <span class="text-sm" [class.text-surface-0]="i === currentIndex()" [class.text-surface-500]="i !== currentIndex()">
                {{ labels[step] }}
                @if (step === 'transcribing' && d.status === 'transcribing' && d.partsTotal > 1) {
                  <span class="font-mono text-xs text-primary">{{ d.partsDone }}/{{ d.partsTotal }}</span>
                }
              </span>
            </li>
          }
        </ol>
        <p class="mt-4 text-sm text-surface-500">Sayfadan ayrılabilirsin; işlem arka planda sürer.</p>
      </div>
    }
  `,
})
export class StatusPanel {
  readonly detail = input.required<TranscriptDetail>();
  readonly retry = output<RetryMode>();

  protected readonly steps = STEPS;
  protected readonly labels = STATUS_LABELS;
  protected readonly currentIndex = computed(() => STEPS.indexOf(this.detail().status));
}
