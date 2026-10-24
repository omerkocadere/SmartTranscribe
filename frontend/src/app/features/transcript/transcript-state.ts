import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { isInProgress, RetryMode, TranscriptBlock, TranscriptDetail } from '@core/api/models';
import { TranscriptsApi } from '@core/api/transcripts-api';
import { ConfirmationService, MessageService } from 'primeng/api';
import { lastValueFrom } from 'rxjs';

const POLL_MS = 2000;

/** State of one transcript screen; provided by TranscriptPage so each visit starts fresh. */
@Injectable()
export class TranscriptState {
  private readonly api = inject(TranscriptsApi);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  private pollHandle: ReturnType<typeof setTimeout> | undefined;
  private id = '';

  readonly detail = signal<TranscriptDetail | undefined>(undefined);
  readonly loadError = signal(false);
  readonly blocks = signal<TranscriptBlock[]>([]);
  readonly speakers = signal<Record<string, string>>({});
  private readonly currentTimeMs = signal(0);

  readonly activeBlockId = computed(() => {
    const t = this.currentTimeMs();
    return this.blocks().find(b => b.startMs <= t && t < b.endMs)?.id ?? null;
  });

  /** Display names in order of first appearance; drives speaker colors. */
  readonly orderedNames = computed(() => {
    const speakers = this.speakers();
    return [...new Set(this.blocks().map(b => speakers[b.speakerKey] ?? b.speakerKey))];
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.pollHandle));
  }

  connect(id: string): void {
    this.id = id;
    void this.refresh();
  }

  load(detail: TranscriptDetail): void {
    this.id = detail.id;
    this.detail.set(detail);
    this.blocks.set(detail.document?.blocks ?? []);
    this.speakers.set(detail.document?.speakers ?? {});
  }

  setCurrentTime(ms: number): void {
    this.currentTimeMs.set(ms);
  }

  nameOf(speakerKey: string): string {
    return this.speakers()[speakerKey] ?? speakerKey;
  }

  async refresh(): Promise<void> {
    clearTimeout(this.pollHandle);
    try {
      const detail = await lastValueFrom(this.api.get(this.id));
      this.loadError.set(false);
      this.load(detail);
      if (isInProgress(detail.status)) this.pollHandle = setTimeout(() => void this.refresh(), POLL_MS);
    } catch {
      this.loadError.set(true);
    }
  }

  /** Re-runs the transcription; on a finished transcript the user confirms first because edits are lost. */
  retry(mode: RetryMode): Promise<void> {
    if (this.detail()?.status !== 'ready') return this.sendRetry(mode);
    return new Promise<void>(resolve =>
      this.confirm.confirm({
        header: 'Döküm yeniden oluşturulsun mu?',
        message: 'Bu işlem dökümü baştan oluşturur ve yaptığın düzenlemeler silinir. Devam edilsin mi?',
        icon: 'pi pi-refresh',
        acceptLabel: 'Devam et',
        rejectLabel: 'Vazgeç',
        rejectButtonProps: { severity: 'secondary', text: true },
        accept: () => void this.sendRetry(mode).finally(resolve),
        reject: () => resolve(),
      }),
    );
  }

  private async sendRetry(mode: RetryMode): Promise<void> {
    try {
      const summary = await lastValueFrom(this.api.retry(this.id, mode));
      this.load({ ...summary, document: null, audioUrl: this.detail()?.audioUrl ?? null });
      this.pollHandle = setTimeout(() => void this.refresh(), POLL_MS);
    } catch {
      this.messages.add({ severity: 'error', summary: 'Tekrar denenemedi', detail: 'İstek gönderilemedi; döküm işleniyor olabilir.' });
    }
  }
}
