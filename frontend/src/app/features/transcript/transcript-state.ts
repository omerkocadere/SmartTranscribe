import { HttpErrorResponse } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { isInProgress, RetryMode, TranscriptBlock, TranscriptDetail } from '@core/api/models';
import { TranscriptsApi } from '@core/api/transcripts-api';
import { ConfirmationService, MessageService } from 'primeng/api';
import { lastValueFrom } from 'rxjs';

const POLL_MS = 2000;
const POLL_BACKOFF_MS = [2000, 5000, 10000];
const SAVE_DEBOUNCE_MS = 800;
const SAVE_RETRY_MS = 5000;

export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'conflict';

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

  readonly saveState = signal<SaveState>('idle');
  readonly editable = computed(() => this.detail()?.status === 'ready' && this.saveState() !== 'conflict');

  private saveHandle: ReturnType<typeof setTimeout> | undefined;
  private saving = false;
  private readonly dirtyBlocks = new Set<string>();
  private speakersDirty = false;

  /** The last poll failed while the job was still running; polling continues with backoff. */
  readonly connectionLost = signal(false);
  private failedPolls = 0;

  /** The screen was left: nothing is armed again from here on (the recording drawer opens and closes all the time). */
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      clearTimeout(this.pollHandle);
      clearTimeout(this.saveHandle);
      // Leaving the page must not drop edits still waiting for the debounce; the request outlives the page.
      if (this.dirtyBlocks.size || this.speakersDirty) void this.flush();
    });
  }

  hasUnsavedChanges(): boolean {
    return ['pending', 'saving', 'error'].includes(this.saveState());
  }

  /** Saves pending edits now, e.g. before an export so the file has the latest text. */
  flushNow(): Promise<void> {
    clearTimeout(this.saveHandle);
    return this.flush();
  }

  /** @returns false when the name is blank; the previous name stays. */
  renameSpeaker(key: string, name: string): boolean {
    const trimmed = name.trim();
    if (!trimmed || !this.editable()) return false;
    if (this.speakers()[key] === trimmed) return true;
    this.speakers.update(s => ({ ...s, [key]: trimmed }));
    this.speakersDirty = true;
    this.scheduleSave();
    return true;
  }

  setBlockText(blockId: string, text: string): void {
    this.updateBlock(blockId, b => (b.text === text ? b : { ...b, text }));
  }

  setBlockSpeaker(blockId: string, speakerKey: string): void {
    this.updateBlock(blockId, b => (b.speakerKey === speakerKey ? b : { ...b, speakerKey }));
  }

  private updateBlock(blockId: string, change: (b: TranscriptBlock) => TranscriptBlock): void {
    if (!this.editable()) return;
    const before = this.blocks().find(b => b.id === blockId);
    if (!before || change(before) === before) return;
    this.blocks.update(blocks => blocks.map(b => (b.id === blockId ? change(b) : b)));
    this.dirtyBlocks.add(blockId);
    this.scheduleSave();
  }

  private scheduleSave(delay = SAVE_DEBOUNCE_MS): void {
    this.saveState.set(this.saveState() === 'error' ? 'error' : 'pending');
    clearTimeout(this.saveHandle);
    this.saveHandle = setTimeout(() => void this.flush(), delay);
  }

  private async flush(): Promise<void> {
    // One save at a time; edits made meanwhile go out with the next one (once the screen is gone, as soon as this one is through).
    if (this.saving) return this.destroyed ? undefined : this.scheduleSave();
    if (!this.dirtyBlocks.size && !this.speakersDirty) return;

    const ids = [...this.dirtyBlocks];
    this.dirtyBlocks.clear();
    this.speakersDirty = false;
    const body = {
      speakers: this.speakers(),
      blocks: this.blocks()
        .filter(b => ids.includes(b.id))
        .map(({ id, speakerKey, text }) => ({ id, speakerKey, text })),
    };

    this.saving = true;
    this.saveState.set('saving');
    try {
      await lastValueFrom(this.api.updateDocument(this.id, body), { defaultValue: undefined });
      this.saveState.set(this.dirtyBlocks.size || this.speakersDirty ? 'pending' : 'saved');
    } catch (error) {
      if (this.destroyed) {
        // The last try as the screen was left: there is nobody to retry for, and nothing to regenerate or show.
      } else if (error instanceof HttpErrorResponse && error.status === 409) {
        this.saveState.set('conflict');
        this.messages.add({ severity: 'warn', summary: 'Kaydedilmedi', detail: 'Döküm yeniden oluşturuluyor; düzenlemeler kaydedilmedi.' });
        void this.refresh();
      } else {
        ids.forEach(id => this.dirtyBlocks.add(id));
        this.speakersDirty = true;
        this.saveState.set('error');
        clearTimeout(this.saveHandle);
        this.saveHandle = setTimeout(() => void this.flush(), SAVE_RETRY_MS);
      }
    } finally {
      this.saving = false;
      // Edits that came in while this save was on its way, and the screen was left since: they have no timer to wait for.
      if (this.destroyed && (this.dirtyBlocks.size || this.speakersDirty)) void this.flush();
    }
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
    // A fresh transcript replaces whatever the conflicted edits were aimed at.
    if (detail.status === 'ready' && this.saveState() === 'conflict') this.saveState.set('idle');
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
      if (this.destroyed) return;
      this.loadError.set(false);
      this.connectionLost.set(false);
      this.failedPolls = 0;
      this.load(detail);
      if (isInProgress(detail.status)) this.pollHandle = setTimeout(() => void this.refresh(), POLL_MS);
    } catch {
      if (this.destroyed) return;
      const last = this.detail();
      if (last && isInProgress(last.status)) {
        // The backend may be restarting; the job resumes there, so keep asking instead of freezing the page.
        this.connectionLost.set(true);
        const delay = POLL_BACKOFF_MS[Math.min(this.failedPolls++, POLL_BACKOFF_MS.length - 1)];
        this.pollHandle = setTimeout(() => void this.refresh(), delay);
      } else {
        this.loadError.set(true);
      }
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
      if (this.destroyed) return;
      this.load({ ...summary, document: null, audioUrl: this.detail()?.audioUrl ?? null });
      this.pollHandle = setTimeout(() => void this.refresh(), POLL_MS);
    } catch {
      this.messages.add({ severity: 'error', summary: 'Tekrar denenemedi', detail: 'İstek gönderilemedi; döküm işleniyor olabilir.' });
    }
  }
}
