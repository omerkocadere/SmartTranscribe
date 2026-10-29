import { Selection } from './selection';

describe('Selection', () => {
  const ORDER = ['a', 'b', 'c', 'd', 'e'];
  const ids = (s: Selection) => [...s.ids()].sort();

  it('toggles one id on and off', () => {
    const s = new Selection();
    s.toggle('b');
    expect(ids(s)).toEqual(['b']);
    s.toggle('b');
    expect(ids(s)).toEqual([]);
  });

  it('selects the range between the last clicked id and this one with Shift, in the given order', () => {
    const s = new Selection();
    s.toggle('b', { range: false, ordered: ORDER });
    s.toggle('d', { range: true, ordered: ORDER });
    expect(ids(s)).toEqual(['b', 'c', 'd']);
  });

  it('selects a range backwards too', () => {
    const s = new Selection();
    s.toggle('d', { range: false, ordered: ORDER });
    s.toggle('b', { range: true, ordered: ORDER });
    expect(ids(s)).toEqual(['b', 'c', 'd']);
  });

  it('follows the order it is given at the time of the click, not the one of the first click', () => {
    const s = new Selection();
    s.toggle('a', { range: false, ordered: ORDER });
    s.toggle('c', { range: true, ordered: ['c', 'x', 'a'] });
    expect(ids(s)).toEqual(['a', 'c', 'x']);
  });

  it('deselects the whole range when the clicked one was selected', () => {
    const s = new Selection();
    s.setAll(ORDER, true);
    s.toggle('a', { range: false, ordered: ORDER });
    s.toggle('c', { range: true, ordered: ORDER });
    expect(ids(s)).toEqual(['d', 'e']);
  });

  it('acts as a plain click when Shift is held but nothing was clicked before, or that one is not in the order', () => {
    const s = new Selection();
    s.toggle('c', { range: true, ordered: ORDER });
    expect(ids(s)).toEqual(['c']);
    s.toggle('zz', { range: false, ordered: [...ORDER, 'zz'] });
    s.toggle('e', { range: true, ordered: ORDER });
    expect(ids(s)).toEqual(['c', 'e', 'zz']);
  });

  it('setAll adds or removes exactly the given ids and keeps the others', () => {
    const s = new Selection();
    s.toggle('z');
    s.setAll(['a', 'b'], true);
    expect(ids(s)).toEqual(['a', 'b', 'z']);
    s.setAll(['a'], false);
    expect(ids(s)).toEqual(['b', 'z']);
  });

  it('clear drops everything', () => {
    const s = new Selection();
    s.setAll(ORDER, true);
    s.clear();
    expect(ids(s)).toEqual([]);
  });

  it('retain drops what is no longer in the list, and keeps the same set when nothing was dropped', () => {
    const s = new Selection();
    s.setAll(['a', 'b', 'c'], true);
    s.retain(['a', 'c', 'x']);
    expect(ids(s)).toEqual(['a', 'c']);

    const before = s.ids();
    s.retain(['a', 'c']);
    expect(s.ids()).toBe(before);
  });

  it('reports none, some or all for the visible ids only', () => {
    const s = new Selection();
    expect(s.state(['a', 'b'])).toBe('none');
    s.toggle('a');
    expect(s.state(['a', 'b'])).toBe('some');
    s.toggle('b');
    expect(s.state(['a', 'b'])).toBe('all');
    // A selected id that is hidden does not count for the visible ones.
    s.toggle('z');
    expect(s.state(['a', 'b'])).toBe('all');
    expect(s.state(['a', 'b', 'c'])).toBe('some');
    expect(s.state(['c'])).toBe('none');
    expect(s.state([])).toBe('none');
  });
});
