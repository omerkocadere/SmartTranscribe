import { HttpErrorResponse } from '@angular/common/http';
import { afterEveryRender, afterNextRender, Component, computed, ElementRef, inject, Injector, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { trFold } from '@core/format/tr-fold';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { TONES } from '@core/organizer/tones';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { MultiSelect } from 'primeng/multiselect';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { OrganizationDraft } from './organization-draft';

const NOTE_MAX = 2000;
const COUNTER_FROM = 200;

interface ColorOption {
  id: string | null;
  name: string;
  hex: string | null;
}

/** A small card with the color, tags and note of the open recording; works in every job status. */
@Component({
  selector: 'app-organize-panel',
  imports: [FormsModule, Select, MultiSelect, Textarea, Button],
  host: { class: 'block' },
  template: `
    <section aria-labelledby="org-title" class="rounded-2xl border border-surface-800 bg-surface-900/60 p-4">
      <h2 id="org-title" class="mb-3 font-display text-xl text-surface-0">Düzenleme</h2>

      <div class="flex flex-col gap-3">
        <div class="flex min-w-0 flex-col gap-1">
          <label for="org-color" class="text-sm text-surface-400">Renk</label>
          <p-select
            inputId="org-color"
            ariaLabel="Renk"
            [options]="colorOptions()"
            optionLabel="name"
            optionValue="id"
            [ngModel]="draft.value().colorId"
            (ngModelChange)="draft.setColor($event)"
            placeholder="Yok"
            filterLocale="tr-TR"
            fluid
          >
            <ng-template #selectedItem let-option>
              <span class="flex items-center gap-2">
                <span
                  class="size-2.5 shrink-0 rounded-full"
                  [class.border]="!option.hex"
                  [class.border-surface-500]="!option.hex"
                  [style.background]="option.hex"
                  aria-hidden="true"
                ></span>
                {{ option.name }}
              </span>
            </ng-template>
            <ng-template #item let-option>
              <span class="flex items-center gap-2">
                <span
                  class="size-2.5 shrink-0 rounded-full"
                  [class.border]="!option.hex"
                  [class.border-surface-500]="!option.hex"
                  [style.background]="option.hex"
                  aria-hidden="true"
                ></span>
                {{ option.name }}
              </span>
            </ng-template>
          </p-select>
        </div>

        <div class="flex min-w-0 flex-col gap-1">
          <label for="org-tags" class="text-sm text-surface-400">Etiketler</label>
          <p-multiselect
            inputId="org-tags"
            [options]="catalog.catalog().tags"
            optionLabel="name"
            optionValue="id"
            display="chip"
            [filter]="true"
            [autofocusFilter]="true"
            filterPlaceHolder="Etiket ara ya da oluştur"
            ariaFilterLabel="Etiket ara"
            [showToggleAll]="false"
            filterLocale="tr-TR"
            placeholder="Etiket seç"
            [pt]="chipPt"
            [ngModel]="draft.value().tagIds"
            (ngModelChange)="changeTags($event)"
            (onFilter)="typedTag.set($event.filter ?? '')"
            (onPanelHide)="typedTag.set('')"
            fluid
          >
            <ng-template #footer>
              @if (creatableName(); as name) {
                <div class="p-2">
                  <p-button
                    type="button"
                    icon="pi pi-plus"
                    [label]="'&quot;' + name + '&quot; etiketini oluştur'"
                    [loading]="creatingTag()"
                    severity="secondary"
                    size="small"
                    text
                    fluid
                    (onClick)="createTag(name)"
                  />
                </div>
              }
            </ng-template>
          </p-multiselect>
        </div>

        <div #noteActions class="flex flex-col items-start gap-1">
          @if (editing()) {
            <label for="org-note" class="text-sm text-surface-400">Not</label>
            <!-- Saved as it is typed (800 ms after the last key); Tamam or Esc only closes the editor. -->
            <textarea
              #noteField
              pTextarea
              id="org-note"
              aria-label="Not"
              class="w-full"
              rows="2"
              [autoResize]="true"
              maxlength="2000"
              [ngModel]="draft.value().note"
              (ngModelChange)="draft.setNote($event)"
              (keydown.escape)="closeNote(false, $event)"
              [attr.aria-describedby]="remaining() < counterFrom ? 'org-note-left' : null"
            ></textarea>
            <div data-note-actions class="flex w-full items-center justify-between gap-2">
              <span id="org-note-left" class="text-sm text-surface-400">
                @if (remaining() < counterFrom) {
                  {{ remaining() }} karakter kaldı
                }
              </span>
              <p-button type="button" label="Tamam" size="small" text (onClick)="closeNote(true)" />
            </div>
          } @else if (draft.value().note) {
            <span class="text-sm text-surface-400">Not</span>
            <p data-note-text class="w-full text-sm break-words whitespace-pre-line text-surface-100">{{ draft.value().note }}</p>
            <div data-note-actions class="flex w-full justify-end">
              <p-button type="button" icon="pi pi-pencil" label="Düzenle" ariaLabel="Notu düzenle" size="small" text (onClick)="openNote()" />
            </div>
          } @else {
            <div data-note-actions class="flex w-full justify-end">
              <p-button type="button" label="+ Not ekle" size="small" text (onClick)="openNote()" />
            </div>
          }
        </div>
      </div>

      <div class="mt-2">
        <span class="flex items-center gap-1.5 text-sm" aria-live="polite" [class]="saveClass()">
          @switch (draft.saveState()) {
            @case ('pending') { <i class="pi pi-circle-fill text-[0.4rem]" aria-hidden="true"></i> Değişiklik var }
            @case ('saving') { <i class="pi pi-spin pi-spinner text-sm" aria-hidden="true"></i> Kaydediliyor… }
            @case ('saved') { <i class="pi pi-check text-sm" aria-hidden="true"></i> Kaydedildi }
            @case ('error') { <i class="pi pi-exclamation-circle text-sm" aria-hidden="true"></i> Kaydedilemedi, tekrar denenecek }
          }
        </span>
      </div>
    </section>
  `,
})
export class OrganizePanel {
  protected readonly draft = inject(OrganizationDraft);
  protected readonly catalog = inject(OrganizerCatalogStore);
  private readonly messages = inject(MessageService);

  protected readonly counterFrom = COUNTER_FROM;
  /** A chip's remove icon is a focusable button; PrimeNG names it "Kaldır" for every tag, which says nothing about what goes. */
  protected readonly chipPt = {
    pcChip: { removeIcon: { 'aria-label': 'Etiketi kaldır' } },
    // The tick box of each option holds a focusable input (tabindex -1) inside the option, which is already the control: axe
    // nested-interactive. The option takes the click; the box is drawn without its input.
    pcOptionCheckbox: { input: { class: 'hidden!' } },
  };

  /** What is typed in the tag filter right now. */
  protected readonly typedTag = signal('');
  protected readonly creatingTag = signal(false);

  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly noteField = viewChild<ElementRef<HTMLTextAreaElement>>('noteField');
  private readonly noteActions = viewChild<ElementRef<HTMLElement>>('noteActions');
  /**
   * The note is being edited. A note is read as plain text until "Düzenle" (or "+ Not ekle") opens the editor, which
   * stays open until Tamam or Esc, so clearing the text does not swap the field for a button under the cursor.
   */
  protected readonly editing = signal(false);

  protected readonly colorOptions = computed<ColorOption[]>(() => [
    { id: null, name: 'Yok', hex: null },
    ...this.catalog.catalog().colors.map(c => ({ id: c.id, name: c.name, hex: TONES[c.tone].hex })),
  ]);

  protected readonly remaining = computed(() => NOTE_MAX - this.draft.value().note.length);

  protected readonly saveClass = computed(() =>
    this.draft.saveState() === 'error' ? 'text-red-300' : this.draft.saveState() === 'saved' ? 'text-emerald-300' : 'text-surface-400',
  );

  /** The typed name, when it can become a new tag (no tag has that name yet). */
  protected readonly creatableName = computed(() => {
    const name = this.typedTag().trim();
    // Same matching as the list search and the bulk tag menu: case and accents do not count.
    const same = (a: string) => trFold(a) === trFold(name);
    return name && !this.catalog.catalog().tags.some(t => same(t.name)) ? name : null;
  });

  constructor() {
    this.catalog.load().catch(() =>
      this.messages.add({ severity: 'warn', summary: 'Renkler ve etiketler yüklenemedi', detail: 'Sayfayı yenileyince tekrar denenir.' }),
    );

    // PrimeNG's icon marks a chip's remove button `aria-hidden` (its own host binding, set once, after any pass-through attribute), which
    // hides a focusable button from assistive technology (axe: aria-hidden-focus). The button is shown to them again once it is in the page.
    afterEveryRender(() => {
      this.host.nativeElement.querySelectorAll('.p-chip-remove-icon[aria-hidden="true"]').forEach(icon => icon.removeAttribute('aria-hidden'));
    });
  }

  protected openNote(): void {
    this.editing.set(true);
    afterNextRender(() => this.noteField()?.nativeElement.focus(), { injector: this.injector });
  }

  /**
   * Back to reading. Tamam (`save`) also sends what is still waiting for the 800 ms; Esc leaves that to the autosave.
   * Focus goes to the button that reopens the editor ("Düzenle", or "+ Not ekle" for an empty note).
   */
  protected closeNote(save: boolean, event?: Event): void {
    event?.preventDefault();
    this.editing.set(false);
    if (save) void this.draft.flushNow();
    afterNextRender(() => this.noteActions()?.nativeElement.querySelector('button')?.focus(), { injector: this.injector });
  }



  /** The multiselect reports the whole list; the draft takes one tag at a time. */
  protected changeTags(ids: string[]): void {
    const current = this.draft.value().tagIds;
    current.filter(id => !ids.includes(id)).forEach(id => this.draft.removeTag(id));
    ids.filter(id => !current.includes(id)).forEach(id => this.draft.addTag(id));
  }

  /** The name was typed in the tag filter: create it, then put it on this recording. */
  protected async createTag(name: string): Promise<void> {
    this.creatingTag.set(true);
    try {
      const tag = await this.catalog.createTag(name);
      this.draft.addTag(tag.id);
      // The button that was pressed is gone with the typed name; focus would fall to the page. The panel is still open: back to its search box.
      this.host.nativeElement.ownerDocument.querySelector<HTMLInputElement>('.p-multiselect-overlay input[role="searchbox"]')?.focus();
    } catch (error) {
      // A refusal arrives as a plain Error with the server's Turkish message; a failed refresh after the
      // tag was created arrives as the raw HTTP error, whose message is English.
      const refused = error instanceof Error && !(error instanceof HttpErrorResponse);
      this.messages.add(
        refused
          ? { severity: 'error', summary: 'Etiket oluşturulamadı', detail: error.message }
          : { severity: 'warn', summary: 'Etiket oluşturuldu', detail: 'Etiket oluşturuldu, ancak liste yenilenemedi.' },
      );
    } finally {
      this.creatingTag.set(false);
    }
  }
}
