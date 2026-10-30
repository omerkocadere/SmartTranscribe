import { Service, signal } from '@angular/core';
import { OrganizationUpdate } from '@core/api/models';

/** A recording's color, tags and note as the server now has them. */
export type SavedOrganization = { id: string } & OrganizationUpdate;

/**
 * Tells lists that a recording's color, tags or note were saved somewhere else (the recording page, or a drawer that was closed
 * with an edit still on its way): the save may finish after a list has loaded, or after the screen that made it is gone, and a
 * list that is not polling would keep showing the old values. One app-wide instance: it outlives every screen that notifies it.
 */
@Service()
export class OrganizationEvents {
  private readonly count = signal(0);
  private readonly latest = signal<SavedOrganization | null>(null);

  /** Goes up by one after every successful save. */
  readonly saved = this.count.asReadonly();
  /** What the last save wrote; null when it did not say (a list then has to fetch). Read it when `saved` has changed. */
  readonly last = this.latest.asReadonly();

  /** @param saved what was written; a list shows it on its row without fetching anything. */
  notifySaved(saved: SavedOrganization | null = null): void {
    this.latest.set(saved);
    this.count.update((n) => n + 1);
  }
}
