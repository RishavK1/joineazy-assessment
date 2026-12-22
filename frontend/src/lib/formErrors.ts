import { isApiError } from './api';

export interface ServerFormErrors {
  /** Field-level messages keyed by form field name. */
  fields: Record<string, string>;
  /** Form-level alert message, or null when every error attached to a field. */
  message: string | null;
}

/**
 * Splits an API error into field errors and a form-level message. Known fields
 * receive their server message; anything else becomes a form-level alert.
 */
export function serverErrorToForm(
  error: unknown,
  knownFields: readonly string[],
): ServerFormErrors {
  if (!isApiError(error)) {
    return {
      fields: {},
      message: 'Something went wrong. Check your connection and try again.',
    };
  }
  const fields: Record<string, string> = {};
  let unmatched = false;
  if (error.fields) {
    for (const [key, value] of Object.entries(error.fields)) {
      if (knownFields.includes(key)) fields[key] = value;
      else unmatched = true;
    }
  }
  const hasFieldErrors = Object.keys(fields).length > 0;
  if (hasFieldErrors && !unmatched) return { fields, message: null };
  if (error.code === 'VALIDATION_ERROR' && !hasFieldErrors) {
    return { fields, message: error.message };
  }
  return { fields, message: error.message };
}
