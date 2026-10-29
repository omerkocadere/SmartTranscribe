import { Component, DestroyRef, effect, inject, model, signal, untracked } from '@angular/core';
import { IconField } from 'primeng/iconfield';
import { InputIcon } from 'primeng/inputicon';
import { InputText } from 'primeng/inputtext';
import { ListQuery, toQueryParams } from '../home/list-query';

const SEARCH_DELAY_MS = 250;

/** Two queries with the same key produce the same URL. */
const queryKey = (q: ListQuery): string => JSON.stringify(toQueryParams(q));

/**
 * Search in the names and notes of the recordings. The query it edits lives in the URL (see RecordingsTable), which catches up
 * with typing a little later: the box keeps what is typed meanwhile, and still follows a query replaced from outside.
 */
@Component({
  selector: 'app-search-field',
  imports: [IconField, InputIcon, InputText],
  host: { class: 'block w-full sm:w-72' },
  template: `
    <p-iconfield>
      <p-inputicon class="pi pi-search" aria-hidden="true" />
      <input
        pInputText
        type="search"
        class="w-full"
        aria-label="Kayıtlarda ara"
        placeholder="Ad veya notta ara"
        [value]="search()"
        (input)="onSearch($event)"
      />
    </p-iconfield>
  `,
})
export class SearchField {
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  readonly query = model.required<ListQuery>();

  /** What the box shows. It runs ahead of `query().q` while typing, so the URL catching up never rewrites it. */
  protected readonly search = signal('');
  /**
   * URL form of the queries this field wrote that have not come back yet, oldest first. Each comes back once its navigation
   * commits (possibly late, or without a blank search the URL drops); a query that matches none of them came from outside.
   */
  private readonly pending: string[] = [];
  /** URL form of the last query known to be in the URL: the one the field was given, or the last echo. */
  private confirmed: string | null = null;
  private lastWritten: ListQuery | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));

    effect(() => {
      const query = this.query();
      untracked(() => {
        if (query === this.lastWritten) return; // the field's own write, seen at once
        const key = queryKey(query);
        const echo = this.pending.indexOf(key);
        if (echo >= 0) {
          // Our write came back; older ones were superseded and will not.
          this.pending.splice(0, echo + 1);
          this.confirmed = key;
        } else if (key !== this.confirmed) {
          // Replaced from outside ("Filtreleri temizle", a column filter, the back button): what is typed or pending is obsolete.
          this.pending.length = 0;
          this.confirmed = key;
          clearTimeout(this.searchTimer);
          this.search.set(query.q);
        }
      });
    });
  }

  protected onSearch(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.search.set(text);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.write({ ...this.query(), q: text }), SEARCH_DELAY_MS);
  }

  private write(next: ListQuery): void {
    const key = queryKey(next);
    // Back to what the URL already has: no navigation happens, so nothing is coming back and older writes are moot.
    if (key === this.confirmed) this.pending.length = 0;
    else this.pending.push(key);
    this.lastWritten = next;
    this.query.set(next);
  }
}
