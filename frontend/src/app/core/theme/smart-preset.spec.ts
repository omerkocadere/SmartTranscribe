import { SmartPreset } from './smart-preset';

/** `0.875rem` → 0.875; only rem sizes are used in the preset. */
const rem = (size: string) => Number(size.replace('rem', ''));

describe('SmartPreset', () => {
  const components = (SmartPreset as { components: Record<string, { root: Record<string, string> }> }).components;

  it('never sets a tooltip or tag text smaller than text-sm (0.875rem)', () => {
    expect(rem(components['tooltip'].root['fontSize'])).toBeGreaterThanOrEqual(0.875);
    expect(rem(components['tag'].root['fontSize'])).toBeGreaterThanOrEqual(0.875);
  });

  it('keeps the text of small fields and buttons at text-sm (0.875rem)', () => {
    const semantic = (SmartPreset as { semantic: { formField: { sm: { fontSize: string } } } }).semantic;
    expect(rem(semantic.formField.sm.fontSize)).toBeGreaterThanOrEqual(0.875);
  });

  it('gives the tooltip room for a paragraph', () => {
    expect(rem(components['tooltip'].root['maxWidth'])).toBeGreaterThanOrEqual(28);
  });
});
