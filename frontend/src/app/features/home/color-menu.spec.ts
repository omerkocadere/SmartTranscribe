import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OrganizerCatalog } from '@core/api/models';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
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
    const entries = () => Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="menu"] button'));
    const open = async () => {
      trigger.click();
      await fixture.whenStable();
    };
    return { fixture, host: fixture.componentInstance, trigger, entries, open };
  }

  const press = (key: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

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
    expect(entries().map((b) => b.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false', null]);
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
    const { open, entries } = await render('yapildi');
    await open();
    await vi.waitFor(() => expect(document.activeElement).toBe(entries()[2]));
  });

  it('puts focus on the first color when there is no current one', async () => {
    const { open, entries } = await render();
    await open();
    await vi.waitFor(() => expect(document.activeElement).toBe(entries()[0]));
  });

  it('walks the entries with the arrow keys, wrapping around, and Home and End', async () => {
    const { open, entries } = await render();
    await open();
    await vi.waitFor(() => expect(document.activeElement).toBe(entries()[0]));

    press('ArrowDown');
    expect(document.activeElement).toBe(entries()[1]);
    press('End');
    expect(document.activeElement).toBe(entries()[3]);
    press('ArrowDown');
    expect(document.activeElement).toBe(entries()[0]);
    press('ArrowUp');
    expect(document.activeElement).toBe(entries()[3]);
    press('Home');
    expect(document.activeElement).toBe(entries()[0]);
  });

  it('closes on Escape and gives focus back to the trigger', async () => {
    const { open, entries, trigger } = await render();
    await open();
    await vi.waitFor(() => expect(document.activeElement).toBe(entries()[0]));

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    await vi.waitFor(() => expect(entries()).toEqual([]));
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('gives focus back to the trigger after a pick', async () => {
    const { open, entries, trigger } = await render();
    await open();
    await vi.waitFor(() => expect(document.activeElement).toBe(entries()[0]));

    entries()[1].click();

    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  });
});
