import { describe, expect, it } from 'vitest';
import { fromDatetimeLocalValue } from './format';

describe('fromDatetimeLocalValue', () => {
  it('parses valid local values, including leap days and optional seconds', () => {
    const withoutSeconds = fromDatetimeLocalValue('2028-02-29T10:30');
    expect(withoutSeconds.getFullYear()).toBe(2028);
    expect(withoutSeconds.getMonth()).toBe(1);
    expect(withoutSeconds.getDate()).toBe(29);
    expect(withoutSeconds.getHours()).toBe(10);
    expect(withoutSeconds.getMinutes()).toBe(30);
    expect(withoutSeconds.getSeconds()).toBe(0);

    const withSeconds = fromDatetimeLocalValue('2096-12-31T23:59:58');
    expect(withSeconds.getFullYear()).toBe(2096);
    expect(withSeconds.getMonth()).toBe(11);
    expect(withSeconds.getDate()).toBe(31);
    expect(withSeconds.getHours()).toBe(23);
    expect(withSeconds.getMinutes()).toBe(59);
    expect(withSeconds.getSeconds()).toBe(58);
  });

  it.each([
    '2026-02-30T10:00',
    '2026-02-29T10:00',
    '2100-02-29T10:00',
    '2026-04-31T10:00',
    '2026-13-01T10:00',
    '2026-00-10T10:00',
    '2026-01-00T10:00',
    '2026-01-01T24:00',
    '2026-01-01T10:60',
    '2026-01-01T10:00:60',
    '2026-01-01T10:00:00.000',
    'not-a-date',
  ])('rejects rollover or malformed value %s', (value) => {
    expect(Number.isNaN(fromDatetimeLocalValue(value).getTime())).toBe(true);
  });
});
