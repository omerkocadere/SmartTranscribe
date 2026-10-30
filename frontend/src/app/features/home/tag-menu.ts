import { Component, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranscriptSummary } from '@core/api/models';
import { trFold } from '@core/format/tr-fold';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { Button } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { InputText } from 'primeng/inputtext';
import { Popover } from 'primeng/popover';

type TagState = 'true' | 'false' | 'mixed';

/**
 * The tags of the catalog, each as a three-state check for the selected recordings (on all, on some, on none), plus a search
 * box that can also create a tag. It only reports the choice; whoever opens it (the bulk bar) passes its own button to `toggle`
 * and does the saving. It stays open after a change so several can follow each other.
 */
@Component({
  selector: 'app-tag-menu',
  imports: [Popover, InputText, Checkbox, Button, FormsModule],
  template: `
    <p-popover ariaLabel="Etiket seç" (onHide)="closed()">
      <div class="flex w-64 max-w-full flex-col gap-2" (keydown)="move($event)">
        <!-- The popover moves focus to its [autofocus] element, so keyboard users can type at once. -->
        <input
          pInputText
          autofocus
          type="text"
          class="w-full"
          autocomplete="off"
          placeholder="Etiket ara ya da oluştur"
          aria-label="Etiket ara ya da oluştur"
          [value]="text()"
          (input)="text.set($any($event.target).value)"
          (keydown.enter)="enter($event)"
        />
        @if (rows().length) {
          <div role="group" aria-label="Etiketler" class="flex max-h-60 flex-col overflow-y-auto">
            @for (tag of rows(); track tag.id) {
              <!-- A checkbox per tag: checked on all of the selected recordings, indeterminate on some. -->
              <label class="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-surface-0 hover:bg-surface-800">
                <!-- Read-only to PrimeNG and driven by the click handler: a click that changes nothing (the request failed, or a change is already on its way) must leave the box as it was. -->
                <p-checkbox
                  [binary]="true"
                  [readonly]="true"
                  [ngModel]="tag.state === 'true'"
                  [indeterminate]="tag.state === 'mixed'"
                  [pt]="tag.pt"
                  (click)="pressed($event, tag.id, tag.state)"
                />
                <span class="min-w-0 flex-1 truncate">{{ tag.name }}</span>
              </label>
            }
          </div>
        }
        @if (newName(); as name) {
          <p-button
            class="block"
            [text]="true"
            size="small"
            [label]="'+ &quot;' + name + '&quot; etiketini oluştur ve ekle'"
            (onClick)="create.emit(name); text.set('')"
          />
        }
        @if (!rows().length && !newName()) {
          <p class="px-2 py-1.5 text-sm text-surface-400">Henüz etiket yok. Bir ad yazıp oluşturabilirsin.</p>
        }
      </div>
    </p-popover>
  `,
})
export class TagMenu {
  private readonly catalog = inject(OrganizerCatalogStore);
  private readonly popover = viewChild.required(Popover);

  /** The selected recordings. Their tags that left the catalog do not count. */
  readonly items = input.required<TranscriptSummary[]>();
  readonly add = output<string>();
  readonly remove = output<string>();
  /** A name that is not a tag yet; the caller creates it and then adds it. */
  readonly create = output<string>();

  protected readonly text = signal('');

  /** Per catalog tag: on all of the selected recordings, on some, or on none. */
  private readonly states = computed(() => {
    const items = this.items();
    return this.catalog.catalog().tags.map((tag) => {
      const count = items.filter((item) => item.tagIds.includes(tag.id)).length;
      const state: TagState = count === 0 ? 'false' : count === items.length ? 'true' : 'mixed';
      // PrimeNG's checkbox draws the dash itself but does not tell assistive technology; the input's own `indeterminate` does.
      return { id: tag.id, name: tag.name, state, pt: { input: { indeterminate: state === 'mixed' } } };
    });
  });

  /** What the search matches, by name. */
  protected readonly rows = computed(() => {
    const needle = trFold(this.text().trim());
    return [...this.states()].filter((t) => trFold(t.name).includes(needle)).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  });

  /** The typed name, when no tag has it yet. */
  protected readonly newName = computed(() => {
    const name = this.text().trim();
    return name && !this.states().some((t) => trFold(t.name) === trFold(name)) ? name : null;
  });

  /** The popover forgets its trigger before it reports closing, so the menu remembers it to hand focus back. */
  private trigger: HTMLElement | null = null;

  toggle(event: Event): void {
    this.trigger = event.currentTarget as HTMLElement;
    this.popover().toggle(event);
  }

  /** The box shows what the recordings have, never what was clicked: the click is cancelled and the new state arrives with the recordings. */
  protected pressed(event: Event, id: string, state: TagState): void {
    event.preventDefault();
    this.choose(id, state);
  }

  /** Half-checked or empty adds to all of them; checked removes from all of them. */
  protected choose(id: string, state: TagState): void {
    if (state === 'true') this.remove.emit(id);
    else this.add.emit(id);
  }

  /** Enter creates the typed name, or else picks the one tag the search narrowed down to. */
  protected enter(event: Event): void {
    event.preventDefault();
    const name = this.newName();
    const only = this.rows();
    if (name) {
      this.create.emit(name);
      this.text.set('');
    } else if (only.length === 1) {
      this.choose(only[0].id, only[0].state);
    }
  }

  /** Escape (or any close) leaves focus inside a popover that is about to vanish; put it back on the trigger. A click elsewhere keeps its own focus. */
  protected closed(): void {
    this.text.set('');
    const active = document.activeElement;
    if (!active || active === document.body || this.popover().container?.contains(active)) this.trigger?.focus();
  }

  /** Arrow keys walk from the search box through the tags and the create row. */
  protected move(event: KeyboardEvent): void {
    const entries = Array.from((event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('input, button'));
    const index = entries.indexOf(document.activeElement as HTMLElement);
    const last = entries.length - 1;
    const inField = document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'text';
    const keys: Record<string, number | null> = {
      ArrowDown: index >= last ? 0 : index + 1,
      ArrowUp: index <= 0 ? last : index - 1,
      Home: inField ? null : 0,
      End: inField ? null : last,
    };
    const next = keys[event.key];
    if (next == null) return;
    entries[next]?.focus();
    event.preventDefault();
  }
}
