import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { isInProgress, JobStatus, STATUS_LABELS, TranscriptSummary } from '@core/api/models';
import { formatClock } from '@core/format/time';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { TONES } from '@core/organizer/tones';
import { Button } from 'primeng/button';
import { Checkbox } from 'primeng/checkbox';
import { Popover } from 'primeng/popover';
import { Tag } from 'primeng/tag';
import { ColorMenu } from './color-menu';

type TagSeverity = 'success' | 'info' | 'warn' | 'danger' | 'secondary' | 'contrast';

const SEVERITY: Record<JobStatus, TagSeverity> = {
  queued: 'secondary',
  converting: 'info',
  transcribing: 'info',
  ready: 'success',
  failed: 'danger',
};

/** One recording in the history list. Deleting is the list's job (it confirms first), so the row only asks. */
@Component({
  selector: 'li[app-history-row]',
  imports: [RouterLink, DatePipe, FormsModule, Tag, Button, Checkbox, Popover, ColorMenu],
  host: {
    class: 'group relative flex items-center gap-4 py-3 pr-4 pl-5 transition-colors hover:bg-surface-800/40 data-selected:bg-primary/10',
    '[attr.data-selected]': 'selected() ? "" : null',
  },
  template: `
    <!-- The stripe is the quick color button: 12 px wide so it can be hit, outside the link so a click never opens the recording. -->
    <p-button
      class="absolute inset-y-0 left-0 w-3"
      [text]="true"
      severity="secondary"
      [pt]="stripePt()"
      [ariaLabel]="'Rengi değiştir: ' + (color()?.name ?? 'Renk yok')"
      (onClick)="colorMenu.toggle($event)"
    >
      @if (color(); as c) {
        <span data-color-line class="absolute inset-y-0 left-0 w-1" [style.background]="c.hex" aria-hidden="true"></span>
      }
    </p-button>
    <app-color-menu #colorMenu [current]="color()?.id ?? null" (pick)="colorChange.emit($event)" />
    <!-- Outside the link, so ticking never opens the recording. Hidden until hover or focus (or always once something is selected, or on touch screens), but it keeps its place so rows do not shift. -->
    <p-checkbox
      class="shrink-0"
      [class]="selectionVisible() || selected() ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100'"
      [binary]="true"
      [ngModel]="selected()"
      [ariaLabel]="item().name + ' kaydını seç'"
      (mousedown)="$event.shiftKey && $event.preventDefault()"
      (click)="toggle.emit({ shift: $event.shiftKey })"
    />
    <a [routerLink]="['/t', item().id]" class="flex min-w-0 flex-1 items-center gap-4 no-underline">
      <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-800 text-surface-300 group-hover:text-primary">
        <i class="pi pi-file" aria-hidden="true"></i>
      </span>
      <span class="min-w-0 flex-1">
        <span class="block truncate font-medium text-surface-0">{{ item().name }}</span>
        <span class="block font-mono text-xs text-surface-400">
          {{ item().createdAt | date: 'dd.MM.yyyy HH:mm' }}
          @if (duration(); as d) {
            · {{ d }}
          }
          @if (cost(); as usd) {
            · ~\${{ usd }}
          }
          @if (color(); as c) {
            · <span data-color-name [style.color]="c.hex"><span aria-hidden="true">●</span> {{ c.name }}</span>
          }
        </span>
        @if (tags().length) {
          <span class="mt-1 flex flex-wrap gap-1">
            @for (tag of tags(); track tag.id) {
              <span data-tag class="rounded bg-surface-800 px-1.5 py-0.5 text-xs text-surface-300"><span aria-hidden="true">#</span>{{ tag.name }}</span>
            }
          </span>
        }
      </span>
      <p-tag [value]="statusText()" [severity]="severity[item().status]" [rounded]="true" />
    </a>
    @if (item().note) {
      <!-- A button, not a hover tooltip: it has to work from the keyboard and on touch screens. -->
      <p-button icon="pi pi-comment" severity="secondary" [text]="true" [rounded]="true" ariaLabel="Not" (onClick)="toggleNote(notePopover, $event)" />
      <p-popover #notePopover [ariaLabel]="item().name + ' notu'" (onHide)="noteClosed(notePopover)">
        <div class="flex w-72 max-w-full flex-col gap-3">
          <p data-note class="text-sm break-words whitespace-pre-line text-surface-100">{{ item().note }}</p>
          <!-- The popover moves focus to its [autofocus] element, so keyboard users land inside it. -->
          <a autofocus [routerLink]="['/t', item().id]" class="self-start rounded text-sm text-primary underline underline-offset-4">Düzenle</a>
        </div>
      </p-popover>
    }
    <p-button
      icon="pi pi-trash"
      severity="secondary"
      [text]="true"
      [rounded]="true"
      [disabled]="inProgress()"
      [ariaLabel]="item().name + ' dökümünü sil'"
      (onClick)="remove.emit()"
    />
  `,
})
export class HistoryRow {
  private readonly catalog = inject(OrganizerCatalogStore);

  readonly item = input.required<TranscriptSummary>();
  readonly remove = output<void>();
  /** The new color id, or null to remove the color. The list saves it. */
  readonly colorChange = output<string | null>();
  readonly selected = input(false);
  /** Some recording is selected, so every row shows its checkbox. */
  readonly selectionVisible = input(false);
  /** Ticking or unticking; with Shift it means "up to here". The list owns the selection. */
  readonly toggle = output<{ shift: boolean }>();

  protected readonly severity = SEVERITY;

  /** The stripe is a 12 px wide hit area, not a regular button: PrimeNG's own padding and radius are taken off it. */
  protected readonly stripePt = computed(() => ({
    root: {
      class: 'relative h-full w-full min-w-0 rounded-none p-0',
      'aria-haspopup': 'dialog',
      title: this.color()?.name ?? 'Renk yok',
    },
  }));

  /** A color that is no longer in the catalog shows nothing. */
  protected readonly color = computed(() => {
    const id = this.item().colorId;
    const color = id === null ? undefined : this.catalog.colorById(id);
    return color && { id: color.id, name: color.name, hex: TONES[color.tone].hex };
  });

  /** In the order the recording carries them; tags that were deleted are skipped. */
  protected readonly tags = computed(() => this.item().tagIds.flatMap((id) => this.catalog.tagById(id) ?? []));

  protected readonly duration = computed(() => {
    const seconds = this.item().durationSeconds;
    return seconds === null ? null : formatClock(seconds * 1000);
  });

  protected readonly cost = computed(() => this.item().estimatedCostUsd?.toFixed(4) ?? null);

  protected readonly inProgress = computed(() => isInProgress(this.item().status));

  protected readonly statusText = computed(() => {
    const { status, partsTotal, partsDone } = this.item();
    const label = STATUS_LABELS[status];
    return status === 'transcribing' && partsTotal > 1 ? `${label} ${partsDone}/${partsTotal}` : label;
  });

  /** The popover forgets its trigger before it reports closing, so the row remembers it to hand focus back. */
  private noteTrigger: HTMLElement | null = null;

  protected toggleNote(popover: Popover, event: Event): void {
    this.noteTrigger = event.currentTarget as HTMLElement;
    popover.toggle(event);
  }

  /** Closing with Escape leaves focus inside a popover that is about to vanish; put it back on the note button. A click elsewhere keeps its own focus. */
  protected noteClosed(popover: Popover): void {
    const active = document.activeElement;
    if (!active || active === document.body || popover.container?.contains(active)) this.noteTrigger?.focus();
  }
}
