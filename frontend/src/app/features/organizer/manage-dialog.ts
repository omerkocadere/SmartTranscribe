import { afterNextRender, Component, computed, effect, inject, Injector, model, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ColorTone, OrganizerColor, OrganizerTag, TranscriptSummary } from '@core/api/models';
import { TranscriptsApi } from '@core/api/transcripts-api';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { TONES } from '@core/organizer/tones';
import { rememberFocus } from '@core/ui/focus-return';
import { ReducedMotion } from '@core/ui/reduced-motion';
import { ConfirmationService } from 'primeng/api';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { SelectButton } from 'primeng/selectbutton';
import { Skeleton } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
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
  imports: [FormsModule, Dialog, Button, InputText, SelectButton, Skeleton, TableModule],
  template: `
    <p-dialog
      header="Renkleri ve etiketleri yönet"
      [(visible)]="visible"
      [modal]="true"
      [style]="{ width: '50rem', maxWidth: '95vw' }"
      closeAriaLabel="Kapat"
      (onHide)="closed.emit()"
    >
      <div class="flex flex-col gap-8">
        <section aria-labelledby="manage-colors-title">
          <h2 id="manage-colors-title" class="mb-3 text-sm font-medium text-surface-300">Renkler</h2>
          <p-table [value]="colorRows()" [rowTrackBy]="trackColor" size="small" [pt]="colorsTablePt">
            <ng-template #header>
              <tr>
                <th>Ad</th>
                <th>Ton</th>
                <th><span class="sr-only">Sıra</span></th>
                <th><span class="sr-only">Sil</span></th>
              </tr>
            </ng-template>
            <ng-template #body let-row>
              <tr [attr.data-row]="row.color.name">
                <td class="align-top">
                  <input
                    #field
                    pInputText
                    class="w-40"
                    [id]="'manage-color-' + row.color.id"
                    aria-label="Renk adı"
                    [attr.maxlength]="colorNameMax"
                    [value]="row.color.name"
                    (keydown.enter)="renameColor(row.color, field)"
                    (keydown.escape)="revert(field, row.color.name, $event)"
                    (blur)="renameColor(row.color, field)"
                  />
                  @if (errors()['c:' + row.color.id]; as message) {
                    <p role="alert" class="mt-1 text-sm text-red-300">{{ message }}</p>
                  }
                </td>
                <td class="align-top">
                  <span class="sr-only" [id]="'manage-tone-' + row.color.id">Ton: {{ row.color.name }}</span>
                  <p-selectbutton
                    [options]="row.tones"
                    optionLabel="label"
                    optionValue="value"
                    optionDisabled="disabled"
                    [allowEmpty]="false"
                    [ariaLabelledBy]="'manage-tone-' + row.color.id"
                    size="small"
                    [ngModel]="row.tone"
                    (ngModelChange)="changeTone(row.color, $event)"
                  >
                    <ng-template #item let-option>
                      <span class="block size-3.5 rounded-full" [style.background]="option.hex" aria-hidden="true"></span>
                    </ng-template>
                  </p-selectbutton>
                </td>
                <td class="align-top whitespace-nowrap">
                  <p-button
                    type="button"
                    icon="pi pi-arrow-up"
                    [ariaLabel]="'Yukarı taşı: ' + row.color.name"
                    severity="secondary"
                    size="small"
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
                    size="small"
                    text
                    rounded
                    [disabled]="row.last"
                    (onClick)="move(row.color, 1)"
                  />
                </td>
                <td class="align-top">
                  <p-button
                    type="button"
                    icon="pi pi-trash"
                    [ariaLabel]="'Sil: ' + row.color.name"
                    severity="danger"
                    size="small"
                    text
                    rounded
                    (onClick)="confirmDeleteColor(row.color)"
                  />
                </td>
              </tr>
            </ng-template>
          </p-table>
          @if (errors()['colors']; as message) {
            <p role="alert" class="mt-2 text-sm text-red-300">{{ message }}</p>
          }
          <p-button
            type="button"
            class="mt-3 block"
            data-add="color"
            label="+ Yeni renk"
            severity="secondary"
            size="small"
            outlined
            [disabled]="colorRows().length >= maxColors"
            (onClick)="addColor()"
          />
        </section>

        <section aria-labelledby="manage-tags-title">
          <h2 id="manage-tags-title" class="mb-3 text-sm font-medium text-surface-300">Etiketler</h2>
          @if (tagRows().length) {
            <p-table [value]="tagRows()" [rowTrackBy]="trackTag" size="small" [pt]="tagsTablePt">
              <ng-template #header>
                <tr>
                  <th>Ad</th>
                  <th>Kayıt</th>
                  <th><span class="sr-only">Sil</span></th>
                </tr>
              </ng-template>
              <ng-template #body let-row>
                <tr [attr.data-row]="row.tag.name">
                  <td class="w-full align-top">
                    <input
                      #field
                      pInputText
                      class="w-full"
                      [id]="'manage-tag-' + row.tag.id"
                      aria-label="Etiket adı"
                      [attr.maxlength]="tagNameMax"
                      [value]="row.tag.name"
                      (keydown.enter)="renameTag(row.tag, field)"
                      (keydown.escape)="revert(field, row.tag.name, $event)"
                      (blur)="renameTag(row.tag, field)"
                    />
                    @if (errors()['t:' + row.tag.id]; as message) {
                      <p role="alert" class="mt-1 text-sm text-red-300">{{ message }}</p>
                    }
                  </td>
                  <td class="pt-[9px] align-top text-sm whitespace-nowrap text-surface-400">
                    @if (usageLoading()) {
                      <p-skeleton width="4.5rem" height="1rem" [animation]="animation()" />
                    } @else if (row.uses !== null) {
                      {{ row.uses }} kayıtta
                    }
                  </td>
                  <td class="align-top">
                    <p-button
                      type="button"
                      icon="pi pi-trash"
                      [ariaLabel]="'Sil: ' + row.tag.name"
                      severity="danger"
                      size="small"
                      text
                      rounded
                      (onClick)="confirmDeleteTag(row.tag, row.uses)"
                    />
                  </td>
                </tr>
              </ng-template>
            </p-table>
          } @else {
            <p class="text-sm text-surface-400">Henüz etiket yok.</p>
          }
          @if (errors()['tags']; as message) {
            <p role="alert" class="mt-2 text-sm text-red-300">{{ message }}</p>
          }
          <p-button type="button" class="mt-3 block" data-add="tag" label="+ Yeni etiket" severity="secondary" size="small" outlined (onClick)="addTag()" />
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
  /** The dialog is gone (after its closing animation): the opener can take focus back. */
  readonly closed = output<void>();

  protected readonly colorsTablePt = { table: { 'aria-labelledby': 'manage-colors-title' } };
  protected readonly tagsTablePt = { table: { 'aria-labelledby': 'manage-tags-title' } };
  /** Rows are kept by id, so a field being typed in survives the catalog reloading after another row's change. */
  protected readonly trackColor = (_: number, row: ColorRow) => row.color.id;
  protected readonly trackTag = (_: number, row: TagRow) => row.tag.id;

  protected readonly maxColors = MAX_COLORS;
  protected readonly colorNameMax = COLOR_NAME_MAX;
  protected readonly tagNameMax = TAG_NAME_MAX;

  /** Error text by row (`c:<id>`, `t:<id>`) or section (`colors`, `tags`). */
  protected readonly errors = signal<Record<string, string>>({});
  /** Tones picked whose request has not finished yet, by color id. */
  private readonly pendingTones = signal<Record<string, ColorTone>>({});
  /** All recordings, fetched when the dialog opens, for the counts. Null while unknown. */
  private readonly usage = signal<TranscriptSummary[] | null>(null);
  /** The recordings are on their way: the counts show a skeleton. A failed fetch ends it with no counts. */
  protected readonly usageLoading = signal(false);
  protected readonly animation = inject(ReducedMotion).skeletonAnimation;
  /** Structure changes (create, delete, reorder) being saved right now: a second click meanwhile does nothing. */
  private readonly busy = new Set<string>();
  /** The changes to one row (name, tone) run one after the other, so none is lost and each sees what the one before saved. */
  private readonly chains = new Map<string, Promise<unknown>>();
  /** The name of the last rename waiting or running, by row: a repeat of it (blur right after Enter) is not sent again. */
  private readonly queuedNames = new Map<string, string>();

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
    this.usageLoading.set(true);
    try {
      this.usage.set(await lastValueFrom(this.api.list()));
    } catch {
      // The dialog works without the counts; the delete question just does not name a number.
    } finally {
      this.usageLoading.set(false);
    }
  }

  /**
   * Escape in a name field with a typed name only gives that name up; it must not also close the dialog. With nothing typed
   * it is the dialog's: focus starts in the first field when the dialog opens, so stopping every Escape here would leave
   * Escape unable to close the dialog.
   */
  protected revert(field: HTMLInputElement, name: string, event: Event): void {
    if (field.value === name) return;
    event.stopPropagation();
    field.value = name;
  }

  protected renameColor(color: OrganizerColor, field: HTMLInputElement): Promise<void> {
    const { id } = color;
    return this.rename(
      `c:${id}`,
      color.name,
      field,
      () => this.catalog.colorById(id)?.name,
      // The tone may have been changed while this waited.
      (name) => this.catalog.updateColor(id, name, this.catalog.colorById(id)?.tone ?? color.tone),
    );
  }

  protected renameTag(tag: OrganizerTag, field: HTMLInputElement): Promise<void> {
    const { id } = tag;
    return this.rename(`t:${id}`, tag.name, field, () => this.catalog.tagById(id)?.name, (name) => this.catalog.renameTag(id, name));
  }

  /** `saved` is the name the catalog has now (undefined once the row is gone). */
  private async rename(
    key: string,
    shown: string,
    field: HTMLInputElement,
    saved: () => string | undefined,
    save: (name: string) => Promise<unknown>,
  ): Promise<void> {
    const name = field.value.trim();
    const queued = this.queuedNames.get(key);
    if (name === (queued ?? shown)) {
      if (queued === undefined) field.value = shown;
      return;
    }
    if (!name) {
      field.value = queued ?? shown;
      this.setError(key, EMPTY_NAME);
      return;
    }
    this.queuedNames.set(key, name);
    await this.enqueue(key, async () => {
      // Deleted while it waited: nothing to rename.
      if (saved() !== undefined) {
        // A refusal puts the saved name back, unless the person has typed another one since.
        await this.attempt(key, () => save(name), () => {
          if (this.queuedNames.get(key) === name) field.value = saved() ?? name;
        });
      }
      if (this.queuedNames.get(key) === name) this.queuedNames.delete(key);
    });
  }

  protected async changeTone(color: OrganizerColor, tone: ColorTone | null): Promise<void> {
    const { id } = color;
    if (!tone || tone === (this.pendingTones()[id] ?? color.tone)) return;
    // The palette shows the pick at once and keeps showing it while the request, and any change before it, is on its way.
    this.pendingTones.update((p) => ({ ...p, [id]: tone }));
    await this.enqueue(`c:${id}`, async () => {
      try {
        // The name may have been changed while this waited.
        const latest = this.catalog.colorById(id);
        if (latest) await this.attempt(`c:${id}`, () => this.catalog.updateColor(id, latest.name, tone));
      } finally {
        // Back to what the catalog says (the new tone after a success, the old one after a refusal), unless another pick came after.
        this.pendingTones.update((p) => (p[id] === tone ? Object.fromEntries(Object.entries(p).filter(([k]) => k !== id)) : p));
      }
    });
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
    this.confirmDelete('Renk silinsin mi?', color.name, 'renk', 'color', this.colorUses(color.id), () =>
      this.run('colors', `c:${color.id}`, () => this.catalog.deleteColor(color.id)),
    );
  }

  protected confirmDeleteTag(tag: OrganizerTag, uses: number | null): void {
    this.confirmDelete('Etiket silinsin mi?', tag.name, 'etiket', 'tag', uses, () =>
      this.run('tags', `t:${tag.id}`, () => this.catalog.deleteTag(tag.id)),
    );
  }

  private confirmDelete(header: string, name: string, what: string, kind: 'color' | 'tag', uses: number | null, accept: () => Promise<unknown>): void {
    const message =
      uses === null
        ? `‘${name}’ silinecek. Kayıtlar silinmez, yalnızca bu ${what} kalkar.`
        : uses === 0
          ? `‘${name}’ hiçbir kayıtta kullanılmıyor.`
          : `‘${name}’ ${uses} kayıtta kullanılıyor. Kayıtlar silinmez, yalnızca bu ${what} kalkar.`;
    // The confirm dialog does not hand focus back, and the trash button that had it is gone once the row is deleted: focus goes to
    // the button that adds one of the same kind, still in the dialog.
    const restoreFocus = rememberFocus();
    this.confirm.confirm({
      header,
      message,
      icon: 'pi pi-trash',
      acceptLabel: 'Sil',
      rejectLabel: 'Vazgeç',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () =>
        void accept().then(() =>
          afterNextRender(() => document.querySelector<HTMLElement>(`.p-dialog [data-add="${kind}"] button`)?.focus(), { injector: this.injector }),
        ),
      reject: () => restoreFocus(),
    });
  }

  /** Runs `task` after the changes already waiting on this row, so two edits to one row never overlap or get dropped. */
  private enqueue(key: string, task: () => Promise<unknown>): Promise<unknown> {
    const waiting = this.chains.get(key);
    // With nothing ahead it starts at once.
    const next = waiting ? waiting.then(task) : task();
    const tail = next.catch(() => undefined);
    this.chains.set(key, tail);
    void tail.then(() => {
      if (this.chains.get(key) === tail) this.chains.delete(key);
    });
    return next;
  }

  /** Runs a structure change; while it is on its way, the same `busyKey` is ignored. */
  private async run<T>(busyKey: string, errorKey: string, action: () => Promise<T>): Promise<T | null> {
    if (this.busy.has(busyKey)) return null;
    this.busy.add(busyKey);
    try {
      return await this.attempt(errorKey, action);
    } finally {
      this.busy.delete(busyKey);
    }
  }

  /**
   * Runs one change. A refusal puts its message under `errorKey` (and calls `onRefused`), and a change that went through
   * but could not be reloaded says so instead. Resolves with the result, or null when it did not go through.
   */
  private async attempt<T>(errorKey: string, action: () => Promise<T>, onRefused?: () => void): Promise<T | null> {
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
