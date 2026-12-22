/**
 * Collapses whitespace runs and control characters into single spaces and trims
 * the ends, matching the normalization the server applies before validation.
 */
export function collapseWhitespace(value: string): string {
  return value.replace(/[\s\p{Cc}]+/gu, ' ').trim();
}
