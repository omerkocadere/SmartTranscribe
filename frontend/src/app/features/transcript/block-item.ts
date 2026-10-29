import { afterNextRender, Component, ElementRef, inject, Injector, input, output, signal, viewChild } from '@angular/core';
import { TranscriptBlock } from '@core/api/models';
import { formatClock } from '@core/format/time';
import { FormsModule } from '@angular/forms';
import { Button } from 'primeng/button';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';

export interface SpeakerOption {
  key: string;
  name: string;
}

@Component({
  selector: 'app-block-item',
  imports: [Button, Select, Textarea, FormsModule],
  host: {
    class: 'group block rounded-xl border-l-2 px-4 py-3 transition-colors',
    '[class.border-primary]': 'active()',
    '[class.bg-surface-800/50]': 'active()',
    '[class.border-transparent]': '!active()',
    '[attr.data-block-id]': 'block().id',
  },
  template: `
    <div class="grid grid-cols-[5.5rem_1fr] gap-x-4">
      <p-button
        class="h-fit"
        [label]="clock()"
        [text]="true"
        size="small"
        severity="secondary"
        [ariaLabel]="'Kayda ' + clock() + ' anından itibaren dinle'"
        [pt]="{ root: { class: 'p-0 font-mono text-xs' } }"
        (onClick)="seek.emit(block().startMs)"
      />
      <div class="min-w-0">
        @if (editable()) {
          <p-select
            class="mb-0.5 -ml-1 text-xs font-semibold tracking-wide uppercase"
            size="small"
            [style]="{ '--p-select-color': color(), '--p-select-border-color': 'transparent', '--p-select-background': 'transparent', '--p-select-shadow': 'none' }"
            [options]="speakers()"
            optionLabel="name"
            optionValue="key"
            [ngModel]="block().speakerKey"
            [ariaLabel]="clock() + ' bloğunun konuşmacısı'"
            (onChange)="speakerChange.emit($event.value)"
          />
        } @else {
          <div class="mb-0.5 text-xs font-semibold tracking-wide uppercase" [style.color]="color()">{{ name() }}</div>
        }

        @if (editing()) {
          <div (keydown.escape)="cancel()">
            <textarea
              #editor
              pTextarea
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
        } @else {
          <!-- Click-to-edit text: it has to stay a paragraph (the line breaks, the text selection), so it gets the button role by hand. -->
          <p
            #text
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
  private readonly text = viewChild<ElementRef<HTMLElement>>('text');
  private readonly injector = inject(Injector);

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

  protected cancel(): void {
    this.finish(false);
  }

  private finish(commit: boolean): void {
    const value = this.editor()?.nativeElement.value ?? this.block().text;
    this.editing.set(false);
    if (commit && value !== this.block().text) this.textChange.emit(value);
    afterNextRender(() => this.text()?.nativeElement.focus(), { injector: this.injector });
  }
}
