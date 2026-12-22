import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { adminGroup, adminStudentRow, adminUser, api, meHandler } from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';

describe('Admin students', () => {
  it('U7 distinguishes filtered empty results and clears filters', async () => {
    server.use(
      meHandler(adminUser),
      http.get(api('/admin/groups'), () => HttpResponse.json({ groups: [] })),
      http.get(api('/admin/students'), () =>
        HttpResponse.json({ data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 0 } }),
      ),
    );
    const user = userEvent.setup();
    const { router } = renderApp('/admin/students?q=missing', { token: 'token' });
    expect(await screen.findByText('No students match these filters.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(router.state.location.search).toBe('');
    expect(await screen.findByText('No students have registered yet.')).toBeVisible();
  });

  it('sends URL search, group, status and pagination to the API', async () => {
    const requests: URL[] = [];
    server.use(
      meHandler(adminUser),
      http.get(api('/admin/groups'), () => HttpResponse.json({ groups: [adminGroup()] })),
      http.get(api('/admin/students'), ({ request }) => {
        const url = new URL(request.url);
        requests.push(url);
        return HttpResponse.json({
          data: [adminStudentRow()],
          meta: { total: 41, page: Number(url.searchParams.get('page')), limit: 20, totalPages: 3 },
        });
      }),
    );
    const user = userEvent.setup();
    const { router } = renderApp('/admin/students?status=in_progress&groupId=none', {
      token: 'token',
    });
    await screen.findByRole('link', { name: 'Aarav Nair' });
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(requests.at(-1)?.searchParams.get('page')).toBe('2'));
    expect(router.state.location.search).toContain('page=2');
    await user.type(screen.getByLabelText('Search students'), 'Aarav');
    await waitFor(() => expect(requests.at(-1)?.searchParams.get('search')).toBe('Aarav'));
    expect(requests.at(-1)?.searchParams.get('page')).toBe('1');
    expect(requests.at(-1)?.searchParams.get('groupId')).toBe('none');
    expect(requests.at(-1)?.searchParams.get('status')).toBe('in_progress');
  });

  it('keeps a filter chosen while the search debounce is pending', async () => {
    const requests: URL[] = [];
    server.use(
      meHandler(adminUser),
      http.get(api('/admin/groups'), () => HttpResponse.json({ groups: [adminGroup()] })),
      http.get(api('/admin/students'), ({ request }) => {
        const url = new URL(request.url);
        requests.push(url);
        return HttpResponse.json({
          data: [adminStudentRow()],
          meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
        });
      }),
    );
    const { router } = renderApp('/admin/students', { token: 'token' });
    await screen.findByRole('link', { name: 'Aarav Nair' });

    fireEvent.change(screen.getByLabelText('Search students'), { target: { value: 'Aarav' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'in_progress' } });

    await waitFor(
      () => expect(new URLSearchParams(router.state.location.search).get('q')).toBe('Aarav'),
      { timeout: 1500 },
    );
    const params = new URLSearchParams(router.state.location.search);
    expect(params.get('status')).toBe('in_progress');
    await waitFor(() => expect(requests.at(-1)?.searchParams.get('search')).toBe('Aarav'));
    expect(requests.at(-1)?.searchParams.get('status')).toBe('in_progress');
  });

  it('offers a way back when the page number is past the end of the list', async () => {
    const requests: URL[] = [];
    server.use(
      meHandler(adminUser),
      http.get(api('/admin/groups'), () => HttpResponse.json({ groups: [] })),
      http.get(api('/admin/students'), ({ request }) => {
        const url = new URL(request.url);
        requests.push(url);
        const page = Number(url.searchParams.get('page') ?? '1');
        return HttpResponse.json({
          data: page > 3 ? [] : [adminStudentRow()],
          meta: { total: 41, page, limit: 20, totalPages: 3 },
        });
      }),
    );
    const user = userEvent.setup();
    const { router } = renderApp('/admin/students?page=9', { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: 'Page 9 is past the end of the list.' }),
    ).toBeVisible();
    expect(
      screen.getByText('The list has 3 pages. Go to the first page to see students.'),
    ).toBeVisible();
    expect(screen.queryByText('No students have registered yet.')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Go to first page' }));

    await waitFor(() =>
      expect(new URLSearchParams(router.state.location.search).get('page')).toBeNull(),
    );
    expect(await screen.findByRole('link', { name: 'Aarav Nair' })).toBeVisible();
    expect(requests.at(-1)?.searchParams.get('page')).toBe('1');
  });
});
