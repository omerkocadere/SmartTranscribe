import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OrganizerCatalog, TranscriptSummary } from '@core/api/models';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { summary } from '../../testing/fixtures';
import { supportOverlaysInJsdom } from '../../testing/jsdom-style';
import { TagMenu } from './tag-menu';

const CATALOG: OrganizerCatalog = {
  colors: [],
  tags: [
    { id: 't1', name: 'Ünal Bey' },
    { id: 't2', name: 'Fatura' },
    { id: 't3', name: 'Çözüm' },
  ],
};

@Component({
  imports: [TagMenu],
  template: `
    <button id="trigger" type="button" (click)="menu.toggle($event)">Etiket</button>
    <app-tag-menu #menu [items]="items()" (add)="events.push('add:' + $event)" (remove)="events.push('remove:' + $event)" (create)="events.push('create:' + $event)" />
  `,
})
class Host {
  readonly items = signal<TranscriptSummary[]>([]);
  readonly events: string[] = [];
}

describe('TagMenu', () => {
  supportOverlaysInJsdom();
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });

  afterEach(() => document.body.replaceChildren());

  /** Two selected recordings; only the first has Ünal Bey unless told otherwise. */
  async function render(items: TranscriptSummary[] = [summary('ready', { id: '1', tagIds: ['t1'] }), summary('ready', { id: '2' })]) {
    const loaded = TestBed.inject(OrganizerCatalogStore).load();
    TestBed.inject(HttpTestingController).expectOne('/api/organizer').flush(CATALOG);
    await loaded;

    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.items.set(items);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    const trigger = fixture.nativeElement.querySelector('#trigger') as HTMLButtonElement;
    const search = () => document.body.querySelector<HTMLInputElement>('input[aria-label="Etiket ara ya da oluştur"]')!;
    const labels = () => Array.from(document.body.querySelectorAll<HTMLLabelElement>('p-checkbox')).map((c) => c.closest('label')!);
    const boxes = () => labels().map((l) => l.querySelector<HTMLInputElement>('input[type="checkbox"]')!);
    const nameOf = (l: HTMLElement) => l.textContent!.trim();
    const box = (name: string) => labels().find((l) => nameOf(l) === name)!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    /** What a screen reader gets: on all (true), on some (mixed), on none (false). */
    const stateOf = (input: HTMLInputElement) => (input.indeterminate ? 'mixed' : String(input.checked));
    const createRow = () => Array.from(document.body.querySelectorAll<HTMLButtonElement>('p-button button')).find((b) => b.textContent!.includes('oluştur ve ekle'));
    const open = async () => {
      trigger.click();
      await fixture.whenStable();
    };
    const type = async (text: string) => {
      const input = search();
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await fixture.whenStable();
    };
    return { fixture, host: fixture.componentInstance, trigger, search, boxes, box, labels, nameOf, stateOf, createRow, open, type };
  }

  it('is closed until the trigger is used', async () => {
    const { boxes } = await render();
    expect(boxes()).toEqual([]);
  });

  it('says in the search field itself what it is for, not only to assistive technology', async () => {
    const { open, search } = await render();
    await open();
    expect(search().getAttribute('placeholder')).toBe('Etiket ara ya da oluştur');
  });

  it('lists every tag of the catalog by name, Turkish order', async () => {
    const { open, labels, nameOf } = await render();
    await open();
    expect(labels().map(nameOf)).toEqual(['Çözüm', 'Fatura', 'Ünal Bey']);
  });

  it('shows a tag on only some of the selected recordings as indeterminate, and the others as off', async () => {
    const { open, box, stateOf } = await render();
    await open();
    expect(stateOf(box('Ünal Bey'))).toBe('mixed');
    expect(stateOf(box('Fatura'))).toBe('false');
  });

  it('shows a tag on all of the selected recordings as checked', async () => {
    const { open, box, stateOf } = await render([summary('ready', { id: '1', tagIds: ['t1'] }), summary('ready', { id: '2', tagIds: ['t1', 't2'] })]);
    await open();
    expect(stateOf(box('Ünal Bey'))).toBe('true');
    expect(stateOf(box('Fatura'))).toBe('mixed');
  });

  it('ignores tags that left the catalog', async () => {
    const { open, boxes, stateOf } = await render([summary('ready', { id: '1', tagIds: ['gone'] })]);
    await open();
    expect(boxes().map(stateOf)).toEqual(['false', 'false', 'false']);
  });

  it('adds a half-checked tag to all of them', async () => {
    const { open, box, host } = await render();
    await open();
    box('Ünal Bey').click();
    expect(host.events).toEqual(['add:t1']);
  });

  it('adds a tag that none of them has', async () => {
    const { open, box, host } = await render();
    await open();
    box('Fatura').click();
    expect(host.events).toEqual(['add:t2']);
  });

  it('removes a checked tag from all of them', async () => {
    const { open, box, host } = await render([summary('ready', { id: '1', tagIds: ['t1'] }), summary('ready', { id: '2', tagIds: ['t1'] })]);
    await open();
    box('Ünal Bey').click();
    expect(host.events).toEqual(['remove:t1']);
  });

  it('keeps showing what the recordings have when a click changes nothing (failed request): mixed stays mixed, checked stays checked, empty stays empty', async () => {
    const { open, box, stateOf, fixture } = await render([summary('ready', { id: '1', tagIds: ['t1', 't3'] }), summary('ready', { id: '2', tagIds: ['t3'] })]);
    await open();
    for (const name of ['Ünal Bey', 'Çözüm', 'Fatura']) box(name).click();
    await fixture.whenStable();
    expect([box('Ünal Bey'), box('Çözüm'), box('Fatura')].map(stateOf)).toEqual(['mixed', 'true', 'false']);
  });

  it('stays open after a click, for the next change, and shows the new state once the recordings change', async () => {
    const { open, box, host, fixture, stateOf } = await render();
    await open();
    box('Fatura').click();
    host.items.set([summary('ready', { id: '1', tagIds: ['t1', 't2'] }), summary('ready', { id: '2', tagIds: ['t2'] })]);
    await fixture.whenStable();
    expect(stateOf(box('Fatura'))).toBe('true');
  });

  it('puts focus in the search box', async () => {
    const { open, search } = await render();
    await open();
    await vi.waitFor(() => expect(document.activeElement).toBe(search()));
  });

  it('narrows the list to what matches the search, ignoring case and Turkish letters', async () => {
    const { open, type, labels, nameOf } = await render();
    await open();
    await type('UNAL');
    expect(labels().map(nameOf)).toEqual(['Ünal Bey']);
  });

  it('offers to create a tag that does not exist, and reports the name', async () => {
    const { open, type, createRow, host } = await render();
    await open();
    await type('yeni');
    expect(createRow()!.textContent!.trim()).toBe('+ "yeni" etiketini oluştur ve ekle');

    createRow()!.click();
    expect(host.events).toEqual(['create:yeni']);
  });

  it('trims the name to create', async () => {
    const { open, type, createRow, host } = await render();
    await open();
    await type('  yeni  ');
    createRow()!.click();
    expect(host.events).toEqual(['create:yeni']);
  });

  it('offers nothing to create when the name is already a tag, whatever the case', async () => {
    const { open, type, createRow } = await render();
    await open();
    await type('Ünal bey');
    expect(createRow()).toBeUndefined();
    await type('ÜNAL BEY');
    expect(createRow()).toBeUndefined();
  });

  it('offers nothing to create for an empty search', async () => {
    const { open, type, createRow } = await render();
    await open();
    await type('   ');
    expect(createRow()).toBeUndefined();
  });

  it('creates with Enter when the search is a new name', async () => {
    const { open, type, search, host } = await render();
    await open();
    await type('yeni');
    search().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(host.events).toEqual(['create:yeni']);
  });

  it('forgets the search when it is opened again', async () => {
    const { open, type, search, boxes, trigger, fixture } = await render();
    await open();
    await type('fat');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await vi.waitFor(() => expect(boxes()).toEqual([]));
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));

    trigger.click();
    await fixture.whenStable();
    expect(search().value).toBe('');
    expect(boxes()).toHaveLength(3);
  });

  it('walks from the search box through the tags with the arrow keys', async () => {
    const { open, search, boxes } = await render();
    await open();
    await vi.waitFor(() => expect(document.activeElement).toBe(search()));

    search().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(boxes()[0]);
    boxes()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(search());
  });
});
