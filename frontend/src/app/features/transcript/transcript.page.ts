import { DatePipe } from '@angular/common';
import { Component, effect, inject, input, OnInit, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ExportFormat } from '@core/api/models';
import { TranscriptsApi } from '@core/api/transcripts-api';
import { formatClock } from '@core/format/time';
import { Message } from 'primeng/message';
import { AudioBar } from './audio-bar';
import { BlockItem } from './block-item';
import { speakerColor } from './speaker-colors';
import { StatusPanel } from './status-panel';
import { TranscriptState } from './transcript-state';

const MANUAL_SCROLL_GRACE_MS = 3000;

@Component({
  selector: 'app-transcript-page',
  imports: [RouterLink, DatePipe, Message, AudioBar, BlockItem, StatusPanel],
  providers: [TranscriptState],
  host: {
    '(window:wheel)': 'lastManualScroll = now()',
    '(window:touchmove)': 'lastManualScroll = now()',
  },
  template: `
    <a routerLink="/" class="mb-6 inline-flex items-center gap-2 text-sm text-surface-400 no-underline hover:text-primary">
      <i class="pi pi-arrow-left text-xs" aria-hidden="true"></i> Dökümler
    </a>

    @if (state.loadError() && !state.detail()) {
      <p class="rounded-2xl border border-surface-800 p-8 text-center text-surface-400">Döküm bulunamadı ya da sunucuya ulaşılamadı.</p>
    }

    @if (state.detail(); as d) {
      <header class="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div class="min-w-0">
          <h1 class="truncate font-display text-4xl text-surface-0 md:text-5xl">{{ d.name }}</h1>
          <p class="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-surface-500">
            <span>{{ d.createdAt | date: 'dd.MM.yyyy HH:mm' }}</span>
            @if (d.durationSeconds !== null) {
              <span>· {{ clock(d.durationSeconds * 1000) }}</span>
            }
            @if (d.estimatedCostUsd !== null) {
              <span>· tahmini ~\${{ d.estimatedCostUsd.toFixed(4) }}</span>
            }
            <span>· kişi ayrımı {{ d.settings.diarization ? 'açık' : 'kapalı' }}</span>
            <span>· {{ d.settings.style === 'clean' ? 'temiz metin' : 'birebir metin' }}</span>
          </p>
        </div>

        @if (d.status === 'ready') {
          <nav aria-label="Dışa aktar" class="flex items-center gap-1 rounded-xl border border-surface-800 bg-surface-900/60 p-1">
            <span class="px-2 text-xs text-surface-500">İndir</span>
            @for (f of formats; track f.value) {
              <a
                class="rounded-lg px-3 py-1.5 text-sm font-medium text-surface-200 no-underline hover:bg-surface-800 hover:text-primary"
                [href]="exportUrl(f.value)"
                download
              >{{ f.label }}</a>
            }
          </nav>
        }
      </header>

      <app-status-panel [detail]="d" (retry)="state.retry($event)" class="mb-6" />

      @if (d.status === 'ready' && d.document) {
        @for (w of d.document.warnings; track w.code) {
          <p-message [severity]="w.code === 'singleSpeaker' ? 'warn' : 'info'" styleClass="mb-4">
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span>{{ w.message }}</span>
              @if (w.code === 'singleSpeaker') {
                <button type="button" class="text-sm font-medium underline underline-offset-4" (click)="state.retry('chunked')">30 dakikalık parçalarla tekrar dene</button>
                <button type="button" class="text-sm font-medium underline underline-offset-4" (click)="state.retry('noDiarization')">Kişi ayrımı olmadan tekrar dene</button>
              }
            </div>
          </p-message>
        }

        @if (d.audioUrl) {
          <app-audio-bar class="sticky top-3 z-10 mb-6" [src]="d.audioUrl" (timeChange)="state.setCurrentTime($event)" />
        }

        @if (state.blocks().length) {
          <article aria-label="Döküm metni" class="flex flex-col gap-1">
            @for (block of state.blocks(); track block.id) {
              <app-block-item
                [block]="block"
                [name]="state.nameOf(block.speakerKey)"
                [color]="colorOf(block.speakerKey)"
                [active]="block.id === state.activeBlockId()"
                (seek)="audioBar()?.seek($event)"
              />
            }
          </article>
        } @else {
          <p class="rounded-2xl border border-surface-800 p-8 text-center text-surface-400">Kayıtta konuşma bulunamadı.</p>
        }
      }
    }
  `,
})
export class TranscriptPage implements OnInit {
  readonly id = input.required<string>();

  protected readonly state = inject(TranscriptState);
  private readonly api = inject(TranscriptsApi);
  protected readonly audioBar = viewChild(AudioBar);

  protected lastManualScroll = 0;
  protected readonly formats: { label: string; value: ExportFormat }[] = [
    { label: 'TXT', value: 'txt' },
    { label: 'SRT', value: 'srt' },
    { label: 'Word', value: 'docx' },
  ];

  constructor() {
    // Keep the spoken block in view while playing, unless the user is scrolling by hand.
    effect(() => {
      const id = this.state.activeBlockId();
      if (!id || this.now() - this.lastManualScroll < MANUAL_SCROLL_GRACE_MS) return;
      const el = document.querySelector<HTMLElement>(`[data-block-id="${id}"]`);
      const rect = el?.getBoundingClientRect();
      if (el && rect && (rect.top < 120 || rect.bottom > window.innerHeight - 40)) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    });
  }

  ngOnInit(): void {
    this.state.connect(this.id());
  }

  protected now(): number {
    return Date.now();
  }

  protected clock(ms: number): string {
    return formatClock(ms);
  }

  protected colorOf(speakerKey: string): string {
    return speakerColor(this.state.nameOf(speakerKey), this.state.orderedNames());
  }

  protected exportUrl(format: ExportFormat): string {
    return this.api.exportUrl(this.id(), format);
  }
}
