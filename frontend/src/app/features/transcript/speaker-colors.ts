// Distinct on the dark stone surface; PrimeNG palette tokens, no raw hex.
const PALETTE = [
  'var(--p-orange-300)',
  'var(--p-sky-300)',
  'var(--p-emerald-300)',
  'var(--p-violet-300)',
  'var(--p-rose-300)',
  'var(--p-amber-200)',
  'var(--p-teal-300)',
  'var(--p-fuchsia-300)',
];

/**
 * Color by display *name*, not speaker key: when the user gives two keys the same name
 * (the same person across split parts), they read as one person.
 */
export function speakerColor(name: string, orderedNames: readonly string[]): string {
  const index = Math.max(0, orderedNames.indexOf(name));
  return PALETTE[index % PALETTE.length];
}
