import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EMPTY_QUERY, ListQuery } from '../home/list-query';
import { SearchField } from './search-field';

describe('SearchField', () => {
  afterEach(() => vi.useRealTimers());

  async function render(query: ListQuery = EMPTY_QUERY): Promise<ComponentFixture<SearchField>> {
    const fixture = TestBed.createComponent(SearchField);
    fixture.componentRef.setInput('query', query);
    await fixture.whenStable();
    return fixture;
  }

  const searchBox = (fixture: ComponentFixture<SearchField>) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[aria-label="Kayıtlarda ara"]')!;
  const type = (input: HTMLInputElement, text: string) => {
    input.value = text;
    input.dispatchEvent(new Event('input'));
  };

  it('is a PrimeNG icon field with a search icon', async () => {
    const fixture = await render();
    const field = (fixture.nativeElement as HTMLElement).querySelector('p-iconfield')!;
    expect(field.querySelector('p-inputicon.pi-search')).not.toBeNull();
    expect(field.querySelector('input[pInputText]')).toBe(searchBox(fixture));
  });

  it('shows the current search text', async () => {
    const fixture = await render({ ...EMPTY_QUERY, q: 'ünal' });
    expect(searchBox(fixture).value).toBe('ünal');
  });

  it('updates the query 250 ms after the last keystroke, once, keeping the rest of it', async () => {
    const fixture = await render({ ...EMPTY_QUERY, colors: ['onemli'], sort: 'isim' });
    vi.useFakeTimers();
    const emitted: string[] = [];
    fixture.componentInstance.query.subscribe((q) => emitted.push(q.q));

    type(searchBox(fixture), 'ü');
    await vi.advanceTimersByTimeAsync(200);
    type(searchBox(fixture), 'ün');
    await vi.advanceTimersByTimeAsync(249);
    expect(fixture.componentInstance.query().q).toBe('');

    await vi.advanceTimersByTimeAsync(1);
    expect(fixture.componentInstance.query()).toMatchObject({ q: 'ün', colors: ['onemli'], sort: 'isim' });
    expect(emitted).toEqual(['ün']);
  });

  it('does not apply a pending search once the field is gone', async () => {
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
    /** What the table sends back once the navigation commits: the same query, parsed from the URL (blank search text is dropped). */
    const echo = (fixture: ComponentFixture<SearchField>, q: string) => {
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

    it('still notices it when it equals a query the field itself wrote earlier', async () => {
      const fixture = await render();
      vi.useFakeTimers();
      const sync = (query: ListQuery) => {
        // The table sends back what the URL now has.
        fixture.componentRef.setInput('query', query);
        TestBed.tick();
      };

      type(searchBox(fixture), 'x');
      await vi.advanceTimersByTimeAsync(250);
      sync({ ...EMPTY_QUERY, q: 'x' });
      type(searchBox(fixture), '');
      await vi.advanceTimersByTimeAsync(250);
      sync(EMPTY_QUERY);
      sync({ ...EMPTY_QUERY, colors: ['onemli'] }); // a column filter

      const emitted: string[] = [];
      fixture.componentInstance.query.subscribe((q) => emitted.push(q.q));
      type(searchBox(fixture), 'abc');
      fixture.detectChanges();

      // "Filtreleri temizle" within 250 ms: an outside query equal to a state the field wrote earlier.
      sync(EMPTY_QUERY);
      await vi.advanceTimersByTimeAsync(500);

      expect(searchBox(fixture).value).toBe('');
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
