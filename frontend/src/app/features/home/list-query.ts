import { ParamMap, Params } from '@angular/router';
import { OrganizerCatalog, TranscriptSummary } from '@core/api/models';
import { trFold } from '@core/format/tr-fold';

export type SortKey = 'yeni' | 'eski' | 'renk' | 'isim';

/** The list's filter, search and sort. It lives in the URL (`?renk=&etiket=&q=&sira=`) so it survives reloads and can be shared. */
export interface ListQuery {
  /** Selected color ids; a recording matches any of them ("or"). */
  colors: string[];
  /** "Renksiz": also matches recordings with no color. Joins `colors` with "or". */
  noColor: boolean;
  /** Selected tag ids; a recording must have all of them ("and"). */
  tags: string[];
  /** "Etiketsiz": recordings with no tag. Excludes `tags`. */
  untagged: boolean;
  q: string;
  sort: SortKey;
}

export const EMPTY_QUERY: ListQuery = { colors: [], noColor: false, tags: [], untagged: false, q: '', sort: 'yeni' };

const SORTS: readonly SortKey[] = ['yeni', 'eski', 'renk', 'isim'];

/** URL token for "no color" / "no tag". */
const NONE = 'yok';

const segments = (value: string | null): string[] => (value ?? '').split(',').filter(Boolean);

export function parseQuery(params: ParamMap): ListQuery {
  const colors = segments(params.get('renk'));
  const tags = segments(params.get('etiket'));
  const untagged = tags.includes(NONE);
  const sort = params.get('sira');
  return {
    colors: colors.filter((id) => id !== NONE),
    noColor: colors.includes(NONE),
    tags: untagged ? [] : tags,
    untagged,
    q: params.get('q') ?? '',
    sort: SORTS.find((s) => s === sort) ?? 'yeni',
  };
}

/** Empty fields are `null`, which removes the key from the URL when used as query params. */
export function toQueryParams(q: ListQuery): Params {
  const colors = q.noColor ? [...q.colors, NONE] : q.colors;
  const tags = q.untagged ? [NONE] : q.tags;
  return {
    renk: colors.length ? colors.join(',') : null,
    etiket: tags.length ? tags.join(',') : null,
    q: q.q.trim() ? q.q : null,
    sira: q.sort === 'yeni' ? null : q.sort,
  };
}

/** Whether the query narrows the list. Like `applyQuery`, it ignores selected colors and tags that were deleted from the catalog. */
export function isFiltered(q: ListQuery, catalog: OrganizerCatalog): boolean {
  const knownColor = catalog.colors.some((c) => q.colors.includes(c.id));
  const knownTag = catalog.tags.some((t) => q.tags.includes(t.id));
  return knownColor || q.noColor || knownTag || q.untagged || q.q.trim() !== '';
}

const createdMs = (item: TranscriptSummary) => Date.parse(item.createdAt);

/**
 * Filters then sorts without touching `items`. Ids that are no longer in the catalog count as absent everywhere:
 * a selected color or tag that was deleted adds no condition, and a recording still pointing at one is treated as having none.
 */
export function applyQuery(items: TranscriptSummary[], q: ListQuery, catalog: OrganizerCatalog): TranscriptSummary[] {
  const colorRank = new Map(catalog.colors.map((c, i) => [c.id, i]));
  const knownTags = new Set(catalog.tags.map((t) => t.id));

  const colors = q.colors.filter((id) => colorRank.has(id));
  const tags = q.untagged ? [] : q.tags.filter((id) => knownTags.has(id));
  const needle = trFold(q.q.trim());

  const matches = (item: TranscriptSummary): boolean => {
    const colorId = item.colorId !== null && colorRank.has(item.colorId) ? item.colorId : null;
    const colorOk = colorId === null ? q.noColor : colors.includes(colorId);
    if ((colors.length > 0 || q.noColor) && !colorOk) return false;

    const tagsOk = q.untagged ? !item.tagIds.some((id) => knownTags.has(id)) : tags.every((id) => item.tagIds.includes(id));
    if (!tagsOk) return false;

    return !needle || trFold(item.name).includes(needle) || trFold(item.note).includes(needle);
  };

  const rank = (item: TranscriptSummary) => (item.colorId !== null ? (colorRank.get(item.colorId) ?? colorRank.size) : colorRank.size);
  const order: Record<SortKey, (a: TranscriptSummary, b: TranscriptSummary) => number> = {
    yeni: (a, b) => createdMs(b) - createdMs(a),
    eski: (a, b) => createdMs(a) - createdMs(b),
    renk: (a, b) => rank(a) - rank(b) || createdMs(b) - createdMs(a),
    isim: (a, b) => a.name.localeCompare(b.name, 'tr'),
  };

  return items.filter(matches).sort(order[q.sort]);
}
