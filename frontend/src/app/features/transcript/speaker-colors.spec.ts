import { speakerColor } from './speaker-colors';

describe('speakerColor', () => {
  it('gives the same name the same color and different names different colors', () => {
    const names = ['Ünal Bey', 'Eli'];
    expect(speakerColor('Ünal Bey', names)).toBe(speakerColor('Ünal Bey', names));
    expect(speakerColor('Ünal Bey', names)).not.toBe(speakerColor('Eli', names));
  });

  it('cycles through the palette instead of running out', () => {
    const names = Array.from({ length: 10 }, (_, i) => `K${i}`);
    expect(speakerColor('K8', names)).toBe(speakerColor('K0', names));
  });
});
