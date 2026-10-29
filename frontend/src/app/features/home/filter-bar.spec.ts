import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OrganizerCatalog, TranscriptSummary } from '@core/api/models';
import { OrganizerCatalogStore } from '@core/organizer/catalog-store';
import { summary } from '../../testing/fixtures';
import { supportOverlaysInJsdom } from '../../testing/jsdom-style';
import { FilterBar } from './filter-bar';
import { EMPTY_QUERY, ListQuery } from './list-query';

const CATALOG: OrganizerCatalog = {
  colors: [
    { id: 'onemli', name: 'Önemli', tone: 'red' },
    { id: 'yapilacak', name: 'Yapılacak', tone: 'yellow' },
    { id: 'yapildi', name: 'Yapıldı', tone: 'green' },
  ],
  // Deliberately not alphabetical: the bar sorts tags by name.
  tags: [
    { id: 'unal', name: 'Ünal Bey' },
    { id: 'adil', name: 'Adil Bey' },
    { id: 'sozlesme', name: 'Sözleşme' },
  ],
};

const ITEMS: TranscriptSummary[] = [
  summary('ready', { id: '1', colorId: 'onemli', tagIds: ['unal'] }),
  summary('ready', { id: '2', colorId: 'onemli', tagIds: ['unal', 'sozlesme'] }),
  summary('ready', { id: '3', colorId: 'yapilacak', tagIds: ['adil'] }),
  summary('ready', { id: '4', colorId: null, tagIds: [] }),
  // Its color and tag were deleted from the catalog, so it counts as having neither.
  summary('ready', { id: '5', colorId: 'gone', tagIds: ['gone'] }),
];

