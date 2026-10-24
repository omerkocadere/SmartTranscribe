import { Component, input, output } from '@angular/core';
import { TranscriptBlock } from '@core/api/models';
import { formatClock } from '@core/format/time';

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
        <div class="mb-0.5 text-xs font-semibold tracking-wide uppercase" [style.color]="color()">{{ name() }}</div>
        <p class="m-0 leading-relaxed whitespace-pre-wrap text-surface-100">{{ block().text }}</p>
      </div>
    </div>
  `,
})
export class BlockItem {
  readonly block = input.required<TranscriptBlock>();
  readonly name = input.required<string>();
  readonly color = input.required<string>();
  readonly active = input(false);
  readonly seek = output<number>();

  protected clock(): string {
    return formatClock(this.block().startMs);
  }
}
