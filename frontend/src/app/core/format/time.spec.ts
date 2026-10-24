import { formatClock } from './time';

describe('formatClock', () => {
  it.each([
    [0, '00:00:00'],
    [192_450, '00:03:12'],
    [7_265_000, '02:01:05'],
  ])('%i ms → %s', (ms, expected) => {
    expect(formatClock(ms)).toBe(expected);
  });
});
