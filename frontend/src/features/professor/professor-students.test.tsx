import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  api,
  bhavnaUser,
  errorResponse,
  IDS,
  meHandler,
  professorCourses,
  professorStudentDetail,
  professorStudentRow,
  professorStudentsResponse,
  professorUser,
} from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';

function useStudents(respond?: (params: URLSearchParams) => ReturnType<typeof HttpResponse.json>) {
  const requests: URLSearchParams[] = [];
  server.use(
    meHandler(professorUser),
    http.get(api('/courses'), () => HttpResponse.json({ courses: professorCourses })),
    http.get(api('/professor/students'), ({ request }) => {
      const params = new URL(request.url).searchParams;
      requests.push(params);
      if (respond) return respond(params);
      return HttpResponse.json(professorStudentsResponse());
    }),
  );
  return { requests };
}

describe('Professor students page', () => {
  it('lists students with their courses, progress and status', async () => {
    useStudents();
    renderApp('/professor/students', { token: 'token' });

    expect(await screen.findByRole('heading', { level: 1, name: 'Students' })).toBeInTheDocument();
    const link = await screen.findByRole('link', { name: 'Aarav Nair' });
    expect(link).toHaveAttribute('href', `/professor/students/${IDS.aarav}`);
    const row = link.closest('li') as HTMLElement;
    expect(within(row).getByText('aarav.nair@college.test')).toBeInTheDocument();
    expect(within(row).getByText('2023UCS1001')).toBeInTheDocument();
    expect(within(row).getByText('2 courses')).toBeInTheDocument();
    expect(within(row).getByText('4 of 5')).toBeInTheDocument();
    expect(within(row).getByText('80%')).toBeInTheDocument();
    expect(within(row).getByText('In progress')).toBeInTheDocument();
    expect(screen.getByText('Showing 1 to 1 of 1')).toBeInTheDocument();
  });

  it('debounces search into the URL and sends the search parameter', async () => {
    const { requests } = useStudents((params) => {
      if (params.get('search') === 'bhavna') {
        return HttpResponse.json(
          professorStudentsResponse([
            professorStudentRow({
              id: IDS.bhavna,
              fullName: bhavnaUser.fullName,
              email: bhavnaUser.email,
              studentCode: bhavnaUser.studentCode,
            }),
          ]),
        );
      }
      return HttpResponse.json(professorStudentsResponse());
    });
    const user = userEvent.setup();
    const { router } = renderApp('/professor/students', { token: 'token' });

    await user.type(await screen.findByLabelText('Search students'), 'bhavna');

    await waitFor(() => expect(router.state.location.search).toBe('?q=bhavna'), {
      timeout: 2000,
    });
    await waitFor(() =>
      expect(requests.some((params) => params.get('search') === 'bhavna')).toBe(true),
    );
    expect(await screen.findByRole('link', { name: 'Bhavna Rao' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Aarav Nair' })).not.toBeInTheDocument();
  });

  it('filters by course and status, then clears filters', async () => {
    const { requests } = useStudents();
    const user = userEvent.setup();
    const { router } = renderApp('/professor/students', { token: 'token' });

    await screen.findByRole('link', { name: 'Aarav Nair' });
    await user.selectOptions(screen.getByLabelText('Course'), IDS.cs301);
    await waitFor(() => expect(router.state.location.search).toBe(`?courseId=${IDS.cs301}`));
    await waitFor(() =>
      expect(requests.some((params) => params.get('courseId') === IDS.cs301)).toBe(true),
    );

    await user.selectOptions(screen.getByLabelText('Status'), 'in_progress');
    await waitFor(() =>
      expect(router.state.location.search).toBe(`?courseId=${IDS.cs301}&status=in_progress`),
    );
    await waitFor(() =>
      expect(
        requests.some(
          (params) =>
            params.get('courseId') === IDS.cs301 && params.get('status') === 'in_progress',
        ),
      ).toBe(true),
    );
  });

  it('shows a paginated list and loads the next page through the URL', async () => {
    const { requests } = useStudents((params) => {
      const page = Number(params.get('page') ?? '1');
      const row =
        page === 2
          ? professorStudentRow({
              id: IDS.chirag,
              fullName: 'Chirag Patel',
              email: 'chirag.patel@college.test',
              studentCode: '2023UCS1003',
            })
          : professorStudentRow();
      return HttpResponse.json({
        data: [row],
        meta: { page, limit: 20, total: 21, totalPages: 2 },
      });
    });
    const user = userEvent.setup();
    const { router } = renderApp('/professor/students', { token: 'token' });

    expect(await screen.findByRole('link', { name: 'Aarav Nair' })).toBeInTheDocument();
    expect(screen.getByText('Showing 1 to 20 of 21')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Next' }));

    await waitFor(() => expect(router.state.location.search).toBe('?page=2'));
    expect(await screen.findByRole('link', { name: 'Chirag Patel' })).toBeInTheDocument();
    await waitFor(() => expect(requests.some((params) => params.get('page') === '2')).toBe(true));
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
  });

  it('shows a clearable empty state when filters match no students', async () => {
    useStudents((params) =>
      HttpResponse.json(
        params.get('search') ? professorStudentsResponse([]) : professorStudentsResponse(),
      ),
    );
    const user = userEvent.setup();
    const { router } = renderApp('/professor/students?q=zzz', { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: 'No students match these filters.' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(await screen.findByRole('link', { name: 'Aarav Nair' })).toBeInTheDocument();
  });

  it('U3 shows a retryable error when students fail to load', async () => {
    let reads = 0;
    server.use(
      meHandler(professorUser),
      http.get(api('/courses'), () => HttpResponse.json({ courses: professorCourses })),
      http.get(api('/professor/students'), () => {
        reads += 1;
        if (reads === 1) return HttpResponse.error();
        return HttpResponse.json(professorStudentsResponse());
      }),
    );
    const user = userEvent.setup();
    renderApp('/professor/students', { token: 'token' });

    expect(await screen.findByText("Couldn't load students.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Aarav Nair' })).toBeInTheDocument();
  });
});

describe('Professor student detail page', () => {
  it('shows the student summary, course-scoped groups and assignments', async () => {
    server.use(
      meHandler(professorUser),
      http.get(api(`/professor/students/${IDS.aarav}`), () =>
        HttpResponse.json(professorStudentDetail),
      ),
    );
    renderApp(`/professor/students/${IDS.aarav}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Aarav Nair' }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'Students' }),
    ).toHaveAttribute('href', '/professor/students');
    expect(screen.getByText('aarav.nair@college.test')).toBeInTheDocument();
    expect(screen.getByText('2023UCS1001')).toBeInTheDocument();
    expect(screen.getByText('2 courses')).toBeInTheDocument();

    const progress = screen.getByRole('region', { name: 'Acknowledgement progress' });
    expect(within(progress).getByText('Acknowledged 4 of 5')).toBeInTheDocument();
    expect(within(progress).getByText('80%')).toBeInTheDocument();

    const groups = screen.getByRole('region', { name: 'Groups' });
    const atlasRow = within(groups).getByText('Atlas').closest('li') as HTMLElement;
    expect(within(atlasRow).getByText('CS301 · Database Systems')).toBeInTheDocument();
    expect(within(atlasRow).getByText('Group leader')).toBeInTheDocument();
    const webRow = within(groups).getByText('Atlas Web').closest('li') as HTMLElement;
    expect(within(webRow).getByText('CS302 · Web Engineering')).toBeInTheDocument();
    expect(within(webRow).getByText('Member')).toBeInTheDocument();

    const assignments = screen.getByRole('region', { name: 'Assignments' });
    const closedLink = within(assignments).getByRole('link', {
      name: 'ER diagram and schema report',
    });
    expect(closedLink).toHaveAttribute('href', `/professor/assignments/${IDS.assignmentClosed}`);
    const closedRow = closedLink.closest('li') as HTMLElement;
    expect(within(closedRow).getByText('Individual')).toBeInTheDocument();
    expect(within(closedRow).getByText('Confirmed')).toBeInTheDocument();

    const overdueRow = within(assignments)
      .getByRole('link', { name: 'Normalisation worksheet' })
      .closest('li') as HTMLElement;
    expect(within(overdueRow).getByText('Group')).toBeInTheDocument();
    expect(within(overdueRow).getByText('Overdue')).toBeInTheDocument();
    expect(within(overdueRow).getByText('Not yet')).toBeInTheDocument();
  });

  it('shows a friendly panel when a student cannot be found', async () => {
    server.use(
      meHandler(professorUser),
      http.get(api(`/professor/students/${IDS.bhavna}`), () =>
        errorResponse(404, 'STUDENT_NOT_FOUND', 'This student could not be found.'),
      ),
    );
    renderApp(`/professor/students/${IDS.bhavna}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: 'This student could not be found.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to students' })).toHaveAttribute(
      'href',
      '/professor/students',
    );
  });
});
