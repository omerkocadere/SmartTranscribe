import { OrganizerCatalog, TranscriptSummary } from '@core/api/models';
import { TONES } from '@core/organizer/tones';
import { ListQuery } from '../home/list-query';

/** The "Renksiz" / "Etiketsiz" entry in a column filter; no catalog id is ever this. */
export const NONE = 'yok';

/** One entry of the Renk or Etiket column filter, with how many recordings it would match on its own. */
export interface FilterOption {
  value: string;
  label: string;
  count: number;
  /** Tone of a color, drawn as a dot. */
  hex?: string;
}

/**
 * Counts per color and tag over every recording, whatever the current filter is. Ids that left the catalog count as absent:
 * a recording pointing at one has no color / no tag.
 */
function counts(items: TranscriptSummary[], catalog: OrganizerCatalog) {
  const knownColors = new Set(catalog.colors.map((c) => c.id));
  const knownTags = new Set(catalog.tags.map((t) => t.id));
  const byColor = new Map<string, number>();
  const byTag = new Map<string, number>();
  let noColor = 0;
  let untagged = 0;

  for (const item of items) {
    if (item.colorId !== null && knownColors.has(item.colorId)) byColor.set(item.colorId, (byColor.get(item.colorId) ?? 0) + 1);
    else noColor++;

    const own = new Set(item.tagIds.filter((id) => knownTags.has(id)));
    for (const id of own) byTag.set(id, (byTag.get(id) ?? 0) + 1);
    if (own.size === 0) untagged++;
  }
  return { byColor, byTag, noColor, untagged };
}

/** The colors in catalog order, then "Renksiz". */
export function colorOptions(items: TranscriptSummary[], catalog: OrganizerCatalog): FilterOption[] {
  const c = counts(items, catalog);
  return [
    ...catalog.colors.map((color) => ({ value: color.id, label: color.name, count: c.byColor.get(color.id) ?? 0, hex: TONES[color.tone].hex })),
    { value: NONE, label: 'Renksiz', count: c.noColor },
  ];
}

/** The tags by name (Turkish order), then "Etiketsiz". */
export function tagOptions(items: TranscriptSummary[], catalog: OrganizerCatalog): FilterOption[] {
  const c = counts(items, catalog);
  return [
    ...[...catalog.tags]
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'))
      .map((tag) => ({ value: tag.id, label: tag.name, count: c.byTag.get(tag.id) ?? 0 })),
    { value: NONE, label: 'Etiketsiz', count: c.untagged },
  ];
}

/** What the Renk filter shows as picked. Ids no longer in the catalog are not shown, and the next change drops them. */
export function colorFilterValue(q: ListQuery, catalog: OrganizerCatalog): string[] {
  const known = q.colors.filter((id) => catalog.colors.some((c) => c.id === id));
  return q.noColor ? [...known, NONE] : known;
}

/** What the Etiket filter shows as picked: "Etiketsiz" alone, or the known tags. */
export function tagFilterValue(q: ListQuery, catalog: OrganizerCatalog): string[] {
  return q.untagged ? [NONE] : q.tags.filter((id) => catalog.tags.some((t) => t.id === id));
}

/** Colors join with "or", "Renksiz" included. */
export function withColorFilter(q: ListQuery, picked: string[]): ListQuery {
  return { ...q, colors: picked.filter((v) => v !== NONE), noColor: picked.includes(NONE) };
}

/**
 * Tags narrow ("and"); "Etiketsiz" is the opposite, so picking it drops the tags and picking a tag drops it.
 * `before` is what the filter showed before this change.
 */
export function withTagFilter(q: ListQuery, before: string[], picked: string[]): ListQuery {
  if (picked.includes(NONE) && !before.includes(NONE)) return { ...q, untagged: true, tags: [] };
  return { ...q, untagged: false, tags: picked.filter((v) => v !== NONE) };
}
