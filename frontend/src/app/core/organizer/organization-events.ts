import { Service, signal } from '@angular/core';

/**
 * Tells lists that a recording's color, tags or note were saved somewhere else (the recording page): the save may finish
 * after a list has loaded, and a list that is not polling would keep showing the old values.
 */
@Service()
export class OrganizationEvents {
  private readonly count = signal(0);

  /** Goes up by one after every successful save. */
  readonly saved = this.count.asReadonly();

  notifySaved(): void {
    this.count.update((n) => n + 1);
  }
}
