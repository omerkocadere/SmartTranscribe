import { convertToParamMap } from '@angular/router';
import { OrganizerCatalog, TranscriptSummary } from '@core/api/models';
import { summary } from '../../testing/fixtures';
import { applyQuery, EMPTY_QUERY, isFiltered, ListQuery, parsePage, parseQuery, toPageParams, toQueryParams } from './list-query';

const CATALOG: OrganizerCatalog = {
  colors: [
    { id: 'onemli', name: 'Önemli', tone: 'red' },
    { id: 'yapilacak', name: 'Yapılacak', tone: 'yellow' },
    { id: 'yapildi', name: 'Yapıldı', tone: 'green' },
  ],
  tags: [
    { id: 'unal', name: 'Ünal Bey' },
    { id: 'adil', name: 'Adil Bey' },
    { id: 'sozlesme', name: 'Sözleşme' },
  ],
};

/** Record n is newer than record n+1, so the default order is 1, 2, 3, ... */
function rec(n: number, overrides: Partial<TranscriptSummary> = {}): TranscriptSummary {
  const day = String(20 - n).padStart(2, '0');
  return summary('ready', { id: String(n), name: `Kayıt ${n}`, createdAt: `2026-10-${day}T10:00:00+03:00`, ...overrides });
}

// The table from the spec: 1 Önemli+Ünal Bey, 2 Yapılacak+Adil Bey, 3 Yapıldı+Ünal Bey, 4 Önemli+Ünal Bey+Sözleşme, 5 no color+Ünal Bey.
const RECORDS = [
  rec(1, { name: 'Ünal Bey 01', colorId: 'onemli', tagIds: ['unal'] }),
  rec(2, { colorId: 'yapilacak', tagIds: ['adil'], note: 'Teklifi gönder' }),
  rec(3, { colorId: 'yapildi', tagIds: ['unal'] }),
  rec(4, { colorId: 'onemli', tagIds: ['unal', 'sozlesme'] }),
  rec(5, { colorId: null, tagIds: ['unal'] }),
];

const query = (overrides: Partial<ListQuery>): ListQuery => ({ ...EMPTY_QUERY, ...overrides });
const ids = (items: TranscriptSummary[]) => items.map((i) => i.id);
const run = (overrides: Partial<ListQuery>, items = RECORDS) => ids(applyQuery(items, query(overrides), CATALOG));

/** RECORDS is already newest first, so ordering tests feed it in an order that matches no expected result (4 sits before the newer 1). */
const SCRAMBLED = ['3', '5', '4', '1', '2'].map((id) => RECORDS.find((r) => r.id === id)!);

