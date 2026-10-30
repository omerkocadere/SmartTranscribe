import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, output, signal, viewChild } from '@angular/core';
import { TranscriptBlock } from '@core/api/models';
import { formatClock } from '@core/format/time';
import { FormsModule } from '@angular/forms';
import { Button } from 'primeng/button';
import { Inplace } from 'primeng/inplace';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';

export interface SpeakerOption {
  key: string;
  name: string;
}

@Component({
  selector: 'app-block-item',
  imports: [Button, Inplace, Select, Textarea, FormsModule],
  host: {
    class: 'group block rounded-xl border-l-2 px-4 py-3 transition-colors',
    '[class.border-primary]': 'active()',
    '[class.bg-surface-800/50]': 'active()',
    '[class.border-transparent]': '!active()',
    '[attr.data-block-id]': 'block().id',
  },
  template: `
    <!-- Time | speaker | text. Wide: three columns, so every text starts at the same place whatever the speaker's name is and
         a long text wraps inside its own column. Narrow: the speaker above the text. -->
    <div class="grid grid-cols-[5.5rem_1fr] gap-x-4 sm:grid-cols-[5.5rem_10.5rem_1fr] sm:items-baseline">
      <p-button
        class="h-fit"
        [label]="clock()"
        [text]="true"
        size="small"
        severity="secondary"
        [ariaLabel]="'Kayda ' + clock() + ' anından itibaren dinle'"
        [pt]="{ root: { class: 'p-0 font-mono text-sm' } }"
        (onClick)="seek.emit(block().startMs)"
      />
      <div class="min-w-0 sm:contents">
        @if (editable()) {
          <p-select
            class="mb-0.5 -ml-1 min-w-0 text-sm font-semibold tracking-wide uppercase"
            [style]="{ '--p-select-color': color(), '--p-select-border-color': 'transparent', '--p-select-background': 'transparent', '--p-select-shadow': 'none' }"
            [options]="speakers()"
            optionLabel="name"
            optionValue="key"
            [ngModel]="block().speakerKey"
            [ariaLabel]="clock() + ' bloğunun konuşmacısı'"
            (onChange)="speakerChange.emit($event.value)"
          />
        } @else {
          <div class="mb-0.5 text-sm font-semibold tracking-wide uppercase" [style.color]="color()">{{ name() }}</div>
        }

        @if (editable()) {
          <!-- Click or Enter on the text opens the editor (PrimeNG's own key handling); confirm and cancel close it from here. -->
          <p-inplace #inplace class="block min-w-0" [pt]="displayPt()" (onActivate)="startEdit()">
            <ng-template #display>
              <p #text class="m-0 rounded leading-relaxed whitespace-pre-wrap text-surface-100">{{ block().text }}</p>
            </ng-template>
            <ng-template #content>
              <div (keydown.escape)="cancel($event)">
                <textarea
                  #editor
                  pTextarea
                  class="text-base! leading-relaxed!"
                  rows="1"
                  [autoResize]="true"
                  [fluid]="true"
                  [value]="block().text"
                  [attr.aria-label]="clock() + ' bloğunun metni'"
                ></textarea>
                <div class="mt-1 flex justify-end gap-1">
                  <p-button icon="pi pi-check" [rounded]="true" size="small" ariaLabel="Değişikliği onayla" (onClick)="confirm()" />
                  <p-button
                    icon="pi pi-times"
                    [text]="true"
                    [rounded]="true"
                    size="small"
                    severity="secondary"
                    ariaLabel="Düzenlemeyi iptal et"
                    (onClick)="cancel()"
                  />
                </div>
              </div>
            </ng-template>
          </p-inplace>
        } @else {
          <p class="m-0 min-w-0 leading-relaxed whitespace-pre-wrap text-surface-100">{{ block().text }}</p>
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
  private readonly inplace = viewChild(Inplace);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /**
   * The display element is PrimeNG's own button-role div; it carries the name that tells what it does. It is a block (PrimeNG's
   * is inline-block, whose baseline is its last line: a long text would hang above the speaker beside it).
   */
  protected readonly displayPt = computed(() => ({
    display: { 'aria-label': 'Metni düzenle: ' + this.block().text, class: 'block! w-fit max-w-full cursor-text rounded hover:bg-surface-800/40' },
  }));

  protected clock(): string {
    return formatClock(this.block().startMs);
  }

  protected startEdit(): void {
    if (!this.editable() || this.editing()) return;
    this.editing.set(true);
    // The textarea is only in the DOM after the next render; a microtask runs before it.
    afterNextRender(
      () => {
        const el = this.editor()?.nativeElement;
        if (!el) return;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      },
      { injector: this.injector },
    );
  }

  protected confirm(): void {
    this.finish(true);
  }

  /** Escape in the editor only gives the edit up; it must not also close a drawer or let go of a selection behind it. */
  protected cancel(event?: Event): void {
    event?.stopPropagation();
    this.finish(false);
  }

  private finish(commit: boolean): void {
    const value = this.editor()?.nativeElement.value ?? this.block().text;
    this.editing.set(false);
    this.inplace()?.active.set(false);
    if (commit && value !== this.block().text) this.textChange.emit(value);
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('.p-inplace-display')?.focus(), { injector: this.injector });
  }
}
