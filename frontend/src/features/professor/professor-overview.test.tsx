import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  api,
  errorResponse,
  IDS,
  meHandler,
  professorAssignments,
  professorCourses,
  professorOverview,
  professorUser,
} from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';
import type { ProfessorOverview as Overview } from '../../lib/types';

function useOverview(
  overview: Overview = professorOverview,
  courses = professorCourses,
  assignments = professorAssignments,
) {
  server.use(
    meHandler(professorUser),
    http.get(api('/professor/overview'), () => HttpResponse.json(overview)),
    http.get(api('/courses'), () => HttpResponse.json({ courses })),
    http.get(api('/assignments'), () => HttpResponse.json({ assignments })),
  );
}

describe('Professor overview', () => {
  it('shows register counts, courses taught and per-course progress', async () => {
    useOverview();
    renderApp('/professor', { token: 'token' });

    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
    const courseHeading = await screen.findByRole('heading', { name: 'Database Systems' });
    expect(screen.getByRole('link', { name: 'New assignment' })).toHaveAttribute(
      'href',
      '/professor/assignments/new',
    );

    const summary = screen.getByRole('region', { name: 'Course register summary' });
    expect(within(summary).getByText('Courses').parentElement).toHaveTextContent('2');
    expect(within(summary).getByText('Students').parentElement).toHaveTextContent('6');
    expect(within(summary).getByText('Groups').parentElement).toHaveTextContent('4');
    expect(within(summary).getByText('Active work').parentElement).toHaveTextContent('3');
    expect(within(summary).getByText('Completion').parentElement).toHaveTextContent('59%');
    expect(within(summary).getByText(/19 of 32 acknowledgements/)).toBeInTheDocument();

    const card = courseHeading.closest('a') as HTMLElement;
    expect(card).toHaveAttribute('href', `/professor/courses/${IDS.cs301}`);
    expect(within(card).getByText('6 students')).toBeInTheDocument();
    expect(within(card).getByText('2 groups')).toBeInTheDocument();
    expect(within(card).getByText('4 assignments')).toBeInTheDocument();
    expect(within(card).getByText('10 of 18 acknowledged')).toBeInTheDocument();
    expect(within(card).getByText('56%')).toBeInTheDocument();
    expect(within(card).getByText('3 overdue')).toBeInTheDocument();

    const webHeading = screen.getByRole('heading', { name: 'Web Engineering' });
    const webCard = webHeading.closest('a') as HTMLElement;
    expect(webCard).toHaveAttribute('href', `/professor/courses/${IDS.cs302}`);
    expect(within(webCard).getByText('5 students')).toBeInTheDocument();
    expect(within(webCard).getByText('64%')).toBeInTheDocument();
  });

  it('shows completion by assignment, due soon, groups needing attention and recent acknowledgements', async () => {
    useOverview();
    renderApp('/professor', { token: 'token' });

    const completion = await screen.findByRole('region', {
      name: 'Completion by assignment',
    });
    const memo = within(completion).getByRole('link', { name: 'Query performance memo' });
    expect(memo).toHaveAttribute('href', `/professor/assignments/${IDS.assignmentDue}`);
    expect(within(completion).getAllByText('2 of 6').length).toBeGreaterThan(0);
    expect(within(completion).getAllByText('33%').length).toBeGreaterThan(0);

    const dueSoon = screen.getByRole('region', { name: 'Due in the next 48 hours' });
    expect(within(dueSoon).getByRole('link', { name: 'Query performance memo' })).toHaveAttribute(
      'href',
      `/professor/assignments/${IDS.assignmentDue}`,
    );
    expect(within(dueSoon).getByText(/4 students pending of 6/)).toBeInTheDocument();

    const attention = screen.getByRole('region', { name: 'Groups needing attention' });
    expect(within(attention).getByRole('link', { name: 'Atlas' })).toHaveAttribute(
      'href',
      '/professor/groups',
    );
    expect(within(attention).getByText('CS301')).toBeInTheDocument();
    expect(within(attention).getByText('5 pending')).toBeInTheDocument();
    expect(within(attention).getByText(/2 overdue/)).toBeInTheDocument();

    const recent = screen.getByRole('region', { name: 'Recent acknowledgements' });
    expect(within(recent).getByText('Lavanya Reddy')).toBeInTheDocument();
    expect(within(recent).getByText(/for Atlas/)).toBeInTheDocument();
    expect(within(recent).getByText('Late')).toBeInTheDocument();
    expect(within(recent).getByRole('link', { name: 'Normalisation worksheet' })).toHaveAttribute(
      'href',
      `/professor/assignments/${IDS.assignmentOverdue}`,
    );
  });

  it('shows empty guidance when there are no courses or assignments yet', async () => {
    useOverview(
      {
        ...professorOverview,
        counts: { courses: 0, students: 0, groups: 0, assignments: 0, activeAssignments: 0 },
        completion: { confirmed: 0, expected: 0, pct: 0 },
        dueSoon: [],
        attentionGroups: [],
        recentConfirmations: [],
      },
      [],
      [],
    );
    renderApp('/professor', { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: 'No courses assigned yet.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'No assignments yet.' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'New assignment' }).length).toBeGreaterThanOrEqual(
      1,
    );
  });

  it('U3 shows a retryable error when the overview fails to load', async () => {
    let reads = 0;
    server.use(
      meHandler(professorUser),
      http.get(api('/professor/overview'), () => {
        reads += 1;
        if (reads === 1) return HttpResponse.error();
        return HttpResponse.json(professorOverview);
      }),
      http.get(api('/courses'), () => HttpResponse.json({ courses: professorCourses })),
      http.get(api('/assignments'), () => HttpResponse.json({ assignments: professorAssignments })),
    );
    const user = userEvent.setup();
    renderApp('/professor', { token: 'token' });

    expect(await screen.findByText("Couldn't load the overview.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Database Systems' })).toBeInTheDocument();
  });

  it('shows a 404 session error when the overview request is forbidden', async () => {
    server.use(
      meHandler(professorUser),
      http.get(api('/professor/overview'), () =>
        errorResponse(403, 'FORBIDDEN', 'This area is for professor accounts.'),
      ),
    );
    renderApp('/professor', { token: 'token' });
    await waitFor(() =>
      expect(screen.getByText("Couldn't load the overview.")).toBeInTheDocument(),
    );
  });
});
