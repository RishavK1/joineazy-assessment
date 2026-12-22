const DEFAULT_API_URL = 'http://localhost:4000/api/v1';

function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, '');
}

/** Base URL of the JASS API including the /api/v1 prefix. */
export const API_URL = normalizeBaseUrl(import.meta.env.VITE_API_URL ?? DEFAULT_API_URL);
