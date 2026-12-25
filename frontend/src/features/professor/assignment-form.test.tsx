import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { fromDatetimeLocalValue } from '../../lib/format';
import {
  api,
  errorResponse,
  IDS,
  meHandler,
  professorAssignmentDetail,
  professorAssignments,
  professorCourses,
  professorUser,
} from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';

function useCourses(courses = professorCourses) {
  server.use(
    meHandler(professorUser),
    http.get(api('/courses'), () => HttpResponse.json({ courses })),
  );
}

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Title'), '  New   assignment  ');
  await user.type(screen.getByLabelText('Description'), '  Submit the report.  ');
  await user.type(screen.getByLabelText('Due date and time'), '2099-12-30T10:00');
  await user.type(screen.getByLabelText('OneDrive link'), 'https://1drv.ms/f/s!new-link');
}

describe('Create assignment form', () => {
  it('preselects the course from ?courseId= and validates before sending anything', async () => {
    useCourses();
    let requests = 0;
    server.use(
      http.post(api('/assignments'), () => {
        requests += 1;
        return HttpResponse.json({});
      }),
    );
    const user = userEvent.setup();
    renderApp(`/professor/assignments/new?courseId=${IDS.cs302}`, { token: 'token' });

    expect(await screen.findByLabelText('Course')).toHaveValue(IDS.cs302);
    expect(
      within(screen.getByLabelText('Course')).getByRole('option', {
        name: 'CS301 · Database Systems',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'New assignment' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^Individual/ })).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Create assignment' }));

    expect(await screen.findByText('Check these fields before saving.')).toBeInTheDocument();
    expect(screen.getByText('Title: Use 3 to 120 characters for the title.')).toBeInTheDocument();
    expect(screen.getByText('Description: Add a description.')).toBeInTheDocument();
    expect(screen.getByText('Due date and time: Choose a due date and time.')).toBeInTheDocument();
    expect(screen.getByText('OneDrive link: Add the OneDrive link.')).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toHaveAttribute('aria-invalid', 'true');
    expect(requests).toBe(0);
  });

  it('rejects a past due date and a non-https link', async () => {
    useCourses();
    renderApp('/professor/assignments/new', { token: 'token' });
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Title'), 'Valid title');
    await user.type(screen.getByLabelText('Description'), 'Description');
    await user.type(screen.getByLabelText('Due date and time'), '2020-01-01T10:00');
    await user.type(screen.getByLabelText('OneDrive link'), 'http://insecure.test/folder');
    await user.click(screen.getByRole('button', { name: 'Create assignment' }));

    expect(
      await screen.findByText('Choose a due date at least a minute from now.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Enter a full link that starts with https:// and has no spaces.'),
    ).toBeInTheDocument();
  });

  it('creates a group assignment with the normalised payload and opens its detail page', async () => {
    useCourses();
    let sent: Record<string, unknown> | null = null;
    const created = professorAssignmentDetail({
      id: IDS.assignmentGroup,
      title: 'New assignment',
      submissionType: 'group',
      course: {
        ...professorAssignmentDetail().course,
        id: IDS.cs302,
        code: 'CS302',
        title: 'Web Engineering',
      },
    });
    server.use(
      http.post(api('/assignments'), async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ assignment: created }, { status: 201 });
      }),
      http.get(api(`/assignments/${IDS.assignmentGroup}`), () =>
        HttpResponse.json({ assignment: created }),
      ),
    );
    const user = userEvent.setup();
    const { router } = renderApp(`/professor/assignments/new?courseId=${IDS.cs301}`, {
      token: 'token',
    });

    await fillValidForm(user);
    await user.click(screen.getByRole('radio', { name: /^Group/ }));
    expect(screen.getByRole('radio', { name: /^Group/ })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Create assignment' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/professor/assignments/${IDS.assignmentGroup}`),
    );
    expect(sent).toEqual({
      courseId: IDS.cs301,
      title: 'New assignment',
      description: 'Submit the report.',
      dueDate: fromDatetimeLocalValue('2099-12-30T10:00').toISOString(),
      onedriveLink: 'https://1drv.ms/f/s!new-link',
      submissionType: 'group',
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Assignment created.');
  });

  it('maps COURSE_LOCKED and SUBMISSION_TYPE_LOCKED onto the matching fields', async () => {
    useCourses();
    let attempt = 0;
    server.use(
      http.post(api('/assignments'), () => {
        attempt += 1;
        if (attempt === 1) {
          return errorResponse(
            409,
            'COURSE_LOCKED',
            'This assignment already has acknowledgements, so its course cannot be changed.',
          );
        }
        return errorResponse(
          409,
          'SUBMISSION_TYPE_LOCKED',
          'This assignment already has acknowledgements, so its submission type cannot be changed.',
        );
      }),
    );
    const user = userEvent.setup();
    renderApp('/professor/assignments/new', { token: 'token' });

    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: 'Create assignment' }));

    expect(
      await screen.findByText(
        'This assignment already has acknowledgements, so its course cannot be changed.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Course')).toHaveAttribute('aria-invalid', 'true');

    await user.click(screen.getByRole('button', { name: 'Create assignment' }));
    expect(
      await screen.findByText(
        'This assignment already has acknowledgements, so its submission type cannot be changed.',
      ),
    ).toBeInTheDocument();
  });

  it('shows a form-level alert for an unexpected server failure', async () => {
    useCourses();
    server.use(
      http.post(api('/assignments'), () =>
        errorResponse(500, 'INTERNAL', 'Something went wrong on our side. Try again in a moment.'),
      ),
    );
    const user = userEvent.setup();
    renderApp('/professor/assignments/new', { token: 'token' });

    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: 'Create assignment' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong on our side. Try again in a moment.',
    );
  });

  it('explains when the professor does not teach any courses yet', async () => {
    useCourses([]);
    renderApp('/professor/assignments/new', { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: "You don't teach any courses yet." }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'Assignments' }),
    ).toHaveAttribute('href', '/professor/assignments');
  });
});

