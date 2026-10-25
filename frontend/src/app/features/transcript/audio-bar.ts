import { Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { formatClock } from '@core/format/time';
import { Button } from 'primeng/button';

const RATES = [1, 1.25, 1.5, 2];

@Component({
  selector: 'app-audio-bar',
  imports: [Button],
  host: {
    class: 'block',
    '(window:keydown)': 'onKey($event)',
  },
  template: `
    <div class="flex items-center gap-3 rounded-2xl border border-surface-800 bg-surface-900/90 px-3 py-2 shadow-xl shadow-black/40 backdrop-blur">
      <audio
        #audio
        [src]="src()"
        preload="metadata"
        (timeupdate)="onTime()"
        (loadedmetadata)="durationMs.set(audio.duration * 1000)"
        (play)="playing.set(true)"
        (pause)="playing.set(false)"
      ></audio>

      <p-button icon="pi pi-replay" [text]="true" [rounded]="true" severity="secondary" ariaLabel="5 saniye geri" (onClick)="skip(-5)" />
      <p-button
        [icon]="playing() ? 'pi pi-pause' : 'pi pi-play'"
        [rounded]="true"
        [ariaLabel]="playing() ? 'Duraklat' : 'Oynat'"
        (onClick)="toggle()"
      />
      <p-button icon="pi pi-forward" [text]="true" [rounded]="true" severity="secondary" ariaLabel="5 saniye ileri" (onClick)="skip(5)" />

      <span class="w-20 shrink-0 text-right font-mono text-xs text-surface-300">{{ clock(currentMs()) }}</span>
      <input
        type="range"
        class="h-1 min-w-0 flex-1 cursor-pointer accent-[var(--p-primary-400)]"
        min="0"
        [max]="durationMs()"
        step="100"
        [value]="currentMs()"
        aria-label="Kayıt konumu"
        (input)="seek(+$any($event.target).value, false)"
      />
      <span class="w-20 shrink-0 font-mono text-xs text-surface-500">{{ clock(durationMs()) }}</span>

      <button
        type="button"
        class="w-14 shrink-0 rounded-lg border border-surface-700 py-1 font-mono text-xs text-surface-300 hover:border-primary hover:text-primary"
        aria-label="Oynatma hızı"
        (click)="cycleRate()"
      >
        {{ rate() }}×
      </button>
    </div>
  `,
})
export class AudioBar {
  readonly src = input.required<string>();
  readonly timeChange = output<number>();

  private readonly audio = viewChild.required<ElementRef<HTMLAudioElement>>('audio');

  protected readonly playing = signal(false);
  protected readonly currentMs = signal(0);
  protected readonly durationMs = signal(0);
  protected readonly rate = signal(1);

  seek(ms: number, play = true): void {
    const el = this.audio().nativeElement;
    el.currentTime = ms / 1000;
    this.onTime();
    if (play) void el.play();
  }

  protected toggle(): void {
    const el = this.audio().nativeElement;
    if (el.paused) void el.play();
    else el.pause();
  }

  protected skip(seconds: number): void {
    this.seek(Math.max(0, this.audio().nativeElement.currentTime * 1000 + seconds * 1000), false);
  }

  protected cycleRate(): void {
    const next = RATES[(RATES.indexOf(this.rate()) + 1) % RATES.length];
    this.rate.set(next);
    this.audio().nativeElement.playbackRate = next;
  }

  protected onTime(): void {
    const ms = this.audio().nativeElement.currentTime * 1000;
    this.currentMs.set(ms);
    this.timeChange.emit(ms);
  }

  /** Space plays/pauses unless focus is on something Space already operates (typing, buttons, links). */
  protected onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const interactive = target?.closest?.('input, textarea, select, button, a, [role="button"], [contenteditable="true"]');
    if (event.code === 'Space' && !interactive) {
      event.preventDefault();
      this.toggle();
    }
  }

  protected clock(ms: number): string {
    return formatClock(ms);
  }
}
