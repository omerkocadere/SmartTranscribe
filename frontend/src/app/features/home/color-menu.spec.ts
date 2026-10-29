import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OrganizerCatalog } from '@core/api/models';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { supportOverlaysInJsdom } from '../../testing/jsdom-style';
import { ColorMenu } from './color-menu';

const CATALOG: OrganizerCatalog = {
  colors: [
    { id: 'onemli', name: 'Önemli', tone: 'red' },
    { id: 'yapilacak', name: 'Yapılacak', tone: 'yellow' },
    { id: 'yapildi', name: 'Yapıldı', tone: 'green' },
  ],
  tags: [],
};

@Component({
  imports: [ColorMenu],
  template: `
    <button id="trigger" type="button" (click)="menu.toggle($event)">Renk</button>
    <app-color-menu #menu [current]="current()" (pick)="picked.push($event)" />
  `,
})
class Host {
  readonly current = signal<string | null>(null);
  readonly picked: (string | null)[] = [];
}

describe('ColorMenu', () => {
  supportOverlaysInJsdom();
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });

  afterEach(() => document.body.replaceChildren());

  async function render(current: string | null = null) {
    const loaded = TestBed.inject(OrganizerCatalogStore).load();
    TestBed.inject(HttpTestingController).expectOne('/api/organizer').flush(CATALOG);
    await loaded;

    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.current.set(current);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    const trigger = fixture.nativeElement.querySelector('#trigger') as HTMLButtonElement;
    const list = () => document.body.querySelector<HTMLElement>('p-listbox [role="listbox"]');
    const entries = () => Array.from(document.body.querySelectorAll<HTMLElement>('p-listbox li[role="option"]'));
    /** The entry the list's keyboard cursor is on (focus stays on the list itself, which points at the entry). */
    const cursor = () => document.body.querySelector<HTMLElement>('p-listbox li[data-p-focused="true"]');
    const open = async () => {
      trigger.click();
      await fixture.whenStable();
    };
    return { fixture, host: fixture.componentInstance, trigger, entries, list, cursor, open };
  }

  const pressKey = (key: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }));

  it('is closed until the trigger is used', async () => {
    const { entries } = await render();
    expect(entries()).toEqual([]);
  });

  it('lists the colors in the catalog order, then "Rengi kaldır"', async () => {
    const { open, entries } = await render();
    await open();
    expect(entries().map((b) => b.textContent!.trim())).toEqual(['Önemli', 'Yapılacak', 'Yapıldı', 'Rengi kaldır']);
  });

  it('marks the current color', async () => {
    const { open, entries } = await render('yapilacak');
    await open();
    expect(entries().map((b) => b.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false', 'false']);
  });

  it('reports the picked color and closes', async () => {
    const { open, entries, host } = await render();
    await open();
    entries()[2].click();
    expect(host.picked).toEqual(['yapildi']);
    await vi.waitFor(() => expect(entries()).toEqual([]));
  });

  it('reports null for "Rengi kaldır"', async () => {
    const { open, entries, host } = await render('onemli');
    await open();
    entries()[3].click();
    expect(host.picked).toEqual([null]);
  });

  it('puts focus on the current color', async () => {
    const { open, entries, list, cursor } = await render('yapildi');
    await open();
    await vi.waitFor(() => expect(document.activeElement).toBe(list()));
    expect(cursor()).toBe(entries()[2]);
  });

  it('puts focus on the first color when there is no current one', async () => {
    const { open, entries, list, cursor } = await render();
    await open();
    await vi.waitFor(() => expect(document.activeElement).toBe(list()));
    expect(cursor()).toBe(entries()[0]);
  });

  // No wrap-around at the ends: PrimeNG's listbox does not wrap, and the WAI-ARIA listbox pattern does not require it.
  it('walks the entries with the arrow keys, and Home and End', async () => {
    const { open, entries, list, cursor, fixture } = await render();
    await open();
    await vi.waitFor(() => expect(document.activeElement).toBe(list()));
    expect(cursor()).toBe(entries()[0]);
    const press = async (key: string) => {
      pressKey(key);
      await fixture.whenStable();
    };

    await press('ArrowDown');
    expect(cursor()).toBe(entries()[1]);
    await press('End');
    expect(cursor()).toBe(entries()[3]);
    await press('ArrowUp');
    expect(cursor()).toBe(entries()[2]);
    await press('Home');
    expect(cursor()).toBe(entries()[0]);
  });

  it('marks the current color again when it is opened after picking the same one', async () => {
    const { open, entries, fixture } = await render('yapilacak');
    await open();
    entries()[1].click();
    await vi.waitFor(() => expect(entries()).toEqual([]));

    await open();
    await fixture.whenStable();
    expect(entries().map((b) => b.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false', 'false']);
  });

  it.each(['Enter', 'Space'])('picks the color under the cursor with %s and closes the menu', async (key) => {
    const { open, list, entries, host } = await render();
    await open();
    await vi.waitFor(() => expect(document.activeElement).toBe(list()));
    pressKey('ArrowDown');
    await vi.waitFor(() => expect(entries()[1].getAttribute('data-p-focused')).toBe('true'));

    pressKey(key);

    expect(host.picked).toEqual(['yapilacak']);
    await vi.waitFor(() => expect(entries()).toEqual([]));
  });

  it('closes on Escape and gives focus back to the trigger', async () => {
    const { open, list, entries, trigger } = await render();
    await open();
    await vi.waitFor(() => expect(document.activeElement).toBe(list()));

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    await vi.waitFor(() => expect(entries()).toEqual([]));
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('gives focus back to the trigger after a pick', async () => {
    const { open, list, entries, trigger } = await render();
    await open();
    await vi.waitFor(() => expect(document.activeElement).toBe(list()));

    entries()[1].click();

    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  });
});