describe('Edit assignment form', () => {
  it('locks course and submission type once acknowledgements exist and saves other edits', async () => {
    const detail = professorAssignmentDetail();
    let patchBody: unknown;
    useCourses();
    server.use(
      http.get(api(`/assignments/${detail.id}`), () => HttpResponse.json({ assignment: detail })),
      http.patch(api(`/assignments/${detail.id}`), async ({ request }) => {
        patchBody = await request.json();
        return HttpResponse.json({ assignment: { ...detail, title: 'Updated title' } });
      }),
    );
    const user = userEvent.setup();
    const { router } = renderApp(`/professor/assignments/${detail.id}/edit`, {
      token: 'token',
    });

    expect(await screen.findByLabelText('Course')).toBeDisabled();
    expect(screen.getByRole('heading', { level: 1, name: 'Edit assignment' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^Individual/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /^Group/ })).toBeDisabled();
    expect(
      screen.getByText(
        'This assignment already has acknowledgements, so its course cannot be changed.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'This assignment already has acknowledgements, so its submission type cannot be changed.',
      ),
    ).toBeInTheDocument();

    const titleInput = screen.getByLabelText('Title');
    await user.clear(titleInput);
    await user.type(titleInput, 'Updated title');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/professor/assignments/${detail.id}`),
    );
    // The due date was not moved, so it is omitted from the patch.
    expect(patchBody).toEqual({
      courseId: IDS.cs301,
      title: 'Updated title',
      description: detail.description,
      onedriveLink: detail.onedriveLink,
      submissionType: 'group',
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Assignment updated.');
  });

  it('leaves course and submission type editable when there are no acknowledgements', async () => {
    const detail = professorAssignmentDetail({
      hasAcknowledgements: false,
      totalAcknowledgementCount: 0,
      submissionType: 'individual',
      byGroup: [],
    });
    useCourses();
    server.use(
      http.get(api(`/assignments/${detail.id}`), () => HttpResponse.json({ assignment: detail })),
    );
    renderApp(`/professor/assignments/${detail.id}/edit`, { token: 'token' });

    expect(await screen.findByLabelText('Course')).toBeEnabled();
    expect(screen.getByRole('radio', { name: /^Individual/ })).toBeEnabled();
    expect(screen.getByRole('radio', { name: /^Group/ })).toBeEnabled();
  });

  it('confirms before discarding unsaved edits when leaving the form', async () => {
    const detail = professorAssignmentDetail();
    useCourses();
    server.use(
      http.get(api(`/assignments/${detail.id}`), () => HttpResponse.json({ assignment: detail })),
      http.get(api('/assignments'), () => HttpResponse.json({ assignments: professorAssignments })),
    );
    const user = userEvent.setup();
    const { router } = renderApp(`/professor/assignments/${detail.id}/edit`, {
      token: 'token',
    });

    await user.type(await screen.findByLabelText('Title'), ' changed');
    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Assignments' }));

    let dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Discard unsaved changes?' }),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe(`/professor/assignments/${detail.id}/edit`);

    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Assignments' }));
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Discard changes' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/professor/assignments'));
  });

  it('shows a friendly panel when the assignment to edit no longer exists', async () => {
    useCourses();
    server.use(
      http.get(api(`/assignments/${IDS.assignmentClosed}`), () =>
        errorResponse(404, 'ASSIGNMENT_NOT_FOUND', 'This assignment is not available.'),
      ),
    );
    renderApp(`/professor/assignments/${IDS.assignmentClosed}/edit`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: 'This assignment is no longer available.' }),
    ).toBeInTheDocument();
  });
});
