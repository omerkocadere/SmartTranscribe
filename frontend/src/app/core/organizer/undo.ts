import { Service, signal } from '@angular/core';

const OFFER_MS = 8000;

/** A single "Geri al" offer at a time: a new one replaces the last, and it lapses on its own. */
@Service()
export class UndoService {
  private readonly state = signal<{ message: string } | null>(null);
  private action: (() => Promise<void>) | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  readonly current = this.state.asReadonly();

  /** `undo` reports its own failures; the toast has nowhere to show them. */
  offer(message: string, undo: () => Promise<void>): void {
    clearTimeout(this.timer);
    this.action = undo;
    this.state.set({ message });
    this.timer = setTimeout(() => this.dismiss(), OFFER_MS);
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
    this.state.set(null);
  }
}
