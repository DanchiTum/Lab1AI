import { describe, expect, it } from 'vitest';

import { formatDuration } from './format-duration';

describe('formatDuration', () => {
  it('перетворює мілісекунди на MM:SS', () => {
    expect(formatDuration(65_000)).toBe('01:05');
    expect(formatDuration(120_000)).toBe('02:00');
  });

  it('нуль дає 00:00', () => {
    expect(formatDuration(0)).toBe('00:00');
  });

  it('одну секунду показує з провідним нулем у секундах', () => {
    expect(formatDuration(1_000)).toBe('00:01');
    expect(formatDuration(9_000)).toBe('00:09');
  });

  it('додає провідний нуль до хвилин', () => {
    expect(formatDuration(59_000)).toBe('00:59');
    expect(formatDuration(60_000)).toBe('01:00');
    expect(formatDuration(9 * 60_000)).toBe('09:00');
  });

  it('обрізає дрібні залишки мілісекунд, а не округлює вгору', () => {
    expect(formatDuration(1_999)).toBe('00:01');
    expect(formatDuration(59_999)).toBe('00:59');
    expect(formatDuration(119_999)).toBe('01:59');
  });

  it('хвилини не згортаються в години', () => {
    expect(formatDuration(60 * 60_000)).toBe('60:00');
    expect(formatDuration(100 * 60_000)).toBe('100:00');
  });

  it('від’ємну тривалість обрізає до нуля', () => {
    expect(formatDuration(-1)).toBe('00:00');
    expect(formatDuration(-500)).toBe('00:00');
    expect(formatDuration(-65_000)).toBe('00:00');
  });

  it('кидає помилку для NaN і нескінченних значень', () => {
    expect(() => formatDuration(Number.NaN)).toThrow(RangeError);
    expect(() => formatDuration(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => formatDuration(Number.NEGATIVE_INFINITY)).toThrow(RangeError);
  });
});
