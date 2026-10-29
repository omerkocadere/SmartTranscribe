import { computed, Service, signal } from '@angular/core';

/** The list page's path; any other list is the home page's. */
const LIST_PATH = '/kayitlar';

/**
 * The address of the list the user last looked at (path and query: filters, search, sort, page), so the recording page can
 * lead back to exactly that list, and say which one it is. `/` (the home page) until a list has been opened.
 */
@Service()
export class ListReturn {
  private readonly last = signal('/');

  readonly url = this.last.asReadonly();
  /** What the way back is called: the home page's short list or the list page. */
  readonly label = computed(() => {
    const path = this.last().split(/[?#]/)[0];
    return path === LIST_PATH ? 'Kayıtlar' : 'Ana sayfa';
  });

  remember(url: string): void {
    this.last.set(url);
  }
}
