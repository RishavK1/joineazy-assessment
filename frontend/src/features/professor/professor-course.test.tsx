import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  api,
  errorResponse,
  IDS,
  meHandler,
  professorAssignments,
  professorCourses,
  professorGroupsResponse,
  professorUser,
} from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';

function useCoursePage() {
  server.use(
    meHandler(professorUser),
    http.get(api(`/courses/${IDS.cs301}`), () =>
      HttpResponse.json({ course: professorCourses[0] }),
    ),
    http.get(api('/assignments'), ({ request }) => {
      const courseId = new URL(request.url).searchParams.get('courseId');
      const assignments = courseId
        ? professorAssignments.filter((item) => item.course.id === courseId)
        : professorAssignments;
      return HttpResponse.json({ assignments });
    }),
    http.get(api('/professor/groups'), ({ request }) => {
      const courseId = new URL(request.url).searchParams.get('courseId');
      const groups = courseId
        ? professorGroupsResponse.groups.filter((group) => group.course.id === courseId)
        : professorGroupsResponse.groups;
      return HttpResponse.json({ groups });
    }),
  );
}

describe('Professor course page', () => {
  it('shows course summary counts, assignments and groups for the course', async () => {
    useCoursePage();
    renderApp(`/professor/courses/${IDS.cs301}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Database Systems' }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'Overview' }),
    ).toHaveAttribute('href', '/professor');
    expect(screen.getByRole('link', { name: 'New assignment' })).toHaveAttribute(
      'href',
      `/professor/assignments/new?courseId=${IDS.cs301}`,
    );

    const summary = screen.getByRole('region', { name: 'Course summary' });
    expect(within(summary).getByText('Students').parentElement).toHaveTextContent('6');
    expect(within(summary).getByText('Groups').parentElement).toHaveTextContent('2');
    expect(within(summary).getByText('Assignments').parentElement).toHaveTextContent('4');
    expect(within(summary).getByText('2 active')).toBeInTheDocument();
    expect(within(summary).getByText('Completion').parentElement).toHaveTextContent('56%');
    expect(within(summary).getByText('10 of 18')).toBeInTheDocument();
    expect(within(summary).getByText('Pending').parentElement).toHaveTextContent('8');
    expect(within(summary).getByText('3 overdue')).toBeInTheDocument();

    const assignmentsSection = screen.getByRole('region', { name: 'Assignments' });
    expect(
      within(assignmentsSection).getByRole('link', { name: 'Query performance memo' }),
    ).toHaveAttribute('href', `/professor/assignments/${IDS.assignmentDue}`);
    expect(
      within(assignmentsSection).getByRole('link', { name: 'Normalisation worksheet' }),
    ).toBeInTheDocument();
    expect(
      within(assignmentsSection).queryByRole('link', { name: 'Group project proposal' }),
    ).not.toBeInTheDocument();
    expect(within(assignmentsSection).getByText('Individual')).toBeInTheDocument();
    expect(within(assignmentsSection).getByText('Group')).toBeInTheDocument();

    const groupsSection = screen.getByRole('region', { name: 'Groups in this course' });
    expect(within(groupsSection).getByText('Atlas')).toBeInTheDocument();
    expect(within(groupsSection).getByText(/Leader: Aarav Nair/)).toBeInTheDocument();
    expect(within(groupsSection).getByText('3 of 4 confirmed')).toBeInTheDocument();
    expect(within(groupsSection).queryByText('Atlas Web')).not.toBeInTheDocument();
  });

  it('shows an unavailable panel for a course the professor does not teach', async () => {
    server.use(
      meHandler(professorUser),
      http.get(api(`/courses/${IDS.cs303}`), () =>
        errorResponse(404, 'COURSE_NOT_FOUND', 'This course is not available.'),
      ),
      http.get(api('/assignments'), () => HttpResponse.json({ assignments: [] })),
      http.get(api('/professor/groups'), () => HttpResponse.json({ groups: [] })),
    );
    renderApp(`/professor/courses/${IDS.cs303}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: "This course isn't available to you." }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to overview' })).toHaveAttribute(
      'href',
      '/professor',
    );
  });

  it('shows empty course sections with a create link', async () => {
    server.use(
      meHandler(professorUser),
      http.get(api(`/courses/${IDS.cs301}`), () =>
        HttpResponse.json({
          course: {
            ...professorCourses[0],
            assignmentCount: 0,
            activeAssignmentCount: 0,
            groupCount: 0,
            acknowledgedCount: 0,
            expectedCount: 0,
            pendingCount: 0,
            overduePendingCount: 0,
            completionPct: 0,
          },
        }),
      ),
      http.get(api('/assignments'), () => HttpResponse.json({ assignments: [] })),
      http.get(api('/professor/groups'), () => HttpResponse.json({ groups: [] })),
    );
    renderApp(`/professor/courses/${IDS.cs301}`, { token: 'token' });

    expect(await screen.findByRole('link', { name: 'Create the first one' })).toHaveAttribute(
      'href',
      `/professor/assignments/new?courseId=${IDS.cs301}`,
    );
    expect(screen.getByText('No groups have been formed for this course yet.')).toBeInTheDocument();
  });
});
