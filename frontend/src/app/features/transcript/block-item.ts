import { Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { TranscriptBlock } from '@core/api/models';
import { formatClock } from '@core/format/time';

export interface SpeakerOption {
  key: string;
  name: string;
}

@Component({
  selector: 'app-block-item',
  host: {
    class: 'group block rounded-xl border-l-2 px-4 py-3 transition-colors',
    '[class.border-primary]': 'active()',
    '[class.bg-surface-800/50]': 'active()',
    '[class.border-transparent]': '!active()',
    '[attr.data-block-id]': 'block().id',
  },
  template: `
    <div class="grid grid-cols-[5.5rem_1fr] gap-x-4">
      <button
        type="button"
        class="h-fit pt-0.5 text-left font-mono text-xs text-surface-500 hover:text-primary focus-visible:text-primary"
        [attr.aria-label]="'Kayda ' + clock() + ' anından itibaren dinle'"
        (click)="seek.emit(block().startMs)"
      >
        {{ clock() }}
      </button>
      <div class="min-w-0">
        @if (editable()) {
          <select
            class="mb-0.5 -ml-1 cursor-pointer appearance-none rounded bg-transparent px-1 text-xs font-semibold tracking-wide uppercase hover:bg-surface-800 focus-visible:bg-surface-800"
            [style.color]="color()"
            [attr.aria-label]="clock() + ' bloğunun konuşmacısı'"
            (change)="speakerChange.emit($any($event.target).value)"
          >
            @for (s of speakers(); track s.key) {
              <option class="bg-surface-900 text-surface-100" [value]="s.key" [selected]="s.key === block().speakerKey">{{ s.name }}</option>
            }
          </select>
        } @else {
          <div class="mb-0.5 text-xs font-semibold tracking-wide uppercase" [style.color]="color()">{{ name() }}</div>
        }

        @if (editing()) {
          <textarea
            #editor
            class="block w-full resize-none rounded-lg border border-primary/50 bg-surface-950 px-2 py-1 leading-relaxed text-surface-100 outline-none"
            [value]="block().text"
            [attr.aria-label]="clock() + ' bloğunun metni'"
            (input)="autosize($any($event.target))"
            (blur)="apply($any($event.target).value)"
            (keydown.escape)="cancel()"
          ></textarea>
        } @else {
          <p
            class="m-0 rounded leading-relaxed whitespace-pre-wrap text-surface-100"
            [class.cursor-text]="editable()"
            [class.hover:bg-surface-800/40]="editable()"
            [attr.tabindex]="editable() ? 0 : null"
            [attr.role]="editable() ? 'button' : null"
            [attr.aria-label]="editable() ? 'Metni düzenle: ' + block().text : null"
            (click)="startEdit()"
            (keydown.enter)="startEdit(); $event.preventDefault()"
          >{{ block().text }}</p>
        }
      </div>
    </div>
  `,
})
export class BlockItem {
  readonly block = input.required<TranscriptBlock>();
  readonly name = input.required<string>();
  readonly color = input.required<string>();
  readonly active = input(false);
  readonly editable = input(false);
  readonly speakers = input<SpeakerOption[]>([]);

  readonly seek = output<number>();
  readonly textChange = output<string>();
  readonly speakerChange = output<string>();

  protected readonly editing = signal(false);
  private readonly editor = viewChild<ElementRef<HTMLTextAreaElement>>('editor');
  private cancelled = false;

  protected clock(): string {
    return formatClock(this.block().startMs);
  }

  protected startEdit(): void {
    if (!this.editable() || this.editing()) return;
    this.cancelled = false;
    this.editing.set(true);
    // Focus once the textarea exists.
    queueMicrotask(() => {
      const el = this.editor()?.nativeElement;
      if (!el) return;
      this.autosize(el);
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  }

  protected apply(value: string): void {
    if (!this.cancelled && value !== this.block().text) this.textChange.emit(value);
    this.editing.set(false);
  }

  protected cancel(): void {
    this.cancelled = true;
    this.editing.set(false);
  }

  protected autosize(el: HTMLTextAreaElement): void {
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }
}
