import { afterNextRender, Component, computed, effect, inject, Injector, model, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ColorTone, OrganizerColor, OrganizerTag, TranscriptSummary } from '@core/api/models';
import { TranscriptsApi } from '@core/api/transcripts-api';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { TONES } from '@core/organizer/tones';
import { ConfirmationService } from 'primeng/api';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { SelectButton } from 'primeng/selectbutton';
import { lastValueFrom } from 'rxjs';

const LOCALE = 'tr';
const MAX_COLORS = 10;
const COLOR_NAME_MAX = 24;
const TAG_NAME_MAX = 32;
const EMPTY_NAME = 'Ad boş olamaz.';
/** The change went through but the list could not be fetched again, so the server and this screen may differ. */
const NOT_REFRESHED = 'Kaydedildi, ancak liste yenilenemedi.';
const TONE_KEYS = Object.keys(TONES) as ColorTone[];

interface ToneOption {
  value: ColorTone;
  label: string;
  hex: string;
  /** Another color already has this tone. */
  disabled: boolean;
}

interface ColorRow {
  color: OrganizerColor;
  /** The tone the palette shows: the chosen one while its change is still on its way. */
  tone: ColorTone;
  tones: ToneOption[];
  first: boolean;
  last: boolean;
}

interface TagRow {
  tag: OrganizerTag;
  /** Recordings that have the tag; null while (or if never) unknown, so no count is shown. */
  uses: number | null;
}

/** The first of `base`, `base 2`, `base 3`… that no one of `taken` has (case-insensitive, Turkish rules). */
function freeName(base: string, taken: string[]): string {
  const used = new Set(taken.map((n) => n.toLocaleLowerCase(LOCALE)));
  for (let i = 1; ; i++) {
    const name = i === 1 ? base : `${base} ${i}`;
    if (!used.has(name.toLocaleLowerCase(LOCALE))) return name;
  }
}

/**
 * Create, rename, reorder and delete colors and tags. There is no save button: every change goes to the server at once
 * (a name on Enter or when the field loses focus). The shared catalog updates, so the pickers behind the dialog follow.
 */
@Component({
  selector: 'app-manage-dialog',
  imports: [FormsModule, Dialog, Button, InputText, SelectButton],
  template: `
    <p-dialog header="Renkleri ve etiketleri yönet" [(visible)]="visible" [modal]="true" [style]="{ width: '40rem', maxWidth: '95vw' }">
      <div class="flex flex-col gap-8">
        <section aria-labelledby="manage-colors-title">
          <h3 id="manage-colors-title" class="mb-3 text-sm font-medium text-surface-300">Renkler</h3>
          <ul class="flex flex-col gap-4">
            @for (row of colorRows(); track row.color.id) {
              <li [attr.data-row]="row.color.name">
                <div class="flex items-center gap-1">
                  <input
                    #field
                    pInputText
                    class="min-w-0 flex-1"
                    [id]="'manage-color-' + row.color.id"
                    aria-label="Renk adı"
                    [attr.maxlength]="colorNameMax"
                    [value]="row.color.name"
                    (keydown.enter)="renameColor(row.color, field)"
                    (keydown.escape)="revert(field, row.color.name, $event)"
                    (blur)="renameColor(row.color, field)"
                  />
                  <p-button
                    type="button"
                    icon="pi pi-arrow-up"
                    [ariaLabel]="'Yukarı taşı: ' + row.color.name"
                    severity="secondary"
                    text
                    rounded
                    [disabled]="row.first"
                    (onClick)="move(row.color, -1)"
                  />
                  <p-button
                    type="button"
                    icon="pi pi-arrow-down"
                    [ariaLabel]="'Aşağı taşı: ' + row.color.name"
                    severity="secondary"
                    text
                    rounded
                    [disabled]="row.last"
                    (onClick)="move(row.color, 1)"
                  />
                  <p-button
                    type="button"
                    icon="pi pi-trash"
                    [ariaLabel]="'Sil: ' + row.color.name"
                    severity="danger"
                    text
                    rounded
                    (onClick)="confirmDeleteColor(row.color)"
                  />
                </div>
                <p-selectbutton
                  class="mt-2 block"
                  [options]="row.tones"
                  optionLabel="label"
                  optionValue="value"
                  optionDisabled="disabled"
                  [allowEmpty]="false"
                  size="small"
                  [ngModel]="row.tone"
                  (ngModelChange)="changeTone(row.color, $event)"
                >
                  <ng-template #item let-option>
                    <span class="block size-3.5 rounded-full" [style.background]="option.hex" aria-hidden="true"></span>
                  </ng-template>
                </p-selectbutton>
                @if (errors()['c:' + row.color.id]; as message) {
                  <p role="alert" class="mt-1 text-xs text-red-300">{{ message }}</p>
                }
              </li>
            }
          </ul>
          @if (errors()['colors']; as message) {
            <p role="alert" class="mt-2 text-xs text-red-300">{{ message }}</p>
          }
          <p-button
            type="button"
            class="mt-3 block"
            label="+ Yeni renk"
            severity="secondary"
            size="small"
            outlined
            [disabled]="colorRows().length >= maxColors"
            (onClick)="addColor()"
          />
        </section>

        <section aria-labelledby="manage-tags-title">
          <h3 id="manage-tags-title" class="mb-3 text-sm font-medium text-surface-300">Etiketler</h3>
          <ul class="flex flex-col gap-3">
            @for (row of tagRows(); track row.tag.id) {
              <li [attr.data-row]="row.tag.name">
                <div class="flex items-center gap-2">
                  <input
                    #field
                    pInputText
                    class="min-w-0 flex-1"
                    [id]="'manage-tag-' + row.tag.id"
                    aria-label="Etiket adı"
                    [attr.maxlength]="tagNameMax"
                    [value]="row.tag.name"
                    (keydown.enter)="renameTag(row.tag, field)"
                    (keydown.escape)="revert(field, row.tag.name, $event)"
                    (blur)="renameTag(row.tag, field)"
                  />
                  @if (row.uses !== null) {
                    <span class="shrink-0 text-xs text-surface-400">{{ row.uses }} kayıtta</span>
                  }
                  <p-button
                    type="button"
                    icon="pi pi-trash"
                    [ariaLabel]="'Sil: ' + row.tag.name"
                    severity="danger"
                    text
                    rounded
                    (onClick)="confirmDeleteTag(row.tag, row.uses)"
                  />
                </div>
                @if (errors()['t:' + row.tag.id]; as message) {
                  <p role="alert" class="mt-1 text-xs text-red-300">{{ message }}</p>
                }
              </li>
            }
          </ul>
          @if (errors()['tags']; as message) {
            <p role="alert" class="mt-2 text-xs text-red-300">{{ message }}</p>
          }
          <p-button type="button" class="mt-3 block" label="+ Yeni etiket" severity="secondary" size="small" outlined (onClick)="addTag()" />
        </section>
      </div>
    </p-dialog>
  `,
})
export class ManageDialog {
  private readonly catalog = inject(OrganizerCatalogStore);
  private readonly api = inject(TranscriptsApi);
  private readonly confirm = inject(ConfirmationService);
  private readonly injector = inject(Injector);

