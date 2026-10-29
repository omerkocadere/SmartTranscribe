import Aura from '@primeuix/themes/aura';
import { SmartPreset } from './smart-preset';

/** WCAG contrast ratio of two `#rrggbb` colors. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** `0.875rem` → 0.875; only rem sizes are used in the preset. */
const rem = (size: string) => Number(size.replace('rem', ''));

describe('SmartPreset', () => {
  const components = (SmartPreset as { components: Record<string, { root: Record<string, string> }> }).components;

  it('never sets a tooltip or tag text smaller than text-sm (0.875rem)', () => {
    expect(rem(components['tooltip'].root['fontSize'])).toBeGreaterThanOrEqual(0.875);
    expect(rem(components['tag'].root['fontSize'])).toBeGreaterThanOrEqual(0.875);
  });

  it('never sets the text of a chip label or a small message smaller than text-sm (0.875rem)', () => {
    const preset = SmartPreset as unknown as {
      components: { chip: { label: { fontSize: string } }; message: { text: { sm: { fontSize: string } } } };
    };
    expect(rem(preset.components.chip.label.fontSize)).toBeGreaterThanOrEqual(0.875);
    expect(rem(preset.components.message.text.sm.fontSize)).toBeGreaterThanOrEqual(0.875);
  });

  it('keeps the text of small fields and buttons at text-sm (0.875rem)', () => {
    const semantic = (SmartPreset as { semantic: { formField: { sm: { fontSize: string } } } }).semantic;
    expect(rem(semantic.formField.sm.fontSize)).toBeGreaterThanOrEqual(0.875);
  });

  it('gives the tooltip room for a paragraph', () => {
    expect(rem(components['tooltip'].root['maxWidth'])).toBeGreaterThanOrEqual(28);
  });

  it('draws the tooltip light on the dark app, so it stands off a hovered row and the page, with readable contrast', () => {
    const root = components['tooltip'].root;
    expect(root['background']).toBe('{surface.100}');
    expect(root['color']).toBe('{surface.900}');
    // The surfaces are the stone palette (see the preset's colorScheme).
    const stone = (Aura as unknown as { primitive: { stone: Record<number, string> } }).primitive.stone;
    expect(contrast(stone[100], stone[900])).toBeGreaterThanOrEqual(4.5);
    // One valid shadow: the theme wraps a comma list of shadows in calc(), which the browser drops (no shadow at all).
    expect(root['shadow']).toBe('0 8px 24px rgb(0 0 0 / 0.55)');
    expect(root['shadow']).not.toContain(',');
  });
});
