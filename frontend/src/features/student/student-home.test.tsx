import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  api,
  errorResponse,
  IDS,
  makeAssignments,
  meHandler,
  studentAssignments,
  studentAssignmentsForCourse,
  studentCourses,
  studentUser,
} from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';
import type { StudentAssignmentsResponse, StudentCourse } from '../../lib/types';

function useHome(
  courses: StudentCourse[] = studentCourses,
  assignments: StudentAssignmentsResponse = studentAssignments,
) {
  server.use(
    meHandler(studentUser),
    http.get(api('/courses'), () => HttpResponse.json({ courses })),
    http.get(api('/assignments'), () => HttpResponse.json(assignments)),
  );
}

describe('Student home: course cards', () => {
  it('shows enrolled courses as clickable cards with progress and group badges', async () => {
    useHome();
    renderApp('/app', { token: 'token' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Your courses' }),
    ).toBeInTheDocument();
    const courseHeading = await screen.findByRole('heading', { name: 'Database Systems' });
    const card = courseHeading.closest('a') as HTMLElement;
    expect(card).toHaveAttribute('href', `/app/courses/${IDS.cs301}`);
    expect(within(card).getByText('CS301')).toBeInTheDocument();
    expect(within(card).getByText('Dr. Meera Krishnan')).toBeInTheDocument();
    expect(within(card).getByText('1 of 3 acknowledged')).toBeInTheDocument();
    expect(within(card).getByText('33%')).toBeInTheDocument();
    expect(within(card).getByText('1 assignment pending')).toBeInTheDocument();
    expect(within(card).getByText('1 overdue')).toBeInTheDocument();
    expect(within(card).getByText('Atlas · You lead')).toBeInTheDocument();

    const webHeading = screen.getByRole('heading', { name: 'Web Engineering' });
    const webCard = webHeading.closest('a') as HTMLElement;
    expect(webCard).toHaveAttribute('href', `/app/courses/${IDS.cs302}`);
    expect(within(webCard).getByText('Atlas Web')).toBeInTheDocument();
    expect(within(webCard).getByText('0 of 1 acknowledged')).toBeInTheDocument();
  });

  it('navigates to the course page when a course card is clicked', async () => {
    useHome();
    server.use(
      http.get(api(`/courses/${IDS.cs301}`), () =>
        HttpResponse.json({ course: studentCourses[0] }),
      ),
      http.get(api('/assignments'), ({ request }) => {
        const courseId = new URL(request.url).searchParams.get('courseId') ?? '';
        return HttpResponse.json(studentAssignmentsForCourse(courseId));
      }),
    );
    const user = userEvent.setup();
    const { router } = renderApp('/app', { token: 'token' });

    await user.click(
      (await screen.findByRole('heading', { name: 'Database Systems' })).closest(
        'a',
      ) as HTMLElement,
    );

    await waitFor(() => expect(router.state.location.pathname).toBe(`/app/courses/${IDS.cs301}`));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Database Systems' }),
    ).toBeInTheDocument();
  });

  it('shows the next due assignment with group roll and the overdue notice', async () => {
    useHome();
    renderApp('/app', { token: 'token' });

    const nextHeading = await screen.findByRole('heading', {
      level: 2,
      name: 'Group project proposal',
    });
    const nextSection = nextHeading.closest('section') as HTMLElement;
    expect(within(nextSection).getByText('CS302 · Web Engineering')).toBeInTheDocument();
    expect(within(nextSection).getByText('Group')).toBeInTheDocument();
    expect(within(nextSection).getByText('Atlas Web: 0 of 2 confirmed')).toBeInTheDocument();
    expect(within(nextSection).getByRole('link', { name: 'Open assignment' })).toHaveAttribute(
      'href',
      `/app/assignments/${IDS.assignmentGroup}`,
    );

    const overdueHeading = screen.getByRole('heading', { name: '1 assignment is overdue' });
    const overdueSection = overdueHeading.closest('section') as HTMLElement;
    expect(
      within(overdueSection).getByRole('link', { name: 'Normalisation worksheet' }),
    ).toHaveAttribute('href', `/app/assignments/${IDS.assignmentOverdue}`);
  });

  it('shows the term summary across all courses', async () => {
    useHome();
    renderApp('/app', { token: 'token' });

    const term = await screen.findByRole('region', { name: 'This term' });
    expect(within(term).getByText('1 of 4 acknowledged')).toBeInTheDocument();
  });

  it('shows an empty state when the student is not enrolled in any course', async () => {
    useHome(
      [],
      makeAssignments({
        assignments: [],
        summary: { total: 0, submitted: 0, submittedLate: 0, pending: 0, overdue: 0 },
      }),
    );
    renderApp('/app', { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: "You aren't enrolled in any courses yet." }),
    ).toBeInTheDocument();
  });

  it('U3 shows a retryable error when courses fail to load', async () => {
    let reads = 0;
    server.use(
      meHandler(studentUser),
      http.get(api('/courses'), () => {
        reads += 1;
        if (reads === 1) return HttpResponse.error();
        return HttpResponse.json({ courses: studentCourses });
      }),
      http.get(api('/assignments'), () => HttpResponse.json(studentAssignments)),
    );
    const user = userEvent.setup();
    renderApp('/app', { token: 'token' });

    expect(await screen.findByText("Couldn't load your courses.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Database Systems' })).toBeInTheDocument();
  });
});

function useCoursePage(course: StudentCourse = studentCourses[0]!) {
  server.use(
    meHandler(studentUser),
    http.get(api(`/courses/${course.id}`), () => HttpResponse.json({ course })),
    http.get(api('/assignments'), ({ request }) => {
      const courseId = new URL(request.url).searchParams.get('courseId') ?? course.id;
      return HttpResponse.json(studentAssignmentsForCourse(courseId));
    }),
  );
}

describe('Student course page', () => {
  it('shows the course header, progress, group context and assignment rows', async () => {
    useCoursePage();
    renderApp(`/app/courses/${IDS.cs301}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Database Systems' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Your courses' })).toHaveAttribute('href', '/app');
    expect(screen.getByText(/Dr\. Meera Krishnan/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Course progress' })).toHaveTextContent(
      '1 of 3 acknowledged',
    );
    expect(screen.getByRole('heading', { name: 'Group: Atlas' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'You are the group leader, so you can acknowledge group assignments for everyone.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage group' })).toHaveAttribute(
      'href',
      `/app/group?course=${IDS.cs301}`,
    );

    // Only CS301 assignments appear, with their type and status.
    expect(screen.getByRole('link', { name: 'ER diagram and schema report' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Normalisation worksheet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Query performance memo' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Group project proposal' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Group').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Individual').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Submitted').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Overdue').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Pending').length).toBeGreaterThan(0);
  });

  it('filters assignments by status using the URL and updates the active filter', async () => {
    useCoursePage();
    const user = userEvent.setup();
    const { router } = renderApp(`/app/courses/${IDS.cs301}`, { token: 'token' });

    const nav = await screen.findByRole('navigation', { name: 'Filter assignments by status' });
    await user.click(within(nav).getByRole('link', { name: /^Overdue\s*1$/ }));

    await waitFor(() => expect(router.state.location.search).toBe('?status=overdue'));
    expect(
      await screen.findByRole('link', { name: 'Normalisation worksheet' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Query performance memo' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'ER diagram and schema report' }),
    ).not.toBeInTheDocument();
    const updated = screen.getByRole('navigation', { name: 'Filter assignments by status' });
    expect(within(updated).getByRole('link', { name: /^Overdue\s*1$/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('shows submitted late work under the Submitted filter', async () => {
    useCoursePage();
    const late = studentAssignmentsForCourse(IDS.cs301);
    late.assignments = late.assignments.map((item) =>
      item.id === IDS.assignmentDue
        ? {
            ...item,
            myStatus: 'submitted_late',
            confirmedAt: '2026-12-24T09:00:00.000Z',
            isOverdue: false,
          }
        : item,
    );
    server.use(http.get(api('/assignments'), () => HttpResponse.json(late)));
    renderApp(`/app/courses/${IDS.cs301}?status=submitted`, { token: 'token' });

    expect(await screen.findByRole('link', { name: 'Query performance memo' })).toBeInTheDocument();
    expect(screen.getByText('Submitted late')).toBeInTheDocument();
  });

  it('shows an empty-filter state with a link back to all assignments', async () => {
    useCoursePage();
    server.use(
      http.get(api('/assignments'), () =>
        HttpResponse.json({
          assignments: [],
          summary: { total: 1, submitted: 0, submittedLate: 0, pending: 0, overdue: 1 },
        }),
      ),
    );
    renderApp(`/app/courses/${IDS.cs301}?status=pending`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: 'No pending assignments.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Show all' })).toHaveAttribute(
      'href',
      `/app/courses/${IDS.cs301}`,
    );
  });

  it('prompts an ungrouped student to join a group for the course', async () => {
    useCoursePage({ ...studentCourses[0]!, group: null });
    renderApp(`/app/courses/${IDS.cs301}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: 'No group for this course' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Join or create a group' })).toHaveAttribute(
      'href',
      `/app/group?course=${IDS.cs301}`,
    );
  });

  it('tells a group member that only the leader can acknowledge', async () => {
    useCoursePage({
      ...studentCourses[1]!,
      group: { id: IDS.atlasWeb, name: 'Atlas Web', isLeader: false },
    });
    renderApp(`/app/courses/${IDS.cs302}`, { token: 'token' });

    expect(
      await screen.findByText(
        'Only your group leader can acknowledge group assignments for this course.',
      ),
    ).toBeInTheDocument();
  });

  it('shows a friendly unavailable panel for a course the student cannot open', async () => {
    server.use(
      meHandler(studentUser),
      http.get(api(`/courses/${IDS.cs303}`), () =>
        errorResponse(404, 'COURSE_NOT_FOUND', 'This course is not available.'),
      ),
      http.get(api('/assignments'), () =>
        HttpResponse.json({
          assignments: [],
          summary: { total: 0, submitted: 0, submittedLate: 0, pending: 0, overdue: 0 },
        }),
      ),
    );
    renderApp(`/app/courses/${IDS.cs303}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: "This course isn't available to you." }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to your courses' })).toHaveAttribute(
      'href',
      '/app',
    );
  });

  it('U3 shows a retryable error when the course request fails', async () => {
    let reads = 0;
    server.use(
      meHandler(studentUser),
      http.get(api(`/courses/${IDS.cs301}`), () => {
        reads += 1;
        if (reads === 1) return HttpResponse.error();
        return HttpResponse.json({ course: studentCourses[0] });
      }),
      http.get(api('/assignments'), () =>
        HttpResponse.json(studentAssignmentsForCourse(IDS.cs301)),
      ),
    );
    const user = userEvent.setup();
    renderApp(`/app/courses/${IDS.cs301}`, { token: 'token' });

    expect(await screen.findByText("Couldn't load this course.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Database Systems' }),
    ).toBeInTheDocument();
  });
});
