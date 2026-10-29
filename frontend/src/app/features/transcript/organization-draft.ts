import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { OrganizationUpdate, TranscriptSummary } from '@core/api/models';
import { TranscriptsApi } from '@core/api/transcripts-api';
import { lastValueFrom } from 'rxjs';

const NOTE_DEBOUNCE_MS = 800;
const SAVE_RETRY_MS = 5000;

export type OrganizationSaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

/**
 * The color, tags and note being edited on one transcript screen; provided by TranscriptPage.
 * Kept apart from the document autosave: it works in every job status and never conflicts with a regeneration.
 */
@Injectable()
export class OrganizationDraft {
  private readonly api = inject(TranscriptsApi);

  private id = '';
  private timer: ReturnType<typeof setTimeout> | undefined;
  private inflight: Promise<void> | undefined;
  private saving = false;
  private dirty = false;
  private destroyed = false;

  readonly value = signal<OrganizationUpdate>({ colorId: null, tagIds: [], note: '' });
  readonly saveState = signal<OrganizationSaveState>('idle');

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      // Leaving the page must not drop a note still waiting for the debounce; the request outlives the page.
      // This is the last attempt: once destroyed a failed save is not retried.
      if (this.dirty) void this.flushNow();
      else this.cancelTimer();
    });
  }

  /**
   * Takes the recording's values the first time and whenever the id changes. The page polls while the job runs and
   * calls this on every poll; those must never overwrite what the user is typing or picked.
   */
  init(id: string, from: TranscriptSummary): void {
    if (id === this.id) return;
    if (this.dirty && !this.saving) void this.flush();
    this.cancelTimer();
    this.id = id;
    this.dirty = false;
    this.saveState.set('idle');
    this.value.set({ colorId: from.colorId, tagIds: [...from.tagIds], note: from.note });
  }

  hasUnsavedChanges(): boolean {
    return ['pending', 'saving', 'error'].includes(this.saveState());
  }

  /** Saves what is pending now (waiting for a save already under way), e.g. before an export. */
  flushNow(): Promise<void> {
    this.cancelTimer();
    return this.saving ? this.inflight!.then(() => this.flush()) : this.flush();
  }

  setColor(colorId: string | null): void {
    this.change({ colorId });
  }

  addTag(tagId: string): void {
    if (!this.value().tagIds.includes(tagId)) this.change({ tagIds: [...this.value().tagIds, tagId] });
  }

  removeTag(tagId: string): void {
    if (this.value().tagIds.includes(tagId)) this.change({ tagIds: this.value().tagIds.filter(t => t !== tagId) });
  }

  setNote(note: string): void {
    this.change({ note }, NOTE_DEBOUNCE_MS);
  }

  /** @param delay how long to wait for more changes; none for a pick, which is one deliberate action. */
  private change(patch: Partial<OrganizationUpdate>, delay = 0): void {
    this.value.update(v => ({ ...v, ...patch }));
    this.dirty = true;
    this.cancelTimer();
    if (delay) {
      this.saveState.set(this.saveState() === 'error' ? 'error' : 'pending');
      this.startTimer(delay);
    } else {
      void this.flush();
    }
  }

  private startTimer(delay: number): void {
    this.cancelTimer();
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.flush();
    }, delay);
  }

  private cancelTimer(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private flush(): Promise<void> {
    // One save at a time; edits made meanwhile go out right after it, as the full current value.
    if (this.saving || !this.dirty) return Promise.resolve();
    return (this.inflight = this.send());
  }

  private async send(): Promise<void> {
    // Taken now: the user may open another recording while this request is in flight.
    const id = this.id;
    const body = this.value();
    this.dirty = false;
    this.saving = true;
    this.saveState.set('saving');
    let ok = true;
    try {
      await lastValueFrom(this.api.updateOrganization(id, body), { defaultValue: undefined });
    } catch {
      ok = false;
    } finally {
      this.saving = false;
    }

    if (this.destroyed) return;
    if (id !== this.id) {
      // The outcome says nothing about the recording that is open now; only its own waiting edits go on.
      if (this.dirty && !this.timer) await this.flush();
      return;
    }
    if (!ok) {
      this.dirty = true;
      this.saveState.set('error');
      this.startTimer(SAVE_RETRY_MS);
    } else if (!this.dirty) this.saveState.set('saved');
    else if (this.timer) this.saveState.set('pending'); // the note's debounce is still running
    else await this.flush(); // something was picked during the save
  }
}
