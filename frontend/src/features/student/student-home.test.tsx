import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  api,
  atlasGroup,
  makeAssignments,
  meHandler,
  studentAssignments,
  studentUser,
} from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';
import type { Group, StudentAssignmentsResponse } from '../../lib/types';

function useHome(
  assignments: StudentAssignmentsResponse = studentAssignments,
  group: Group | null = atlasGroup,
) {
  server.use(
    meHandler(studentUser),
    http.get(api('/assignments'), () => HttpResponse.json(assignments)),
    http.get(api('/groups/me'), () => HttpResponse.json({ group })),
  );
}

async function allAssignmentsRegion(): Promise<HTMLElement> {
  return screen.findByRole('region', { name: 'All assignments' });
}

describe('Student overview', () => {
  it('shows the term summary and all assignments with their status badges', async () => {
    useHome();
    renderApp('/app', { token: 'token' });

    const summary = await screen.findByRole('img', {
      name: 'This term: 1 submitted, 0 submitted late, 1 pending, 1 overdue, out of 3 assignments.',
    });
    expect(summary).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Your assignments' })).toBeInTheDocument();
    expect(screen.getAllByText('1 of 3 submitted').length).toBeGreaterThan(0);

    const region = await allAssignmentsRegion();
    const rows = within(region)
      .getAllByRole('listitem')
      .filter((item) => item.querySelector('a[title]'));
    expect(rows).toHaveLength(3);
    expect(
      within(rows[0]!).getByRole('link', { name: 'ER diagram and schema report' }),
    ).toHaveAttribute('href', '/app/assignments/99999999-9999-4999-8999-999999999999');
    expect(within(rows[0]!).getByText('Submitted')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Overdue')).toBeInTheDocument();
    expect(within(rows[1]!).getByText(/^Overdue by /)).toBeInTheDocument();
    expect(within(rows[2]!).getByText('Pending')).toBeInTheDocument();
  });

  it('focuses the first active pending assignment as next due', async () => {
    useHome();
    renderApp('/app', { token: 'token' });

    const nextHeading = await screen.findByRole('heading', {
      level: 2,
      name: 'Query performance memo',
    });
    expect(nextHeading.closest('section')).toHaveAttribute('aria-labelledby', 'next-due-title');
    const nextSection = nextHeading.closest('section') as HTMLElement;
    expect(within(nextSection).getByRole('link', { name: 'Open assignment' })).toHaveAttribute(
      'href',
      '/app/assignments/77777777-7777-4777-8777-777777777777',
    );
    expect(within(nextSection).getByText('For all students')).toBeInTheDocument();
    expect(within(nextSection).getByText(/2 of 4 in your group confirmed/)).toBeInTheDocument();
  });

  it('names the group on a targeted next-due assignment', async () => {
    const targeted = makeAssignments({
      assignments: [
        {
          ...studentAssignments.assignments[2]!,
          targetType: 'groups',
        },
        ...studentAssignments.assignments.slice(0, 2),
      ],
    });
    useHome(targeted, atlasGroup);
    renderApp('/app', { token: 'token' });

    const nextHeading = await screen.findByRole('heading', {
      level: 2,
      name: 'Query performance memo',
    });
    const nextSection = nextHeading.closest('section') as HTMLElement;
    expect(within(nextSection).getByText('For group Atlas')).toBeInTheDocument();
  });

  it('does not pick an overdue assignment as next due', async () => {
    const overdueOnly = makeAssignments({
      assignments: studentAssignments.assignments.filter((item) => item.isOverdue),
      summary: { total: 1, submitted: 0, submittedLate: 0, pending: 0, overdue: 1 },
    });
    useHome(overdueOnly);
    renderApp('/app', { token: 'token' });

    expect(
      await screen.findByRole('link', { name: 'Normalisation worksheet' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open assignment' })).not.toBeInTheDocument();
  });

  it('reads the status filter from the URL and marks the active filter', async () => {
    useHome();
    renderApp('/app?status=submitted', { token: 'token' });

    const region = await allAssignmentsRegion();
    expect(
      within(region).getByRole('link', { name: 'ER diagram and schema report' }),
    ).toBeInTheDocument();
    expect(
      within(region).queryByRole('link', { name: 'Query performance memo' }),
    ).not.toBeInTheDocument();
    expect(
      within(region).queryByRole('link', { name: 'Normalisation worksheet' }),
    ).not.toBeInTheDocument();
    expect(within(region).getByRole('link', { name: /^Submitted\s*1$/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(region).getByRole('link', { name: /^All\s*3$/ })).toHaveAttribute('href', '/app');
  });

  it('shows late submissions under the Submitted filter', async () => {
    const late = makeAssignments({
      assignments: [
        {
          ...studentAssignments.assignments[2]!,
          myStatus: 'submitted_late',
          confirmedAt: '2026-12-21T08:00:00.000Z',
        },
        ...studentAssignments.assignments.slice(0, 2),
      ],
      summary: { total: 3, submitted: 1, submittedLate: 1, pending: 0, overdue: 1 },
    });
    useHome(late);
    renderApp('/app?status=submitted', { token: 'token' });

    const region = await allAssignmentsRegion();
    expect(
      within(region).getByRole('link', { name: 'Query performance memo' }),
    ).toBeInTheDocument();
    expect(within(region).getByText('Submitted late')).toBeInTheDocument();
    expect(within(region).getByRole('link', { name: /^Submitted\s*2$/ })).toBeInTheDocument();
  });

  it('filters to pending and overdue assignments', async () => {
    useHome();
    const first = renderApp('/app?status=overdue', { token: 'token' });
    const overdueRegion = await allAssignmentsRegion();
    expect(
      within(overdueRegion).getByRole('link', { name: 'Normalisation worksheet' }),
    ).toBeInTheDocument();
    expect(
      within(overdueRegion).queryByRole('link', { name: 'Query performance memo' }),
    ).not.toBeInTheDocument();
    first.unmount();

    renderApp('/app?status=pending', { token: 'token' });
    const pendingRegion = await allAssignmentsRegion();
    expect(
      within(pendingRegion).getByRole('link', { name: 'Query performance memo' }),
    ).toBeInTheDocument();
    expect(
      within(pendingRegion).queryByRole('link', { name: 'Normalisation worksheet' }),
    ).not.toBeInTheDocument();
  });

  it('changes the filter in the URL when a filter link is clicked', async () => {
    useHome();
    const user = userEvent.setup();
    const { router } = renderApp('/app', { token: 'token' });

    const region = await allAssignmentsRegion();
    expect(
      within(region).getByRole('link', { name: 'Query performance memo' }),
    ).toBeInTheDocument();
    await user.click(within(region).getByRole('link', { name: /^Overdue\s*1$/ }));

    await waitFor(() => expect(router.state.location.search).toBe('?status=overdue'));
    const updated = await allAssignmentsRegion();
    expect(
      within(updated).getByRole('link', { name: 'Normalisation worksheet' }),
    ).toBeInTheDocument();
    expect(
      within(updated).queryByRole('link', { name: 'Query performance memo' }),
    ).not.toBeInTheDocument();
  });

  it('shows an empty-filter state with a link back to all assignments', async () => {
    const nonePending = makeAssignments({
      assignments: studentAssignments.assignments.filter((item) => item.myStatus !== 'pending'),
      summary: { total: 2, submitted: 1, submittedLate: 0, pending: 0, overdue: 1 },
    });
    useHome(nonePending);
    renderApp('/app?status=pending', { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: 'No pending assignments.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Show all' })).toHaveAttribute('href', '/app');
  });

  it('tells an ungrouped student when group assignments are hidden', async () => {
    useHome(studentAssignments, null);
    renderApp('/app', { token: 'token' });

    const notice = await screen.findByText(/Some assignments are for specific groups\./);
    expect(notice.closest('p')).toHaveTextContent(
      'Some assignments are for specific groups. Join or create a group to see those. Go to My group.',
    );
    expect(screen.getByRole('link', { name: 'Go to My group' })).toHaveAttribute(
      'href',
      '/app/group',
    );
    expect(screen.queryByText('For group Atlas')).not.toBeInTheDocument();
  });

  it('hides the group notice for a student who already has a group', async () => {
    useHome(studentAssignments, atlasGroup);
    renderApp('/app', { token: 'token' });

    await screen.findByRole('link', { name: 'ER diagram and schema report' });
    expect(
      screen.queryByText(/Some assignments are for specific groups\./),
    ).not.toBeInTheDocument();
  });

  it('shows the empty state when no assignments are posted at all', async () => {
    const empty = makeAssignments({
      assignments: [],
      hiddenCount: 0,
      summary: { total: 0, submitted: 0, submittedLate: 0, pending: 0, overdue: 0 },
    });
    useHome(empty, null);
    renderApp('/app', { token: 'token' });

    expect(await screen.findByRole('heading', { name: 'No assignments yet.' })).toBeInTheDocument();
    expect(
      screen.getByText("Your professor hasn't posted anything for you or your group."),
    ).toBeInTheDocument();
    expect(screen.queryByText('This term')).not.toBeInTheDocument();
  });

  it('explains group assignments in the empty state when some are hidden', async () => {
    const hiddenOnly = makeAssignments({
      assignments: [],
      hiddenCount: 3,
      summary: { total: 0, submitted: 0, submittedLate: 0, pending: 0, overdue: 0 },
    });
    useHome(hiddenOnly, null);
    renderApp('/app', { token: 'token' });

    expect(
      await screen.findByText(/Group assignments will appear here once you are in a group\./),
    ).toBeInTheDocument();
  });

  it('U3 shows a retryable error when assignments fail to load', async () => {
    let reads = 0;
    server.use(
      meHandler(studentUser),
      http.get(api('/assignments'), () => {
        reads += 1;
        if (reads === 1) return HttpResponse.error();
        return HttpResponse.json(studentAssignments);
      }),
      http.get(api('/groups/me'), () => HttpResponse.json({ group: atlasGroup })),
    );
    const user = userEvent.setup();
    renderApp('/app', { token: 'token' });

    expect(await screen.findByText("Couldn't load your assignments.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('link', { name: 'ER diagram and schema report' }),
    ).toBeInTheDocument();
  });
});
