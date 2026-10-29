import { Component, computed, inject } from '@angular/core';
import { InputText } from 'primeng/inputtext';
import { speakerColor } from './speaker-colors';
import { TranscriptState } from './transcript-state';

@Component({
  selector: 'app-speaker-panel',
  imports: [InputText],
  host: { class: 'block' },
  template: `
    <section aria-labelledby="speakers-title" class="rounded-2xl border border-surface-800 bg-surface-900/60 p-4">
      <h2 id="speakers-title" class="mb-1 font-display text-2xl text-surface-0">Konuşmacılar</h2>
      <p class="mb-4 text-sm text-surface-500">İsim ver; tüm metin anında güncellenir. İki konuşmacıya aynı ismi verirsen tek kişi gibi görünürler.</p>
      <ul class="flex flex-col gap-3">
        @for (s of rows(); track s.key) {
          <li>
            <label class="mb-1 flex items-center gap-2 text-sm text-surface-500" [for]="'sp-' + s.key">
              <span class="size-2 rounded-full" [style.background]="s.color" aria-hidden="true"></span>
              {{ s.key }} · {{ s.count }} blok
            </label>
            <input
              pInputText
              class="w-full"
              [id]="'sp-' + s.key"
              [value]="s.name"
              [disabled]="!state.editable()"
              (change)="commit(s.key, $any($event.target))"
              (keydown.enter)="$any($event.target).blur()"
            />
          </li>
        }
      </ul>
    </section>
  `,
})
export class SpeakerPanel {
  protected readonly state = inject(TranscriptState);

  protected readonly rows = computed(() => {
    const speakers = this.state.speakers();
    const names = this.state.orderedNames();
    const counts = new Map<string, number>();
    for (const b of this.state.blocks()) counts.set(b.speakerKey, (counts.get(b.speakerKey) ?? 0) + 1);
    return Object.keys(speakers).map(key => ({
      key,
      name: speakers[key],
      count: counts.get(key) ?? 0,
      color: speakerColor(speakers[key], names),
    }));
  });

  protected commit(key: string, input: HTMLInputElement): void {
    if (!this.state.renameSpeaker(key, input.value)) input.value = this.state.nameOf(key);
  }
}
