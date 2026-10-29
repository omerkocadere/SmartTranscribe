import { Component, computed, input, output } from '@angular/core';
import { RetryMode } from '@core/api/models';
import { Button } from 'primeng/button';
import { Tooltip } from 'primeng/tooltip';

/** Splitting into 30-minute parts only makes sense for a recording longer than that. */
const CHUNK_THRESHOLD_SECONDS = 1800;

let nextId = 0;

/**
 * The two ways to retry a recording whose speaker separation failed or found one voice, each with a one-line
 * explanation under it. Shared by the failed-job panel (buttons) and the single-speaker warning (links).
 */
@Component({
  selector: 'app-retry-options',
  imports: [Button, Tooltip],
  host: { class: 'flex flex-wrap items-start gap-x-6 gap-y-3' },
  template: `
    @if (canChunk()) {
      <div class="flex max-w-64 flex-col items-start gap-1">
        <p-button
          label="30 dakikalık parçalarla tekrar dene"
          [icon]="links() ? undefined : 'pi pi-th-large'"
          [size]="links() ? 'small' : undefined"
          [link]="links()"
          [pTooltip]="links() ? chunkedHelp : undefined"
          tooltipPosition="bottom"
          tooltipEvent="both"
          [pt]="{ root: { 'aria-describedby': chunkedHelpId } }"
          (onClick)="retry.emit('chunked')"
        />
        <p [id]="chunkedHelpId" class="text-sm opacity-80" [class.sr-only]="links()">{{ chunkedHelp }}</p>
      </div>
    }
    <div class="flex max-w-64 flex-col items-start gap-1">
      <p-button
        label="Kişi ayrımı olmadan tekrar dene"
        [size]="links() ? 'small' : undefined"
        [link]="links()"
        [severity]="links() ? undefined : 'secondary'"
        [outlined]="!links()"
        [pTooltip]="links() ? plainHelp : undefined"
        tooltipPosition="bottom"
        tooltipEvent="both"
        [pt]="{ root: { 'aria-describedby': plainHelpId } }"
        (onClick)="retry.emit('noDiarization')"
      />
      <p [id]="plainHelpId" class="text-sm opacity-80" [class.sr-only]="links()">{{ plainHelp }}</p>
    </div>
  `,
})
export class RetryOptions {
  readonly durationSeconds = input.required<number | null>();
  /** `links` for the compact link buttons inside a warning. */
  readonly variant = input<'buttons' | 'links'>('buttons');
  readonly retry = output<RetryMode>();

  private readonly uid = `retry-${nextId++}`;
  protected readonly chunkedHelpId = `${this.uid}-chunked`;
  protected readonly plainHelpId = `${this.uid}-plain`;

  protected readonly chunkedHelp =
    'Kaydı 30 dakikalık parçalara bölüp kişi ayrımıyla yeniden döker. Uzun kayıtlarda kişi ayrımı başarısız olduğunda işe yarar.';
  protected readonly plainHelp = 'Kişileri ayırmadan yeniden döker; metin tek konuşmacı olarak gelir.';

  protected readonly links = computed(() => this.variant() === 'links');
  protected readonly canChunk = computed(() => {
    const seconds = this.durationSeconds();
    return seconds !== null && seconds > CHUNK_THRESHOLD_SECONDS;
  });
}
