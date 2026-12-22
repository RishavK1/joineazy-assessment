import { API_URL } from './env';

export const TOKEN_STORAGE_KEY = 'jass.token';
export const AUTH_EXPIRED_EVENT = 'jass:auth-expired';

const REQUEST_TIMEOUT_MS = 15_000;

export interface ApiErrorShape {
  code: string;
  message: string;
  fields?: Record<string, string>;
  details?: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, string>;
  readonly details?: unknown;

  constructor(status: number, shape: ApiErrorShape) {
    super(shape.message);
    this.name = 'ApiError';
    this.status = status;
    this.code = shape.code;
    this.fields = shape.fields;
    this.details = shape.details;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function readToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function writeToken(token: string | null): void {
  try {
    if (token === null) window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    else window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Storage can be unavailable in private modes; the session then lasts for this page only.
  }
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Attach the stored bearer token. Defaults to true. */
  auth?: boolean;
  /** Emit the session-expired event on a 401 response. Defaults to true when a token was sent. */
  notifyOnUnauthorized?: boolean;
  signal?: AbortSignal;
}

function isErrorEnvelope(value: unknown): value is { error: ApiErrorShape } {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = (value as { error?: unknown }).error;
  return (
    typeof candidate === 'object' &&
    candidate !== null &&
    typeof (candidate as { code?: unknown }).code === 'string' &&
    typeof (candidate as { message?: unknown }).message === 'string'
  );
}

function networkError(): ApiError {
  return new ApiError(0, {
    code: 'NETWORK_ERROR',
    message: "Couldn't reach the server. Check your connection and try again.",
  });
}

function timeoutError(): ApiError {
  return new ApiError(0, {
    code: 'TIMEOUT',
    message: 'The server took too long to respond. Try again.',
  });
}

/**
 * Fetch wrapper: attaches the bearer token, enforces a 15 second timeout, turns
 * the error envelope into ApiError and broadcasts session expiry on 401.
 */
export async function api<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, notifyOnUnauthorized = true, signal } = options;

  const token = auth ? readToken() : null;
  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  const onExternalAbort = (): void => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    if (signal?.aborted) {
      // The caller cancelled this request (for example a query replaced by newer params).
      throw error instanceof Error ? error : new DOMException('Aborted', 'AbortError');
    }
    throw timedOut ? timeoutError() : networkError();
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onExternalAbort);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const shape: ApiErrorShape = isErrorEnvelope(payload)
      ? payload.error
      : {
          code: response.status === 401 ? 'UNAUTHORIZED' : 'INTERNAL',
          message:
            response.status === 401
              ? 'Sign in to continue.'
              : 'Something went wrong on our side. Try again in a moment.',
        };
    if (response.status === 401 && token && notifyOnUnauthorized) {
      window.dispatchEvent(
        new CustomEvent(AUTH_EXPIRED_EVENT, {
          detail: { message: 'Your session expired. Sign in again.' },
        }),
      );
    }
    throw new ApiError(response.status, shape);
  }

  return payload as T;
}

/** Builds a query string, dropping empty and undefined values. */
export function withQuery(
  path: string,
  params: Record<string, string | number | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '') continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}
