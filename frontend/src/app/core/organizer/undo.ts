import { Service, signal } from '@angular/core';

const OFFER_MS = 8000;

/** A single "Geri al" offer at a time: a new one replaces the last, and it lapses on its own unless someone is reading it. */
@Service()
export class UndoService {
  private readonly state = signal<{ message: string } | null>(null);
  private action: (() => Promise<void>) | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private paused = false;
  private remaining = OFFER_MS;
  private startedAt = 0;

  readonly current = this.state.asReadonly();

  /** `undo` reports its own failures; the toast has nowhere to show them. */
  offer(message: string, undo: () => Promise<void>): void {
    this.action = undo;
    this.state.set({ message });
    this.remaining = OFFER_MS;
    // Someone is still reading the toast this one replaces: the clock starts when they leave.
    if (!this.paused) this.start();
  }

  /** While the toast is hovered or focused it stays (WCAG 2.2.1). */
  pause(): void {
    if (this.paused || !this.action) return;
    this.paused = true;
    clearTimeout(this.timer);
    this.remaining = Math.max(0, this.remaining - (Date.now() - this.startedAt));
  }

  /** Continues with the time that was left. */
  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    if (this.action) this.start();
  }

  /** Closes first, so a second click while the undo is running cannot repeat it. */
  async undo(): Promise<void> {
    const action = this.action;
    this.dismiss();
    await action?.();
  }

  dismiss(): void {
    clearTimeout(this.timer);
    this.action = null;
    this.paused = false;
    this.state.set(null);
  }

  private start(): void {
    clearTimeout(this.timer);
    this.startedAt = Date.now();
    this.timer = setTimeout(() => this.dismiss(), this.remaining);
  }
}
