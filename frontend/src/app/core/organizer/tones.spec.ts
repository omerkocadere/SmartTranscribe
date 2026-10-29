import { ColorTone } from '@core/api/models';
import { TONES } from './tones';

/** WCAG relative luminance of a #rrggbb color. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const SURFACE_900 = '#1c1917'; // stone-900, the dark surface the tones are drawn on

describe('TONES', () => {
  it('lists the ten fixed tones in order', () => {
    expect(Object.keys(TONES)).toEqual(['red', 'orange', 'yellow', 'lime', 'green', 'cyan', 'blue', 'violet', 'pink', 'gray']);
  });

  it('labels every tone in Turkish', () => {
    expect(Object.values(TONES).map((t) => t.label)).toEqual([
      'Kırmızı',
      'Turuncu',
      'Sarı',
      'Limon',
      'Yeşil',
      'Camgöbeği',
      'Mavi',
      'Mor',
      'Pembe',
      'Gri',
    ]);
  });

  it.each(Object.keys(TONES) as ColorTone[])('%s reads as text on surface-900 (WCAG AA)', (tone) => {
    expect(contrast(TONES[tone].hex, SURFACE_900)).toBeGreaterThanOrEqual(4.5);
  });
});
