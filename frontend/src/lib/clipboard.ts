/**
 * Copies text using the async Clipboard API. Resolves false when the browser
 * blocks or lacks clipboard access so the UI can show the manual copy fallback.
 */
export async function copyText(value: string): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}
