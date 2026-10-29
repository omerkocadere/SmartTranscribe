import { Component, ElementRef, input, OnDestroy, output, signal, viewChild } from '@angular/core';
import { formatClock } from '@core/format/time';
import { FormsModule } from '@angular/forms';
import { Button } from 'primeng/button';
import { Slider } from 'primeng/slider';

const RATES = [1, 1.25, 1.5, 2];
/** What Space already operates when it has focus: typing, buttons, links and the widgets PrimeNG builds from spans and divs. */
const SPACE_OWNERS = [
  'input',
  'textarea',
  'select',
  'button',
  'a',
  '[role="button"]',
  '[role="combobox"]',
  '[role="checkbox"]',
  '[role="switch"]',
  '[role="radio"]',
  '[role="slider"]',
  '[role="listbox"]',
  '[role="option"]',
  '[role="menuitem"]',
  '[role="tab"]',
  '[contenteditable="true"]',
].join(', ');

@Component({
  selector: 'app-audio-bar',
  imports: [Button, Slider, FormsModule],
  host: {
    class: 'block',
    '(window:keydown)': 'onKey($event)',
  },
  template: `
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-surface-800 bg-surface-900/90 px-3 py-2 shadow-xl shadow-black/40 backdrop-blur">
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

      <span class="w-20 shrink-0 text-right font-mono text-sm text-surface-300">{{ clock(currentMs()) }}</span>
      <!-- On a phone the slider takes a line of its own below the buttons. -->
      <p-slider class="min-w-40 flex-1 basis-40" [min]="0" [max]="durationMs()" [step]="100" [ngModel]="currentMs()" ariaLabel="Kayıt konumu" (onChange)="seek($event.value ?? 0, false)" />
      <span class="w-20 shrink-0 font-mono text-sm text-surface-400">{{ clock(durationMs()) }}</span>

      <p-button
        class="shrink-0"
        [label]="rate() + '×'"
        severity="secondary"
        [outlined]="true"
        size="small"
        ariaLabel="Oynatma hızı"
        [pt]="{ root: { class: 'w-14 font-mono text-sm' } }"
        (onClick)="cycleRate()"
      />
    </div>
  `,
})
export class AudioBar implements OnDestroy {
  readonly src = input.required<string>();
  readonly timeChange = output<number>();

  private readonly audio = viewChild.required<ElementRef<HTMLAudioElement>>('audio');

  protected readonly playing = signal(false);
  protected readonly currentMs = signal(0);
  protected readonly durationMs = signal(0);
  protected readonly rate = signal(1);

  /** The bar going away (the drawer closing, leaving the page) must not leave the recording playing. */
  ngOnDestroy(): void {
    const el = this.audio().nativeElement;
    if (!el.paused) el.pause();
  }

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

  /** Space plays/pauses unless focus is on something Space already operates (typing, buttons, links, selects, checkboxes). */
  protected onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const interactive = target?.closest?.(SPACE_OWNERS);
    if (event.code === 'Space' && !interactive) {
      event.preventDefault();
      this.toggle();
    }
  }

  protected clock(ms: number): string {
    return formatClock(ms);
  }
}
