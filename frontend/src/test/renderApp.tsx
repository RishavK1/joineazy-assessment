import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { TOKEN_STORAGE_KEY } from '../lib/api';
import { createQueryClient } from '../lib/queryClient';
import { routes } from '../router';

export interface RenderAppOptions {
  /** When set, the token is stored before render, as an existing session would be. */
  token?: string | null;
  /** Wraps the app in StrictMode to mirror the real entry point. */
  strict?: boolean;
}

/**
 * Renders the real route table inside a memory router with fresh providers.
 * With a token, the AuthProvider calls /auth/me, so handlers must answer it.
 */
export function renderApp(initialPath = '/', options: RenderAppOptions = {}) {
  if (options.token) window.localStorage.setItem(TOKEN_STORAGE_KEY, options.token);
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({
    queries: { retry: false, staleTime: 0 },
    mutations: { retry: false },
  });
  const router = createMemoryRouter(routes, { initialEntries: [initialPath] });
  const tree: ReactNode = (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
  const result = render(options.strict ? <StrictMode>{tree}</StrictMode> : tree);
  return { ...result, router, queryClient };
}