  readonly visible = model<boolean>(false);

  protected readonly maxColors = MAX_COLORS;
  protected readonly colorNameMax = COLOR_NAME_MAX;
  protected readonly tagNameMax = TAG_NAME_MAX;

  /** Error text by row (`c:<id>`, `t:<id>`) or section (`colors`, `tags`). */
  protected readonly errors = signal<Record<string, string>>({});
  /** Tones picked whose request has not finished yet, by color id. */
  private readonly pendingTones = signal<Record<string, ColorTone>>({});
  /** All recordings, fetched when the dialog opens, for the counts. Null while unknown. */
  private readonly usage = signal<TranscriptSummary[] | null>(null);
  /** What is being saved right now: a second change to the same thing waits for the first (blur follows Enter). */
  private readonly busy = new Set<string>();

  protected readonly colorRows = computed<ColorRow[]>(() => {
    const colors = this.catalog.catalog().colors;
    const pending = this.pendingTones();
    return colors.map((color, i) => {
      const taken = new Set(colors.filter((c) => c.id !== color.id).map((c) => pending[c.id] ?? c.tone));
      return {
        color,
        tone: pending[color.id] ?? color.tone,
        tones: TONE_KEYS.map((value) => ({ value, label: TONES[value].label, hex: TONES[value].hex, disabled: taken.has(value) })),
        first: i === 0,
        last: i === colors.length - 1,
      };
    });
  });

  protected readonly tagRows = computed<TagRow[]>(() => {
    const usage = this.usage();
    return [...this.catalog.catalog().tags]
      .sort((a, b) => a.name.localeCompare(b.name, LOCALE))
      .map((tag) => ({ tag, uses: usage ? usage.filter((t) => t.tagIds.includes(tag.id)).length : null }));
  });

  constructor() {
    effect(() => {
      if (this.visible()) untracked(() => void this.loadUsage());
    });
  }

  private colorUses(id: string): number | null {
    return this.usage()?.filter((t) => t.colorId === id).length ?? null;
  }

  private async loadUsage(): Promise<void> {
    this.usage.set(null);
    this.errors.set({});
    try {
      this.usage.set(await lastValueFrom(this.api.list()));
    } catch {
      // The dialog works without the counts; the delete question just does not name a number.
    }
  }

  /** Escape in a name field only gives the field up; it must not also close the dialog. */
  protected revert(field: HTMLInputElement, name: string, event: Event): void {
    event.stopPropagation();
    field.value = name;
  }

  protected renameColor(color: OrganizerColor, field: HTMLInputElement): Promise<void> {
    return this.rename(`c:${color.id}`, color.name, field, (name) => this.catalog.updateColor(color.id, name, color.tone));
  }

