import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { adminAssignmentDetail, adminUser, api, IDS, meHandler } from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';

function handlers() {
  server.use(
    meHandler(adminUser),
    http.get(api(`/assignments/${IDS.assignmentOverdue}`), () =>
      HttpResponse.json({ assignment: adminAssignmentDetail() }),
    ),
    http.get(api('/assignments'), () => HttpResponse.json({ assignments: [] })),
  );
}

describe('Admin assignment detail', () => {
  it('shows group progress and no-eligible state without a misleading percentage (P14)', async () => {
    handlers();
    renderApp(`/admin/assignments/${IDS.assignmentOverdue}`, { token: 'token' });
    const tab = await screen.findByRole('tab', { name: 'By group' });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText('Atlas')).toBeVisible();
    expect(within(panel).getByText('In progress')).toBeVisible();
    expect(within(panel).getAllByText('No eligible members')).toHaveLength(2);
    expect(screen.getByRole('alert')).toHaveTextContent("2 students haven't confirmed");
  });

  it('U14 syncs tabs to the URL and filters students locally', async () => {
    handlers();
    const user = userEvent.setup();
    const { router } = renderApp(`/admin/assignments/${IDS.assignmentOverdue}`, { token: 'token' });
    await user.click(await screen.findByRole('tab', { name: 'By student' }));
    expect(router.state.location.search).toBe('?view=students');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Bhavna Rao');
    await user.type(screen.getByLabelText('Filter students'), 'zzzz');
    expect(screen.getByText('No students match this filter.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Clear filter' }));
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Bhavna Rao');
  });

  it('P11 states the confirmation count before deleting and navigates back', async () => {
    handlers();
    let deletes = 0;
    server.use(
      http.delete(api(`/assignments/${IDS.assignmentOverdue}`), () => {
        deletes += 1;
        return HttpResponse.json({
          deletedAssignmentId: IDS.assignmentOverdue,
          deletedConfirmationCount: 1,
        });
      }),
    );
    const user = userEvent.setup();
    const { router } = renderApp(`/admin/assignments/${IDS.assignmentOverdue}`, { token: 'token' });
    await user.click(await screen.findByRole('button', { name: 'Delete assignment' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('1 recorded confirmation');
    expect(dialog).toHaveTextContent("This can't be undone.");
    await user.click(within(dialog).getByRole('button', { name: 'Delete assignment' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/assignments'));
    expect(deletes).toBe(1);
  });
});
