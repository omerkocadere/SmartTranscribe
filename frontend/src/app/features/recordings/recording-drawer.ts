import { formatDate } from '@angular/common';
import { Component, computed, effect, inject, input, LOCALE_ID, output, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { isInProgress, OrganizationUpdate, TranscriptSummary } from '@core/api/models';
import { formatClock } from '@core/format/time';
import { OrganizationEvents } from '@core/organizer/organization-events';
import { Button } from 'primeng/button';
import { Drawer } from 'primeng/drawer';
import { Tag } from 'primeng/tag';
import { OrganizationDraft } from '../transcript/organization-draft';
import { OrganizePanel } from '../transcript/organize-panel';
import { STATUS_SEVERITY, statusText } from './status-severity';

/**
 * A recording's color, tags and note, edited without leaving the list: a drawer from the right with the same organize card
 * as the recording page. The list stays where it was; what is saved here is handed to the list to show in place.
 */
@Component({
  selector: 'app-recording-drawer',
  imports: [Drawer, Button, Tag, RouterLink, OrganizePanel],
  providers: [
    OrganizationDraft,
    // The list patches its own row from `saved`; the app-wide signal would make it fetch the whole list again.
    { provide: OrganizationEvents, useFactory: () => new OrganizationEvents() },
  ],
  template: `
    <p-drawer
      [visible]="true"
      position="right"
      [modal]="true"
      [dismissible]="true"
      [closeOnEscape]="true"
      [header]="item().name"
      ariaCloseLabel="Kapat"
      class="w-full! md:w-[28rem]!"
      (visibleChange)="$event || closed.emit()"
    >
      <div class="flex flex-col gap-5">
        <div class="flex flex-col gap-2">
          <p-tag class="self-start" [value]="status()" [severity]="severity()" [rounded]="true" />
          <p class="flex flex-wrap gap-x-2 font-mono text-sm text-surface-400">
            <span>{{ date() }}</span>
            @if (duration(); as d) {
              <span>· {{ d }}</span>
            }
            @if (cost(); as usd) {
              <span>· tahmini ~\${{ usd }}</span>
            }
          </p>
        </div>

        <app-organize-panel />

        <div class="flex flex-wrap items-center justify-between gap-2">
          <p-button
            label="Sil"
            icon="pi pi-trash"
            severity="danger"
            size="small"
            [text]="true"
            [disabled]="inProgress()"
            [ariaLabel]="item().name + ' dökümünü sil'"
            (onClick)="remove.emit()"
          />
          <a [routerLink]="['/t', item().id]" class="inline-flex items-center gap-2 text-sm font-medium text-primary no-underline hover:underline">
            Dökümü aç <i class="pi pi-arrow-right text-sm" aria-hidden="true"></i>
          </a>
        </div>
      </div>
    </p-drawer>
  `,
})
export class RecordingDrawer {
  private readonly draft = inject(OrganizationDraft);
  private readonly locale = inject(LOCALE_ID);

  readonly item = input.required<TranscriptSummary>();
  /** The drawer is gone (closed with its button, Esc or a click outside). */
  readonly closed = output<void>();
  /** Asks to delete the recording; the list confirms first. */
  readonly remove = output<void>();
  /** Color, tags and note as saved: the list shows them on the row without fetching anything. */
  readonly saved = output<{ id: string } & OrganizationUpdate>();

  protected readonly status = computed(() => statusText(this.item()));
  protected readonly severity = computed(() => STATUS_SEVERITY[this.item().status]);
  protected readonly inProgress = computed(() => isInProgress(this.item().status));
  protected readonly date = computed(() => formatDate(this.item().createdAt, 'dd.MM.yyyy HH:mm', this.locale));
  protected readonly duration = computed(() => {
    const seconds = this.item().durationSeconds;
    return seconds === null ? null : formatClock(seconds * 1000);
  });
  protected readonly cost = computed(() => this.item().estimatedCostUsd?.toFixed(4) ?? null);

  constructor() {
    // A later value for the same recording (the list refreshed) never overwrites what is being typed: see OrganizationDraft.init.
    effect(() => {
      const item = this.item();
      untracked(() => this.draft.init(item.id, item));
    });

    effect(() => {
      if (this.draft.saveState() !== 'saved') return;
      const value = this.draft.value();
      untracked(() => this.saved.emit({ id: this.item().id, ...value }));
    });
  }
}