  protected renameTag(tag: OrganizerTag, field: HTMLInputElement): Promise<void> {
    return this.rename(`t:${tag.id}`, tag.name, field, (name) => this.catalog.renameTag(tag.id, name));
  }

  private async rename(key: string, current: string, field: HTMLInputElement, save: (name: string) => Promise<unknown>): Promise<void> {
    if (this.busy.has(key)) return;
    const name = field.value.trim();
    if (name === current) {
      field.value = current;
      return;
    }
    if (!name) {
      field.value = current;
      this.setError(key, EMPTY_NAME);
      return;
    }
    await this.run(key, key, () => save(name), () => (field.value = current));
  }

  protected async changeTone(color: OrganizerColor, tone: ColorTone | null): Promise<void> {
    const key = `c:${color.id}`;
    if (!tone || tone === color.tone || this.busy.has(key)) return;
    this.pendingTones.update((p) => ({ ...p, [color.id]: tone }));
    try {
      await this.run(key, key, () => this.catalog.updateColor(color.id, color.name, tone));
    } finally {
      // Back to what the catalog says: the new tone after a success, the old one after a refusal.
      this.pendingTones.update(({ [color.id]: _, ...rest }) => rest);
    }
  }

  protected async move(color: OrganizerColor, by: -1 | 1): Promise<void> {
    const ids = this.catalog.catalog().colors.map((c) => c.id);
    const from = ids.indexOf(color.id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= ids.length) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    await this.run('colors', `c:${color.id}`, () => this.catalog.reorderColors(ids));
  }

  protected async addColor(): Promise<void> {
    const colors = this.catalog.catalog().colors;
    const used = new Set(colors.map((c) => c.tone));
    const tone = TONE_KEYS.find((t) => !used.has(t));
    if (!tone || colors.length >= MAX_COLORS) return;
    const name = freeName('Yeni renk', colors.map((c) => c.name));
    const created = await this.run<OrganizerColor>('colors', 'colors', () => this.catalog.createColor(name, tone));
    if (created) this.focusName('color', created.id);
  }

  protected async addTag(): Promise<void> {
    const name = freeName('Yeni etiket', this.catalog.catalog().tags.map((t) => t.name));
    const created = await this.run<OrganizerTag>('tags', 'tags', () => this.catalog.createTag(name));
    if (created) this.focusName('tag', created.id);
  }

  protected confirmDeleteColor(color: OrganizerColor): void {
    this.confirmDelete('Renk silinsin mi?', color.name, 'renk', this.colorUses(color.id), () =>
      this.run('colors', `c:${color.id}`, () => this.catalog.deleteColor(color.id)),
    );
  }

  protected confirmDeleteTag(tag: OrganizerTag, uses: number | null): void {
    this.confirmDelete('Etiket silinsin mi?', tag.name, 'etiket', uses, () =>
      this.run('tags', `t:${tag.id}`, () => this.catalog.deleteTag(tag.id)),
    );
  }

  private confirmDelete(header: string, name: string, what: string, uses: number | null, accept: () => Promise<unknown>): void {
    const message =
      uses === null
        ? `‘${name}’ silinecek. Kayıtlar silinmez, yalnızca bu ${what} kalkar.`
        : uses === 0
          ? `‘${name}’ hiçbir kayıtta kullanılmıyor.`
          : `‘${name}’ ${uses} kayıtta kullanılıyor. Kayıtlar silinmez, yalnızca bu ${what} kalkar.`;
    this.confirm.confirm({
      header,
      message,
      icon: 'pi pi-trash',
      acceptLabel: 'Sil',
      rejectLabel: 'Vazgeç',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => void accept(),
    });
  }

  /**
   * Runs one change. `busyKey` keeps the same thing from being saved twice at once; a refusal puts its message under `errorKey`
   * (and calls `onRefused`), and a change that went through but could not be reloaded says so instead.
   * Resolves with the result, or null when nothing was done.
   */
  private async run<T>(busyKey: string, errorKey: string, action: () => Promise<T>, onRefused?: () => void): Promise<T | null> {
    if (this.busy.has(busyKey)) return null;
    this.busy.add(busyKey);
    this.setError(errorKey, null);
    try {
      return await action();
    } catch (error) {
      // A refusal is a plain Error with the server's Turkish message; a failed reload after the change is the raw HTTP error.
      if (error instanceof Error) {
        onRefused?.();
        this.setError(errorKey, error.message);
      } else {
        this.setError(errorKey, NOT_REFRESHED);
      }
      return null;
    } finally {
      this.busy.delete(busyKey);
    }
  }

  private setError(key: string, message: string | null): void {
    this.errors.update(({ [key]: _, ...rest }) => (message ? { ...rest, [key]: message } : rest));
  }

  /** The new row exists after the next render; its name is selected so typing replaces the placeholder. */
  private focusName(kind: 'color' | 'tag', id: string): void {
    afterNextRender(
      () => {
        const field = document.getElementById(`manage-${kind}-${id}`) as HTMLInputElement | null;
        field?.focus();
        field?.select();
      },
      { injector: this.injector },
    );
  }
}
