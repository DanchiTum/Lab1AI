import { describe, expect, it } from 'vitest';

import { formatDuration } from './format';

describe('formatDuration', () => {
  it('перетворює 65000 мс у "01:05"', () => {
    expect(formatDuration(65_000)).toBe('01:05');
  });

  it('нуль дає "00:00"', () => {
    expect(formatDuration(0)).toBe('00:00');
  });

  it('120000 мс дає "02:00"', () => {
    expect(formatDuration(120_000)).toBe('02:00');
  });

  it('відкидає частку секунди', () => {
    expect(formatDuration(1_999)).toBe('00:01');
    expect(formatDuration(999)).toBe('00:00');
  });

  it('падає нулем до двох цифр', () => {
    expect(formatDuration(5_000)).toBe('00:05');
    expect(formatDuration(61_000)).toBe('01:01');
  });

  it('хвилини більші за 99 не обрізаються', () => {
    expect(formatDuration(600_000)).toBe('10:00');
    expect(formatDuration(3_600_000)).toBe('60:00');
  });
});
