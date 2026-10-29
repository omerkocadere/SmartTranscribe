import { trFold } from './tr-fold';

describe('trFold', () => {
  it('matches Turkish and ASCII spellings of the same name', () => {
    expect(trFold('ÜNAL')).toBe(trFold('unal'));
  });

  it.each([
    ['İstanbul', 'istanbul'],
    ['IŞIK', 'isik'],
    ['ısık', 'isik'],
    ['Çağrı Öğüt', 'cagri ogut'],
  ])('%s → %s', (input, expected) => {
    expect(trFold(input)).toBe(expected);
  });
});
