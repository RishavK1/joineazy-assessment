import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  api,
  IDS,
  meHandler,
  professorAssignments,
  professorCourses,
  professorUser,
} from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';
import type { ProfessorAssignmentListItem } from '../../lib/types';

function useAssignments(assignments: ProfessorAssignmentListItem[] = professorAssignments) {
  server.use(
    meHandler(professorUser),
    http.get(api('/assignments'), () => HttpResponse.json({ assignments })),
    http.get(api('/courses'), () => HttpResponse.json({ courses: professorCourses })),
  );
}

describe('Professor assignments list', () => {
  it('lists every assignment with its course, type, due date, progress and actions', async () => {
    useAssignments();
    renderApp('/professor/assignments', { token: 'token' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Assignments' }),
    ).toBeInTheDocument();
    const memoRow = (await screen.findByRole('link', { name: 'Query performance memo' })).closest(
      'li',
    ) as HTMLElement;
    expect(screen.getByRole('link', { name: 'New assignment' })).toHaveAttribute(
      'href',
      '/professor/assignments/new',
    );
    expect(within(memoRow).getByText('CS301 · Database Systems')).toBeInTheDocument();
    expect(within(memoRow).getByText('Individual')).toBeInTheDocument();
    expect(within(memoRow).getByText('Active')).toBeInTheDocument();
    expect(within(memoRow).getByText('2 of 6')).toBeInTheDocument();
    expect(within(memoRow).getByText('33%')).toBeInTheDocument();
    expect(
      within(memoRow).getByRole('link', { name: 'View Query performance memo' }),
    ).toHaveAttribute('href', `/professor/assignments/${IDS.assignmentDue}`);
    expect(
      within(memoRow).getByRole('link', { name: 'Edit Query performance memo' }),
    ).toHaveAttribute('href', `/professor/assignments/${IDS.assignmentDue}/edit`);

    const groupRow = screen
      .getByRole('link', { name: 'Group project proposal' })
      .closest('li') as HTMLElement;
    expect(within(groupRow).getByText('CS302 · Web Engineering')).toBeInTheDocument();
    expect(within(groupRow).getByText('Group')).toBeInTheDocument();
  });

  it('filters by search text through the URL', async () => {
    useAssignments();
    const user = userEvent.setup();
    const { router } = renderApp('/professor/assignments', { token: 'token' });

    await user.type(await screen.findByLabelText('Search assignments'), 'proposal');

    await waitFor(() => expect(router.state.location.search).toBe('?q=proposal'));
    expect(screen.getByRole('link', { name: 'Group project proposal' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Query performance memo' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(screen.getByRole('link', { name: 'Query performance memo' })).toBeInTheDocument();
  });

  it('matches a course code in the search box', async () => {
    useAssignments();
    renderApp('/professor/assignments?q=cs302', { token: 'token' });

    expect(await screen.findByRole('link', { name: 'Group project proposal' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Query performance memo' })).not.toBeInTheDocument();
  });

  it('filters by course and state and clears all filters', async () => {
    useAssignments();
    const user = userEvent.setup();
    const { router } = renderApp('/professor/assignments', { token: 'token' });

    await user.selectOptions(await screen.findByLabelText('Course'), IDS.cs301);
    await waitFor(() => expect(router.state.location.search).toBe(`?courseId=${IDS.cs301}`));
    expect(screen.getByRole('link', { name: 'Query performance memo' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Group project proposal' })).not.toBeInTheDocument();

    const stateNav = screen.getByRole('navigation', { name: 'Filter assignments by state' });
    const closed = within(stateNav).getByRole('button', { name: /^Closed/ });
    expect(closed).toHaveAccessibleName('Closed 1');
    await user.click(closed);

    await waitFor(() =>
      expect(router.state.location.search).toBe(`?courseId=${IDS.cs301}&state=closed`),
    );
    expect(screen.getByRole('link', { name: 'Normalisation worksheet' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Query performance memo' })).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation', { name: 'Filter assignments by state' })).getByRole(
        'button',
        { name: /^Closed/ },
      ),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows a no-match state with a working clear filters action', async () => {
    useAssignments();
    const user = userEvent.setup();
    const { router } = renderApp('/professor/assignments?q=nothing-matches', { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: 'No assignments match these filters.' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(screen.getByRole('link', { name: 'Query performance memo' })).toBeInTheDocument();
  });

  it('shows an empty state when no assignments have been posted', async () => {
    useAssignments([]);
    renderApp('/professor/assignments', { token: 'token' });

    expect(await screen.findByRole('heading', { name: 'No assignments yet.' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'New assignment' }).length).toBeGreaterThanOrEqual(
      1,
    );
  });
});
