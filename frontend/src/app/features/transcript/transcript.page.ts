import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, OnInit, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ExportFormat } from '@core/api/models';
import { TranscriptsApi } from '@core/api/transcripts-api';
import { formatClock } from '@core/format/time';
import { ListReturn } from '@features/recordings/list-return';
import { Message } from 'primeng/message';
import { AudioBar } from './audio-bar';
import { BlockItem, SpeakerOption } from './block-item';
import { OrganizationDraft } from './organization-draft';
import { OrganizePanel } from './organize-panel';
import { RetryOptions } from './retry-options';
import { SpeakerPanel } from './speaker-panel';
import { speakerColor } from './speaker-colors';
import { StatusPanel } from './status-panel';
import { TranscriptState } from './transcript-state';

const MANUAL_SCROLL_GRACE_MS = 3000;

/**
 * PrimeNG 22 animates a message with CSS classes on its host (its `motionOptions` input is not read), and the
 * grow-in pushes the content below it down. `!` makes Tailwind's `animation: none` win over PrimeNG's CSS layer.
 */
const NO_MOTION = 'animate-none!';

@Component({
  selector: 'app-transcript-page',
  imports: [RouterLink, DatePipe, Message, AudioBar, BlockItem, StatusPanel, SpeakerPanel, OrganizePanel, RetryOptions],
  providers: [TranscriptState, OrganizationDraft],
  host: {
    '(window:wheel)': 'lastManualScroll = now()',
    '(window:touchmove)': 'lastManualScroll = now()',
    '(window:beforeunload)': 'warnUnsaved($event)',
  },
  template: `
    <!-- Back to the list as it was left: same filters, search, sort and page. -->
    <a [routerLink]="backLink()" class="mb-6 inline-flex items-center gap-2 text-sm text-surface-400 no-underline hover:text-primary">
      <i class="pi pi-arrow-left text-sm" aria-hidden="true"></i> {{ backLabel() }}
    </a>

    @if (state.loadError() && !state.detail()) {
      <p class="rounded-2xl border border-surface-800 p-8 text-center text-surface-400">Döküm bulunamadı ya da sunucuya ulaşılamadı.</p>
    }

    @if (state.detail(); as d) {
      <header class="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div class="min-w-0">
          <h1 class="truncate font-display text-4xl text-surface-0 md:text-5xl">{{ d.name }}</h1>
          <p class="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-sm text-surface-500">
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
          <div class="flex items-center gap-4">
          <span class="flex items-center gap-1.5 text-sm" aria-live="polite" [class]="saveClass()">
            @switch (state.saveState()) {
              @case ('pending') { <i class="pi pi-circle-fill text-[0.4rem]" aria-hidden="true"></i> Değişiklik var }
              @case ('saving') { <i class="pi pi-spin pi-spinner text-sm" aria-hidden="true"></i> Kaydediliyor… }
              @case ('saved') { <i class="pi pi-check text-sm" aria-hidden="true"></i> Kaydedildi }
              @case ('error') { <i class="pi pi-exclamation-circle text-sm" aria-hidden="true"></i> Kaydedilemedi, tekrar denenecek }
            }
          </span>
          <nav aria-label="Dışa aktar" class="flex items-center gap-1 rounded-xl border border-surface-800 bg-surface-900/60 p-1">
            <span class="px-2 text-sm text-surface-500">İndir</span>
            @for (f of formats; track f.value) {
              <a
                class="rounded-lg px-3 py-1.5 text-sm font-medium text-surface-200 no-underline hover:bg-surface-800 hover:text-primary"
                [href]="exportUrl(f.value)"
                download
                (click)="exportLatest($event, f.value)"
              >{{ f.label }}</a>
            }
          </nav>
          </div>
        }
      </header>

      @if (state.connectionLost()) {
        <p class="mb-4 flex items-center gap-2 text-sm text-amber-200" role="status">
          <i class="pi pi-wifi text-sm" aria-hidden="true"></i> Sunucuya ulaşılamıyor, tekrar deneniyor…
        </p>
      }

      <app-status-panel [detail]="d" (retry)="state.retry($event)" class="mb-6" />

      @if (!hasSideColumn()) {
        <app-organize-panel class="mb-6 max-w-sm" />
      }

      @if (d.status === 'ready' && d.document) {
        @for (w of d.document.warnings; track w.code) {
          <p-message
            [severity]="w.code === 'singleSpeaker' ? 'warn' : 'info'"
            variant="simple"
            size="small"
            icon="pi pi-exclamation-triangle"
            [class]="noMotion + ' mb-4'"
          >
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{{ w.message }}</span>
              @if (w.code === 'singleSpeaker') {
                <app-retry-options variant="links" [durationSeconds]="d.durationSeconds" (retry)="state.retry($event)" />
              }
            </div>
          </p-message>
        }

        @if (d.audioUrl) {
          <app-audio-bar class="sticky top-3 z-10 mb-6" [src]="d.audioUrl" (timeChange)="state.setCurrentTime($event)" />
        }

        @if (state.saveState() === 'conflict') {
          <p-message severity="warn" [class]="noMotion + ' mb-4'">Döküm yeniden oluşturuluyor; düzenlemeler kaydedilmedi.</p-message>
        }

        @if (state.blocks().length) {
          <div class="grid gap-8 lg:grid-cols-[1fr_22rem]">
            <article aria-label="Döküm metni" class="flex min-w-0 flex-col gap-1">
              @for (block of state.blocks(); track block.id) {
                <app-block-item
                  [block]="block"
                  [name]="state.nameOf(block.speakerKey)"
                  [color]="colorOf(block.speakerKey)"
                  [active]="block.id === state.activeBlockId()"
                  [editable]="state.editable()"
                  [speakers]="speakerOptions()"
                  (seek)="audioBar()?.seek($event)"
                  (textChange)="state.setBlockText(block.id, $event)"
                  (speakerChange)="state.setBlockSpeaker(block.id, $event)"
                />
              }
            </article>
            <aside class="flex flex-col gap-4 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:-mx-1 lg:self-start lg:overflow-y-auto lg:px-1">
              <app-organize-panel />
              <app-speaker-panel />
              <p class="px-1 text-sm text-surface-500">Metne tıklayarak düzelt; değişiklikler otomatik kaydedilir.</p>
            </aside>
          </div>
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
  private readonly draft = inject(OrganizationDraft);
  private readonly api = inject(TranscriptsApi);
  private readonly router = inject(Router);
  private readonly listReturn = inject(ListReturn);
  protected readonly audioBar = viewChild(AudioBar);
  /** The list the user came from, with its query; the home page when no list was opened. */
  protected readonly backLink = computed(() => this.router.parseUrl(this.listReturn.url()));
  /** Names where the link goes: "Ana sayfa" or "Kayıtlar". */
  protected readonly backLabel = this.listReturn.label;

  protected readonly noMotion = NO_MOTION;
  protected lastManualScroll = 0;
  protected readonly formats: { label: string; value: ExportFormat }[] = [
    { label: 'TXT', value: 'txt' },
    { label: 'SRT', value: 'srt' },
    { label: 'Word', value: 'docx' },
  ];

  constructor() {
    // The draft only takes the first values (and a new id); the polls that follow never reach what the user is editing.
    effect(() => {
      const d = this.state.detail();
      if (d) untracked(() => this.draft.init(d.id, d));
    });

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

  /** The transcript is ready with text: the side column exists, and the organize card lives at its top. */
  protected readonly hasSideColumn = computed(() => {
    const d = this.state.detail();
    return d?.status === 'ready' && !!d.document && this.state.blocks().length > 0;
  });

  protected readonly speakerOptions = computed<SpeakerOption[]>(() =>
    Object.entries(this.state.speakers()).map(([key, name]) => ({ key, name })),
  );

  protected readonly saveClass = computed(() =>
    this.state.saveState() === 'error' ? 'text-red-300' : this.state.saveState() === 'saved' ? 'text-emerald-300' : 'text-surface-400',
  );

  protected now(): number {
    return Date.now();
  }

  /** Exports read the server copy, so edits still waiting for autosave are saved first. */
  protected async exportLatest(event: MouseEvent, format: ExportFormat): Promise<void> {
    if (!this.hasUnsavedChanges()) return;
    event.preventDefault();
    await Promise.all([this.state.flushNow(), this.draft.flushNow()]);
    window.location.href = this.exportUrl(format);
  }

  protected warnUnsaved(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) event.preventDefault();
  }

  private hasUnsavedChanges(): boolean {
    return this.state.hasUnsavedChanges() || this.draft.hasUnsavedChanges();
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
