import { TestBed } from '@angular/core/testing';
import { ListReturn } from './list-return';

describe('ListReturn', () => {
  it('leads to the home page until a list was opened', () => {
    const back = TestBed.inject(ListReturn);
    expect(back.url()).toBe('/');
    expect(back.label()).toBe('Ana sayfa');
  });

  it('remembers the last list address, query included, and names the list page', () => {
    const back = TestBed.inject(ListReturn);
    back.remember('/kayitlar?renk=onemli&sayfa=2');
    expect(back.url()).toBe('/kayitlar?renk=onemli&sayfa=2');
    expect(back.label()).toBe('Kayıtlar');
  });

  it('names the home page when the last list was its short one', () => {
    const back = TestBed.inject(ListReturn);
    back.remember('/kayitlar');
    back.remember('/?etiket=yok');
    expect(back.label()).toBe('Ana sayfa');
  });
});
