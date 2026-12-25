import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { api, errorResponse, meHandler, studentCourses, studentUser } from '../test/fixtures';
import { server } from '../test/msw/server';
import { renderApp } from '../test/renderApp';
import { nextForRole, safeNext } from './paths';
import userEvent from '@testing-library/user-event';

describe('Route guards', () => {
  it('U3 keeps the session token on a temporary server failure and offers retry', async () => {
    server.use(
      http.get(api('/auth/me'), () =>
        errorResponse(429, 'RATE_LIMITED', 'Too many requests. Try again in a minute.'),
      ),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'saved-token' });
    expect(await screen.findByText("Couldn't check your session.")).toBeVisible();
    expect(localStorage.getItem('jass.token')).toBe('saved-token');
    server.use(
      meHandler(studentUser),
      http.get(api('/courses'), () => HttpResponse.json({ courses: studentCourses })),
      http.get(api('/groups/me'), () => HttpResponse.json({ groups: [] })),
    );
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Create group' })).toBeEnabled();
  });
  it('sends an anonymous visitor to sign in with their original path', async () => {
    const { router } = renderApp('/app/group');
    await screen.findByRole('heading', { name: 'Sign in' });
    expect(router.state.location.pathname).toBe('/login');
    expect(new URLSearchParams(router.state.location.search).get('next')).toBe('/app/group');
  });
  it('shows permission denial when a student opens a professor route', async () => {
    server.use(meHandler(studentUser));
    renderApp('/professor', { token: 'token' });
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'This area is for professor accounts.',
    );
  });
  it('U2 clears an expired session during a data request', async () => {
    server.use(
      meHandler(studentUser),
      http.get(api('/courses'), () => errorResponse(401, 'UNAUTHORIZED', 'Sign in to continue.')),
      http.get(api('/assignments'), () =>
        errorResponse(401, 'UNAUTHORIZED', 'Sign in to continue.'),
      ),
    );
    const { router } = renderApp('/app', { token: 'expired-token' });
    expect(await screen.findByText('Your session expired. Sign in again.')).toBeVisible();
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(localStorage.getItem('jass.token')).toBeNull();
  });
  it('U2 clears an expired session discovered while checking the saved token', async () => {
    server.use(
      http.get(api('/auth/me'), () =>
        errorResponse(401, 'UNAUTHORIZED', 'Your session has expired. Sign in again.'),
      ),
    );
    const { router } = renderApp('/app', { token: 'expired-token' });
    expect(await screen.findByText('Your session expired. Sign in again.')).toBeVisible();
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(localStorage.getItem('jass.token')).toBeNull();
  });
  it('keeps the expired-session notice visible under StrictMode', async () => {
    server.use(
      http.get(api('/auth/me'), () =>
        errorResponse(401, 'UNAUTHORIZED', 'Your session has expired. Sign in again.'),
      ),
    );
    const { router } = renderApp('/app', { token: 'expired-token', strict: true });
    expect(await screen.findByText('Your session expired. Sign in again.')).toBeVisible();
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByText('Your session expired. Sign in again.')).toBeVisible();
  });
  it.each(['https://evil.test', '//evil.test', '/\\evil.test', '/login', '/register'])(
    'A10 rejects unsafe next path %s',
    (path) => {
      expect(safeNext(path)).toBeNull();
    },
  );
  it('keeps a return path only for the role that can open it', () => {
    expect(nextForRole('student', '/app/group')).toBe('/app/group');
    expect(nextForRole('professor', '/professor/students?q=rao')).toBe('/professor/students?q=rao');
    expect(nextForRole('student', '/professor/assignments')).toBeNull();
    expect(nextForRole('student', '/professor')).toBeNull();
    expect(nextForRole('professor', '/app/group')).toBeNull();
    expect(nextForRole('professor', '/app')).toBeNull();
    expect(nextForRole('student', '/login')).toBeNull();
  });
});
