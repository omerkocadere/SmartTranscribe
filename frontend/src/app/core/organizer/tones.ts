import { ColorTone } from '@core/api/models';

/**
 * The fixed palette. Colors in the catalog store only the tone key; the hex lives here.
 * Every hex keeps at least 4.5:1 contrast as text on the dark surface-900 (checked in tones.spec.ts).
 */
export const TONES: Record<ColorTone, { label: string; hex: string }> = {
  red: { label: 'Kırmızı', hex: '#f87171' },
  orange: { label: 'Turuncu', hex: '#fb923c' },
  yellow: { label: 'Sarı', hex: '#facc15' },
  lime: { label: 'Limon', hex: '#a3e635' },
  green: { label: 'Yeşil', hex: '#34d399' },
  cyan: { label: 'Camgöbeği', hex: '#22d3ee' },
  blue: { label: 'Mavi', hex: '#60a5fa' },
  violet: { label: 'Mor', hex: '#a78bfa' },
  pink: { label: 'Pembe', hex: '#f472b6' },
  gray: { label: 'Gri', hex: '#a1a1aa' },
};