describe('FilterBar', () => {
  supportOverlaysInJsdom();
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => vi.useRealTimers());

  async function render(query: ListQuery = EMPTY_QUERY, items: TranscriptSummary[] = ITEMS): Promise<ComponentFixture<FilterBar>> {
    const loaded = TestBed.inject(OrganizerCatalogStore).load();
    http.expectOne('/api/organizer').flush(CATALOG);
    await loaded;

    const fixture = TestBed.createComponent(FilterBar);
    fixture.componentRef.setInput('query', query);
    fixture.componentRef.setInput('items', items);
    await fixture.whenStable();
    return fixture;
  }

  const buttons = (fixture: ComponentFixture<FilterBar>) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('p-togglebutton[aria-pressed]'));
  const chip = (fixture: ComponentFixture<FilterBar>, name: string) => {
    const found = buttons(fixture).find((b) => b.textContent!.trim().startsWith(name));
    if (!found) throw new Error(`No chip starting with "${name}"`);
    return found;
  };
  /** The chip group whose visible heading reads `label`. */
  const group = (fixture: ComponentFixture<FilterBar>, label: string) => {
    const el = fixture.nativeElement as HTMLElement;
    return Array.from(el.querySelectorAll<HTMLElement>('[role="group"]')).find(
      (g) => el.querySelector(`#${g.getAttribute('aria-labelledby')}`)?.textContent?.trim() === label,
    )!;
  };
  const names = (el: HTMLElement) => Array.from(el.querySelectorAll('p-togglebutton')).map((b) => b.textContent!.replace(/\s+/g, ' ').trim());

  async function click(fixture: ComponentFixture<FilterBar>, name: string) {
    chip(fixture, name).click();
    await fixture.whenStable();
  }

  describe('chips', () => {
    it('lists the colors in catalog order, then "Renksiz", each with its count', async () => {
      const fixture = await render();
      expect(names(group(fixture, 'Renk'))).toEqual(['Önemli · 2', 'Yapılacak · 1', 'Yapıldı · 0', 'Renksiz · 2']);
    });

    it('lists the tags by name, then "Etiketsiz", each with its count', async () => {
      const fixture = await render();
      expect(names(group(fixture, 'Etiket'))).toEqual(['Adil Bey · 1', 'Sözleşme · 1', 'Ünal Bey · 2', 'Etiketsiz · 2']);
    });

    it('counts every recording, whatever the current filter is', async () => {
      const fixture = await render({ ...EMPTY_QUERY, colors: ['yapilacak'], tags: ['adil'], q: 'zzz' });
      expect(chip(fixture, 'Önemli').textContent).toContain('Önemli · 2');
      expect(chip(fixture, 'Ünal Bey').textContent).toContain('Ünal Bey · 2');
    });

    it('follows the recordings it is given', async () => {
      const fixture = await render();
      fixture.componentRef.setInput('items', [ITEMS[0]]);
      await fixture.whenStable();
      expect(names(group(fixture, 'Renk'))).toEqual(['Önemli · 1', 'Yapılacak · 0', 'Yapıldı · 0', 'Renksiz · 0']);
    });

    it('dims a chip whose count is zero but keeps it usable', async () => {
      const fixture = await render();
      expect(chip(fixture, 'Yapıldı').classList).toContain('text-surface-400');
      expect(chip(fixture, 'Önemli').classList).not.toContain('text-surface-400');
      expect(chip(fixture, 'Yapıldı').getAttribute('data-p-disabled')).not.toBe('true');
      expect(chip(fixture, 'Yapıldı').tabIndex).toBe(0);
    });

    it('has a "Renkleri ve etiketleri yönet" button', async () => {
      const fixture = await render();
      let opened = 0;
      fixture.componentInstance.manage.subscribe(() => opened++);
      const manage = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find((b) => b.textContent!.trim() === 'Renkleri ve etiketleri yönet')!;
      manage.click();
      expect(opened).toBe(1);
    });
  });

  describe('color selection', () => {
    it('adds a clicked color to the query and presses its chip', async () => {
      const fixture = await render();
      expect(chip(fixture, 'Önemli').getAttribute('aria-pressed')).toBe('false');

      await click(fixture, 'Önemli');

      expect(fixture.componentInstance.query().colors).toEqual(['onemli']);
      expect(chip(fixture, 'Önemli').getAttribute('aria-pressed')).toBe('true');
    });

    it('removes a color when its pressed chip is clicked again', async () => {
      const fixture = await render({ ...EMPTY_QUERY, colors: ['onemli', 'yapildi'] });
      await click(fixture, 'Önemli');
      expect(fixture.componentInstance.query().colors).toEqual(['yapildi']);
      expect(chip(fixture, 'Önemli').getAttribute('aria-pressed')).toBe('false');
    });

    it('joins several colors', async () => {
      const fixture = await render();
      await click(fixture, 'Önemli');
      await click(fixture, 'Yapılacak');
      expect(fixture.componentInstance.query().colors).toEqual(['onemli', 'yapilacak']);
    });

    it('toggles "Renksiz" next to the colors', async () => {
      const fixture = await render({ ...EMPTY_QUERY, colors: ['onemli'] });
      await click(fixture, 'Renksiz');
      expect(fixture.componentInstance.query()).toMatchObject({ colors: ['onemli'], noColor: true });
      expect(chip(fixture, 'Renksiz').getAttribute('aria-pressed')).toBe('true');

      await click(fixture, 'Renksiz');
      expect(fixture.componentInstance.query().noColor).toBe(false);
    });
  });

  describe('tag selection', () => {
    it('adds clicked tags to the query', async () => {
      const fixture = await render();
      await click(fixture, 'Ünal Bey');
      await click(fixture, 'Sözleşme');
      expect(fixture.componentInstance.query().tags).toEqual(['unal', 'sozlesme']);
      expect(chip(fixture, 'Ünal Bey').getAttribute('aria-pressed')).toBe('true');
    });

    it('removes a tag when its pressed chip is clicked again', async () => {
      const fixture = await render({ ...EMPTY_QUERY, tags: ['unal', 'adil'] });
      await click(fixture, 'Ünal Bey');
      expect(fixture.componentInstance.query().tags).toEqual(['adil']);
    });

    it('clicking a tag while "Etiketsiz" is on turns "Etiketsiz" off', async () => {
      const fixture = await render({ ...EMPTY_QUERY, untagged: true });
      expect(chip(fixture, 'Etiketsiz').getAttribute('aria-pressed')).toBe('true');

      await click(fixture, 'Ünal Bey');

      expect(fixture.componentInstance.query()).toMatchObject({ untagged: false, tags: ['unal'] });
      expect(chip(fixture, 'Etiketsiz').getAttribute('aria-pressed')).toBe('false');
      expect(chip(fixture, 'Ünal Bey').getAttribute('aria-pressed')).toBe('true');
    });

    it('clicking "Etiketsiz" drops the selected tags', async () => {
      const fixture = await render({ ...EMPTY_QUERY, tags: ['unal', 'adil'] });
      await click(fixture, 'Etiketsiz');
      expect(fixture.componentInstance.query()).toMatchObject({ untagged: true, tags: [] });
      expect(chip(fixture, 'Ünal Bey').getAttribute('aria-pressed')).toBe('false');
    });

    it('clicking a pressed "Etiketsiz" turns it off', async () => {
      const fixture = await render({ ...EMPTY_QUERY, untagged: true });
      await click(fixture, 'Etiketsiz');
      expect(fixture.componentInstance.query()).toMatchObject({ untagged: false, tags: [] });
    });
  });

  it('keeps the rest of the query when a chip is clicked', async () => {
    const fixture = await render({ ...EMPTY_QUERY, q: 'ünal', sort: 'isim' });
    await click(fixture, 'Önemli');
    expect(fixture.componentInstance.query()).toMatchObject({ colors: ['onemli'], q: 'ünal', sort: 'isim' });
  });

  describe('search', () => {
    const searchBox = (fixture: ComponentFixture<FilterBar>) => (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[aria-label="Kayıtlarda ara"]')!;
    const type = (input: HTMLInputElement, text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
    };

    it('shows the current search text', async () => {
      const fixture = await render({ ...EMPTY_QUERY, q: 'ünal' });
      expect(searchBox(fixture).value).toBe('ünal');
    });

    it('updates the query 250 ms after the last keystroke, once', async () => {
      const fixture = await render();
      vi.useFakeTimers();
      const emitted: string[] = [];
      fixture.componentInstance.query.subscribe((q) => emitted.push(q.q));

      type(searchBox(fixture), 'ü');
      await vi.advanceTimersByTimeAsync(200);
      type(searchBox(fixture), 'ün');
      await vi.advanceTimersByTimeAsync(249);
      expect(fixture.componentInstance.query().q).toBe('');

      await vi.advanceTimersByTimeAsync(1);
      expect(fixture.componentInstance.query().q).toBe('ün');
      expect(emitted).toEqual(['ün']);
    });

    it('does not apply a pending search once the bar is gone', async () => {
      const fixture = await render();
      vi.useFakeTimers();
      const emitted: string[] = [];
      fixture.componentInstance.query.subscribe((q) => emitted.push(q.q));

      type(searchBox(fixture), 'ünal');
      fixture.destroy();
      await vi.advanceTimersByTimeAsync(500);

      expect(emitted).toEqual([]);
    });

    describe('while the URL catches up with what was typed', () => {
      /** What the list sends back once the navigation commits: the same query, parsed from the URL (blank search text is dropped). */
      const echo = (fixture: ComponentFixture<FilterBar>, q: string) => {
        fixture.componentRef.setInput('query', { ...EMPTY_QUERY, q });
        TestBed.tick();
      };

      it('keeps what was typed after the query was sent when the URL commits a shorter text', async () => {
        const fixture = await render();
        vi.useFakeTimers();

        type(searchBox(fixture), ' ');
        await vi.advanceTimersByTimeAsync(250);
        type(searchBox(fixture), ' a');
        echo(fixture, ''); // a blank search is not written to the URL

        expect(searchBox(fixture).value).toBe(' a');
        await vi.advanceTimersByTimeAsync(250);
        expect(fixture.componentInstance.query().q).toBe(' a');
      });

      it('ignores a late echo of an earlier search while a newer one is being typed', async () => {
        const fixture = await render();
        vi.useFakeTimers();

        type(searchBox(fixture), 'ab');
        await vi.advanceTimersByTimeAsync(250);
        type(searchBox(fixture), 'abc');
        await vi.advanceTimersByTimeAsync(250);
        type(searchBox(fixture), 'abcd');
        echo(fixture, 'ab');

        expect(searchBox(fixture).value).toBe('abcd');
        await vi.advanceTimersByTimeAsync(250);
        expect(fixture.componentInstance.query().q).toBe('abcd');
      });
    });

    describe('when the query is replaced from outside while a search is pending', () => {
      it('drops the pending text and does not apply it later', async () => {
        const fixture = await render({ ...EMPTY_QUERY, q: 'x' });
        vi.useFakeTimers();

        type(searchBox(fixture), 'xyz');
        fixture.componentRef.setInput('query', EMPTY_QUERY); // "Filtreleri temizle"
        TestBed.tick();
        expect(searchBox(fixture).value).toBe('');

        await vi.advanceTimersByTimeAsync(500);
        expect(fixture.componentInstance.query().q).toBe('');
        expect(searchBox(fixture).value).toBe('');
      });

      it('still notices it after the bar itself toggled a color on and off', async () => {
        const fixture = await render();
        const el = fixture.nativeElement as HTMLElement;
        const sync = (query: ListQuery) => {
          // The list sends back what the bar wrote once the URL commits.
          fixture.componentRef.setInput('query', query);
          TestBed.tick();
        };
        const pressed = { ...EMPTY_QUERY, colors: ['onemli'] };

        await click(fixture, 'Önemli');
        sync(pressed);
        await click(fixture, 'Önemli');
        sync(EMPTY_QUERY);
        await click(fixture, 'Yapılacak');
        sync({ ...EMPTY_QUERY, colors: ['yapilacak'] });

        vi.useFakeTimers();
        const input = el.querySelector<HTMLInputElement>('input[aria-label="Kayıtlarda ara"]')!;
        const emitted: string[] = [];
        fixture.componentInstance.query.subscribe((q) => emitted.push(q.q));
        input.value = 'abc';
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();

        // "Filtreleri temizle" within 250 ms: an outside query equal to a state the bar wrote earlier.
        fixture.componentRef.setInput('query', EMPTY_QUERY);
        TestBed.tick();
        await vi.advanceTimersByTimeAsync(500);

        expect(input.value).toBe('');
        expect(emitted).toEqual([]);
        expect(fixture.componentInstance.query().q).toBe('');
      });

      it('does so even when the search text of the query did not change', async () => {
        const fixture = await render({ ...EMPTY_QUERY, colors: ['onemli'] });
        vi.useFakeTimers();

        type(searchBox(fixture), 'ab');
        fixture.detectChanges(); // the input event triggers a render in the app
        fixture.componentRef.setInput('query', EMPTY_QUERY);
        TestBed.tick();
        await vi.advanceTimersByTimeAsync(500);

        expect(fixture.componentInstance.query().q).toBe('');
        expect(searchBox(fixture).value).toBe('');
      });
    });

    it('shows the new text when the query changes from outside, e.g. "Filtreleri temizle"', async () => {
      const fixture = await render({ ...EMPTY_QUERY, q: 'ünal' });
      fixture.componentRef.setInput('query', EMPTY_QUERY);
      await fixture.whenStable();
      expect(searchBox(fixture).value).toBe('');
    });
  });

  describe('sort', () => {
    const select = (fixture: ComponentFixture<FilterBar>) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('p-select')!;
    const open = async (fixture: ComponentFixture<FilterBar>) => {
      select(fixture).querySelector<HTMLElement>('[role="combobox"]')!.click();
      await fixture.whenStable();
    };
    const options = () => Array.from(document.body.querySelectorAll<HTMLElement>('p-select-item li[role="option"], li[role="option"]'));

    afterEach(() => document.body.querySelectorAll('.p-select-overlay').forEach((e) => e.remove()));

    it('offers the four orders', async () => {
      const fixture = await render();
      await open(fixture);
      expect(options().map((o) => o.textContent!.trim())).toEqual(['Yeniden eskiye', 'Eskiden yeniye', 'Renge göre', 'İsme göre']);
    });

    it('is named "Sırala"', async () => {
      const fixture = await render();
      expect(select(fixture).querySelector('[role="combobox"]')!.getAttribute('aria-label')).toBe('Sırala');
    });

    it('shows the current order', async () => {
      const fixture = await render({ ...EMPTY_QUERY, sort: 'renk' });
      expect(select(fixture).querySelector('[role="combobox"]')!.textContent!.trim()).toBe('Renge göre');
    });

    it('changes the sort of the query', async () => {
      const fixture = await render();
      await open(fixture);
      options().find((o) => o.textContent!.trim() === 'İsme göre')!.click();
      await fixture.whenStable();
      expect(fixture.componentInstance.query().sort).toBe('isim');
    });
  });
});
