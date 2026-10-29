import { Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ListReturn } from '@features/recordings/list-return';
import { TranscriptView } from './transcript-view';

/** The recording's own page: the way back to the list, and the recording. */
@Component({
  selector: 'app-transcript-page',
  imports: [RouterLink, TranscriptView],
  template: `
    <!-- Back to the list as it was left: same filters, search, sort and page. -->
    <a [routerLink]="backLink()" class="mb-6 inline-flex items-center gap-2 text-sm text-surface-400 no-underline hover:text-primary">
      <i class="pi pi-arrow-left text-sm" aria-hidden="true"></i> {{ backLabel() }}
    </a>

    <app-transcript-view [id]="id()" />
  `,
})
export class TranscriptPage {
  readonly id = input.required<string>();

  private readonly router = inject(Router);
  private readonly listReturn = inject(ListReturn);
  /** The list the user came from, with its query; the home page when no list was opened. */
  protected readonly backLink = computed(() => this.router.parseUrl(this.listReturn.url()));
  /** Names where the link goes: "Ana sayfa" or "Kayıtlar". */
  protected readonly backLabel = this.listReturn.label;
}