describe('applyQuery', () => {
  it('returns everything, newest first, for the empty query', () => {
    expect(run({}, SCRAMBLED)).toEqual(['1', '2', '3', '4', '5']);
  });

  it('does not modify the input array', () => {
    const input = [...RECORDS];
    applyQuery(input, query({ sort: 'eski' }), CATALOG);
    expect(ids(input)).toEqual(['1', '2', '3', '4', '5']);
  });

  describe('filters', () => {
    it('filters by color', () => {
      expect(run({ colors: ['onemli'] })).toEqual(['1', '4']);
    });

    it('filters by tag', () => {
      expect(run({ tags: ['unal'] })).toEqual(['1', '3', '4', '5']);
    });

    it('combines color and tag with "and"', () => {
      expect(run({ colors: ['onemli'], tags: ['unal'] })).toEqual(['1', '4']);
      expect(run({ colors: ['yapilacak'], tags: ['unal'] })).toEqual([]);
    });

    it('requires every selected tag', () => {
      expect(run({ tags: ['unal', 'sozlesme'] })).toEqual(['4']);
    });

    it('joins several colors with "or"', () => {
      expect(run({ colors: ['onemli', 'yapildi'] })).toEqual(['1', '3', '4']);
    });

    it('joins "no color" to the selected colors with "or"', () => {
      expect(run({ colors: ['onemli'], noColor: true })).toEqual(['1', '4', '5']);
      expect(run({ noColor: true })).toEqual(['5']);
    });

    it('finds recordings without any tag', () => {
      expect(run({ untagged: true }, [...RECORDS, rec(6, { tagIds: [] })])).toEqual(['6']);
    });

    it('lets "untagged" win over selected tags', () => {
      expect(run({ untagged: true, tags: ['unal'] }, [...RECORDS, rec(6, { tagIds: [] })])).toEqual(['6']);
    });

    it('treats a color or tag that is no longer in the catalog as absent', () => {
      const orphan = rec(6, { colorId: 'gone', tagIds: ['gone'] });
      expect(run({ noColor: true }, [orphan])).toEqual(['6']);
      expect(run({ untagged: true }, [orphan])).toEqual(['6']);
      expect(run({ colors: ['onemli'] }, [orphan])).toEqual([]);
    });
  });

  describe('ids that are not in the catalog', () => {
    it('drops an unknown color, leaving no color condition', () => {
      expect(run({ colors: ['gone'] })).toEqual(['1', '2', '3', '4', '5']);
    });

    it('keeps the known colors next to an unknown one', () => {
      expect(run({ colors: ['gone', 'onemli'] })).toEqual(['1', '4']);
    });

    it('applies no tag condition when every selected tag is unknown', () => {
      expect(run({ tags: ['gone'] })).toEqual(['1', '2', '3', '4', '5']);
    });

    it('ignores an unknown tag next to known ones', () => {
      expect(run({ tags: ['gone', 'sozlesme'] })).toEqual(['4']);
    });

    it('still honors "no color" when the only selected color is unknown', () => {
      expect(run({ colors: ['gone'], noColor: true })).toEqual(['5']);
    });
  });

  describe('search', () => {
    it('matches the name regardless of Turkish letters', () => {
      expect(run({ q: 'unal' })).toEqual(['1']);
      expect(run({ q: 'ÜNAL' })).toEqual(['1']);
    });

    it('matches the note', () => {
      expect(run({ q: 'teklif' })).toEqual(['2']);
    });

    it('folds İ and ı like the rest of the app', () => {
      const items = [rec(1, { name: 'IŞIK toplantısı' }), rec(2, { name: 'İstanbul' })];
      expect(run({ q: 'isik' }, items)).toEqual(['1']);
      expect(run({ q: 'ISTANBUL' }, items)).toEqual(['2']);
    });

    it('trims the search text and treats blank as no condition', () => {
      expect(run({ q: '  unal ' })).toEqual(['1']);
      expect(run({ q: '   ' })).toEqual(['1', '2', '3', '4', '5']);
    });

    it('works together with filters', () => {
      expect(run({ q: 'kayıt', colors: ['onemli'] })).toEqual(['4']);
    });
  });

  describe('sorting', () => {
    it('sorts newest first', () => {
      expect(run({ sort: 'yeni' }, SCRAMBLED)).toEqual(['1', '2', '3', '4', '5']);
    });

    it('sorts oldest first', () => {
      expect(run({ sort: 'eski' }, SCRAMBLED)).toEqual(['5', '4', '3', '2', '1']);
    });

    it('sorts by catalog color order, colorless last, newest first within a color', () => {
      // The two Önemli recordings (4 older than 1) come in oldest first, so only the tie-break puts 1 ahead of 4.
      expect(run({ sort: 'renk' }, SCRAMBLED)).toEqual(['1', '4', '2', '3', '5']);
    });

    it('puts a recording whose color left the catalog with the colorless ones, newest first', () => {
      // 1 (orphaned color) is newer than 3 (no color) but comes after it in the input.
      const items = [rec(3, { colorId: null }), rec(2, { colorId: 'yapildi' }), rec(1, { colorId: 'gone' })];
      expect(run({ sort: 'renk' }, items)).toEqual(['2', '1', '3']);
    });

    it('sorts by name with Turkish rules', () => {
      const items = [
        rec(1, { name: 'İzmir' }),
        rec(2, { name: 'Zeki' }),
        rec(3, { name: 'Işık' }),
        rec(4, { name: 'Çay' }),
        rec(5, { name: 'Ankara' }),
      ];
      expect(run({ sort: 'isim' }, items)).toEqual(['5', '4', '3', '1', '2']);
      expect(run({ sort: 'isim-ters' }, items)).toEqual(['2', '1', '3', '4', '5']);
    });
  });
});

describe('isFiltered', () => {
  const filtered = (overrides: Partial<ListQuery>) => isFiltered(query(overrides), CATALOG);

  it('is false for the empty query and for a sort change alone', () => {
    expect(isFiltered(EMPTY_QUERY, CATALOG)).toBe(false);
    expect(filtered({ sort: 'isim' })).toBe(false);
    expect(filtered({ q: '  ' })).toBe(false);
  });

  it.each<[string, Partial<ListQuery>]>([
    ['a color', { colors: ['onemli'] }],
    ['no color', { noColor: true }],
    ['a tag', { tags: ['unal'] }],
    ['untagged', { untagged: true }],
    ['search text', { q: 'x' }],
  ])('is true for %s', (_name, overrides) => {
    expect(filtered(overrides)).toBe(true);
  });

  it('is false when the only selected colors and tags were deleted from the catalog', () => {
    expect(filtered({ colors: ['gone'], tags: ['gone'] })).toBe(false);
  });

  it('is true when a known id sits next to a deleted one', () => {
    expect(filtered({ colors: ['gone', 'onemli'] })).toBe(true);
    expect(filtered({ tags: ['gone', 'unal'] })).toBe(true);
  });
});

