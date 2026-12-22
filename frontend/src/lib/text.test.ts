import { describe, expect, it } from 'vitest';
import { collapseWhitespace } from './text';

describe('collapseWhitespace', () => {
  it('folds whitespace runs and control characters into single spaces like the server', () => {
    expect(collapseWhitespace('  Aarav\u0000\u0007  Nair\t\nRao  ')).toBe('Aarav Nair Rao');
    expect(collapseWhitespace('\u0000')).toBe('');
  });
});
