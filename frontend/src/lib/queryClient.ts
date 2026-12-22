import { QueryClient } from '@tanstack/react-query';
import { isApiError } from './api';

/**
 * Shared query client. Retries only on network failures and 5xx responses, never
 * on 4xx: an expired session or a missing row will not fix itself on retry.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (isApiError(error) && error.status >= 400 && error.status < 500) return false;
          return failureCount < 2;
        },
      },
      mutations: {
        retry: false,
      },
    },
  });
}