describe('parseQuery / toQueryParams', () => {
  it('maps the URL to a query', () => {
    const q = parseQuery(convertToParamMap({ renk: 'a,yok', etiket: 'yok', q: 'x', sira: 'renk' }));
    expect(q).toEqual({ colors: ['a'], noColor: true, tags: [], untagged: true, q: 'x', sort: 'renk' });
  });

  it('maps a query back to the same URL', () => {
    const q: ListQuery = { colors: ['a'], noColor: true, tags: [], untagged: true, q: 'x', sort: 'renk' };
    expect(toQueryParams(q)).toEqual({ renk: 'a,yok', etiket: 'yok', q: 'x', sira: 'renk' });
  });

  it('round-trips a query with several colors and tags', () => {
    const q: ListQuery = { colors: ['a', 'b'], noColor: false, tags: ['t1', 't2'], untagged: false, q: 'ünal bey', sort: 'isim' };
    expect(parseQuery(convertToParamMap(toQueryParams(q)))).toEqual(q);
  });

  it('reads an empty URL as the empty query', () => {
    expect(parseQuery(convertToParamMap({}))).toEqual(EMPTY_QUERY);
  });

  it('clears the URL keys of an empty query with null', () => {
    expect(toQueryParams(EMPTY_QUERY)).toEqual({ renk: null, etiket: null, q: null, sira: null });
  });

  it('lets "untagged" win over tags in the URL', () => {
    const q = parseQuery(convertToParamMap({ etiket: 'a,yok,b' }));
    expect(q.untagged).toBe(true);
    expect(q.tags).toEqual([]);
  });

  it('lets "untagged" win over tags in a query too', () => {
    expect(toQueryParams(query({ untagged: true, tags: ['a'] }))['etiket']).toBe('yok');
  });

  it('does not write the default sort to the URL', () => {
    expect(toQueryParams(query({ sort: 'yeni' }))['sira']).toBeNull();
  });

  it('falls back to the default sort for an unknown value', () => {
    expect(parseQuery(convertToParamMap({ sira: 'rastgele' })).sort).toBe('yeni');
  });

  it('ignores empty segments in comma lists', () => {
    const q = parseQuery(convertToParamMap({ renk: ',a,,b,', etiket: ',,' }));
    expect(q.colors).toEqual(['a', 'b']);
    expect(q.tags).toEqual([]);
    expect(q.untagged).toBe(false);
  });

  it('does not write whitespace-only search text', () => {
    expect(toQueryParams(query({ q: '   ' }))['q']).toBeNull();
  });
});

describe('parsePage / toPageParams', () => {
  const LIST = [10, 25, 50];

  it('starts on the first page with the first row count', () => {
    expect(parsePage(convertToParamMap({}), LIST)).toEqual({ page: 1, rows: 10 });
  });

  it('reads the page and a row count that is on offer', () => {
    expect(parsePage(convertToParamMap({ sayfa: '3', satir: '25' }), LIST)).toEqual({ page: 3, rows: 25 });
  });

  it('falls back for a page that is not a positive whole number, and for a row count that is not on offer', () => {
    for (const sayfa of ['0', '-2', '1.5', 'abc', '']) expect(parsePage(convertToParamMap({ sayfa }), LIST).page).toBe(1);
    expect(parsePage(convertToParamMap({ satir: '7' }), LIST).rows).toBe(10);
    expect(parsePage(convertToParamMap({ satir: '25' }), [5]).rows).toBe(5);
  });

  it('leaves the first page and the first row count out of the URL', () => {
    expect(toPageParams({ page: 1, rows: 10 }, LIST)).toEqual({ sayfa: null, satir: null });
    expect(toPageParams({ page: 2, rows: 50 }, LIST)).toEqual({ sayfa: '2', satir: '50' });
  });

  it('can default to a size that is not the first on offer', () => {
    const sizes = [5, 10, 25, 50];
    expect(parsePage(convertToParamMap({}), sizes, 10).rows).toBe(10);
    expect(parsePage(convertToParamMap({ satir: '5' }), sizes, 10).rows).toBe(5);
    expect(toPageParams({ page: 1, rows: 10 }, sizes, 10)).toEqual({ sayfa: null, satir: null });
    expect(toPageParams({ page: 1, rows: 5 }, sizes, 10)).toEqual({ sayfa: null, satir: '5' });
  });

  it('round-trips', () => {
    const page = { page: 4, rows: 25 };
    expect(parsePage(convertToParamMap(toPageParams(page, LIST)), LIST)).toEqual(page);
  });

  it('reads a descending name sort from the URL', () => {
    expect(parseQuery(convertToParamMap({ sira: 'isim-ters' })).sort).toBe('isim-ters');
  });
});
