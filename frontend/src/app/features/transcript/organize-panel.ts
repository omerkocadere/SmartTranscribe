import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { TONES } from '@core/organizer/tones';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { MultiSelect } from 'primeng/multiselect';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';
import { ManageDialog } from '../organizer/manage-dialog';
import { OrganizationDraft } from './organization-draft';

const NOTE_MAX = 2000;
const COUNTER_FROM = 200;
const LOCALE = 'tr-TR';

interface ColorOption {
  id: string | null;
  name: string;
  hex: string | null;
}

/** Color, tags and note of the open recording; works in every job status, so it sits under the header. */
@Component({
  selector: 'app-organize-panel',
  imports: [FormsModule, Select, MultiSelect, Textarea, Button, ManageDialog],
  host: { class: 'block' },
  template: `
    <section aria-label="Düzenle" class="mb-6 rounded-2xl border border-surface-800 bg-surface-900/60 p-4">
      <div class="grid gap-4 md:grid-cols-2">
        <div class="flex min-w-0 flex-col gap-1.5">
          <label for="org-color" class="text-xs text-surface-400">Renk</label>
          <p-select
            inputId="org-color"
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

        <div class="flex min-w-0 flex-col gap-1.5">
          <label for="org-tags" class="text-xs text-surface-400">Etiketler</label>
          <p-multiselect
            inputId="org-tags"
            [options]="catalog.catalog().tags"
            optionLabel="name"
            optionValue="id"
            display="chip"
            [filter]="true"
            [showToggleAll]="false"
            filterLocale="tr-TR"
            placeholder="Etiket seç"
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
      </div>

      <p-button type="button" class="mt-2 block" label="Renkleri ve etiketleri yönet" severity="secondary" size="small" link (onClick)="managing.set(true)" />
      <app-manage-dialog [(visible)]="managing" />

      <div class="mt-4 flex flex-col gap-1.5">
        <label for="org-note" class="text-xs text-surface-400">Not</label>
        <textarea
          pTextarea
          id="org-note"
          aria-label="Not"
          class="w-full"
          rows="2"
          [autoResize]="true"
          maxlength="2000"
          [ngModel]="draft.value().note"
          (ngModelChange)="draft.setNote($event)"
          [attr.aria-describedby]="remaining() < counterFrom ? 'org-note-left' : null"
        ></textarea>
        <div class="flex items-center justify-between gap-4 text-xs">
          <span id="org-note-left" class="text-surface-400">
            @if (remaining() < counterFrom) {
              {{ remaining() }} karakter kaldı
            }
          </span>
          <span class="flex items-center gap-1.5" aria-live="polite" [class]="saveClass()">
            @switch (draft.saveState()) {
              @case ('pending') { <i class="pi pi-circle-fill text-[0.4rem]" aria-hidden="true"></i> Değişiklik var }
              @case ('saving') { <i class="pi pi-spin pi-spinner text-xs" aria-hidden="true"></i> Kaydediliyor… }
              @case ('saved') { <i class="pi pi-check text-xs" aria-hidden="true"></i> Kaydedildi }
              @case ('error') { <i class="pi pi-exclamation-circle text-xs" aria-hidden="true"></i> Kaydedilemedi, tekrar denenecek }
            }
          </span>
        </div>
      </div>
    </section>
  `,
})
export class OrganizePanel {
  protected readonly draft = inject(OrganizationDraft);
  protected readonly catalog = inject(OrganizerCatalogStore);
  private readonly messages = inject(MessageService);

  protected readonly counterFrom = COUNTER_FROM;

  /** What is typed in the tag filter right now. */
  protected readonly typedTag = signal('');
  protected readonly creatingTag = signal(false);
  /** The manage dialog is open. */
  protected readonly managing = signal(false);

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
    const same = (a: string) => a.toLocaleLowerCase(LOCALE) === name.toLocaleLowerCase(LOCALE);
    return name && !this.catalog.catalog().tags.some(t => same(t.name)) ? name : null;
  });

  constructor() {
    this.catalog.load().catch(() =>
      this.messages.add({ severity: 'warn', summary: 'Renkler ve etiketler yüklenemedi', detail: 'Sayfayı yenileyince tekrar denenir.' }),
    );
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
