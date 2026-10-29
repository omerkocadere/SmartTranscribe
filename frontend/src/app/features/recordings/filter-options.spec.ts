import { OrganizerCatalog, TranscriptSummary } from '@core/api/models';
import { TONES } from '@core/organizer/tones';
import { summary } from '../../testing/fixtures';
import { EMPTY_QUERY } from '../home/list-query';
import { colorFilterValue, colorOptions, NONE, tagFilterValue, tagOptions, withColorFilter, withTagFilter } from './filter-options';

const CATALOG: OrganizerCatalog = {
  colors: [
    { id: 'onemli', name: 'Önemli', tone: 'red' },
    { id: 'yapilacak', name: 'Yapılacak', tone: 'yellow' },
    { id: 'yapildi', name: 'Yapıldı', tone: 'green' },
  ],
  // Deliberately not alphabetical: the filter sorts tags by name.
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

const labels = (options: { label: string; count: number }[]) => options.map((o) => `${o.label} · ${o.count}`);

describe('column filter options', () => {
  it('lists the colors in catalog order, then "Renksiz", each with its count and tone', () => {
    const options = colorOptions(ITEMS, CATALOG);
    expect(labels(options)).toEqual(['Önemli · 2', 'Yapılacak · 1', 'Yapıldı · 0', 'Renksiz · 2']);
    expect(options[0].hex).toBe(TONES.red.hex);
    expect(options.at(-1)!.value).toBe(NONE);
  });

  it('lists the tags by name, then "Etiketsiz", each with its count', () => {
    expect(labels(tagOptions(ITEMS, CATALOG))).toEqual(['Adil Bey · 1', 'Sözleşme · 1', 'Ünal Bey · 2', 'Etiketsiz · 2']);
  });

  it('counts every recording it is given, and follows them', () => {
    expect(labels(colorOptions([ITEMS[0]], CATALOG))).toEqual(['Önemli · 1', 'Yapılacak · 0', 'Yapıldı · 0', 'Renksiz · 0']);
  });
});

describe('column filter values', () => {
  it('shows the picked colors, "Renksiz" as its own entry, and hides ids that left the catalog', () => {
    expect(colorFilterValue({ ...EMPTY_QUERY, colors: ['onemli', 'gone'], noColor: true }, CATALOG)).toEqual(['onemli', NONE]);
  });

  it('shows "Etiketsiz" alone, or the known picked tags', () => {
    expect(tagFilterValue({ ...EMPTY_QUERY, untagged: true }, CATALOG)).toEqual([NONE]);
    expect(tagFilterValue({ ...EMPTY_QUERY, tags: ['unal', 'gone'] }, CATALOG)).toEqual(['unal']);
  });

  it('joins colors and "Renksiz", keeping the rest of the query', () => {
    const q = withColorFilter({ ...EMPTY_QUERY, q: 'ünal', sort: 'isim' }, ['onemli', NONE]);
    expect(q).toMatchObject({ colors: ['onemli'], noColor: true, q: 'ünal', sort: 'isim' });
    expect(withColorFilter(q, [])).toMatchObject({ colors: [], noColor: false });
  });

  it('picking a tag while "Etiketsiz" is on turns "Etiketsiz" off', () => {
    expect(withTagFilter({ ...EMPTY_QUERY, untagged: true }, [NONE], [NONE, 'unal'])).toMatchObject({ untagged: false, tags: ['unal'] });
  });

  it('picking "Etiketsiz" drops the picked tags', () => {
    expect(withTagFilter({ ...EMPTY_QUERY, tags: ['unal', 'adil'] }, ['unal', 'adil'], ['unal', 'adil', NONE])).toMatchObject({ untagged: true, tags: [] });
  });

  it('unpicking "Etiketsiz" or a tag just takes it away', () => {
    expect(withTagFilter({ ...EMPTY_QUERY, untagged: true }, [NONE], [])).toMatchObject({ untagged: false, tags: [] });
    expect(withTagFilter({ ...EMPTY_QUERY, tags: ['unal', 'adil'] }, ['unal', 'adil'], ['adil'])).toMatchObject({ untagged: false, tags: ['adil'] });
  });
});
