import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  adminAssignmentDetail,
  adminGroup,
  adminUser,
  api,
  IDS,
  meHandler,
} from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';
import { toDatetimeLocalValue } from '../../lib/format';

function handlers() {
  server.use(
    meHandler(adminUser),
    http.get(api('/admin/groups'), () => HttpResponse.json({ groups: [adminGroup()] })),
    http.get(api(`/assignments/${IDS.assignmentOverdue}`), () =>
      HttpResponse.json({ assignment: adminAssignmentDetail() }),
    ),
    http.get(api('/assignments'), () => HttpResponse.json({ assignments: [] })),
  );
}

async function fillForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Title'), 'Index analysis report');
  await user.type(screen.getByLabelText('Description'), 'Explain the query plan.');
  await user.type(screen.getByLabelText('OneDrive link'), 'https://1drv.ms/example');
  const input = screen.getByLabelText('Due date and time');
  // datetime-local is best filled through a native input event.
  const { fireEvent } = await import('@testing-library/react');
  fireEvent.change(input, { target: { value: '2099-12-22T22:00' } });
}

describe('Assignment form', () => {
  it('loads the new form without requesting an empty assignment ID', async () => {
    handlers();
    renderApp('/admin/assignments/new', { token: 'token' });
    expect(await screen.findByLabelText('Title')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Create assignment' })).toBeEnabled();
  });

  it('validates required fields without sending a request (P1, P3, P13)', async () => {
    handlers();
    const user = userEvent.setup();
    renderApp('/admin/assignments/new', { token: 'token' });
    await user.click(await screen.findByRole('button', { name: 'Create assignment' }));
    expect(await screen.findByText('Use 3 to 120 characters for the title.')).toBeVisible();
    expect(screen.getByLabelText('Description')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Due date and time')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('OneDrive link')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Check these fields before saving.');
  });

  it('requires a selected group for specific targeting (P4)', async () => {
    handlers();
    const user = userEvent.setup();
    renderApp('/admin/assignments/new', { token: 'token' });
    await fillForm(user);
    await user.click(screen.getByRole('radio', { name: /Specific groups/ }));
    await user.click(screen.getByRole('button', { name: 'Create assignment' }));
    expect(await screen.findByText('Choose at least one group.')).toBeVisible();
    expect(screen.getByRole('checkbox', { name: /Atlas/ })).toHaveAttribute('aria-invalid', 'true');
  });

  it('creates an assignment with an ISO timestamp and selected group', async () => {
    handlers();
    let sent: unknown;
    server.use(
      http.post(api('/assignments'), async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ assignment: adminAssignmentDetail() }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    const { router } = renderApp('/admin/assignments/new', { token: 'token' });
    await fillForm(user);
    await user.click(screen.getByRole('radio', { name: /Specific groups/ }));
    await user.click(screen.getByRole('checkbox', { name: /Atlas/ }));
    await user.click(screen.getByRole('button', { name: 'Create assignment' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/admin/assignments/${IDS.assignmentOverdue}`),
    );
    expect(sent).toMatchObject({
      title: 'Index analysis report',
      description: 'Explain the query plan.',
      dueDate: new Date('2099-12-22T22:00').toISOString(),
      target: { type: 'groups', groupIds: [IDS.atlas] },
    });
  });

  it('locks confirmed groups and lets a closed assignment be edited without changing its due date (P6, P8)', async () => {
    handlers();
    let sent: unknown;
    server.use(
      http.patch(api(`/assignments/${IDS.assignmentOverdue}`), async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ assignment: adminAssignmentDetail() });
      }),
    );
    const user = userEvent.setup();
    const { router } = renderApp(`/admin/assignments/${IDS.assignmentOverdue}/edit`, {
      token: 'token',
    });
    expect(await screen.findByLabelText('Title')).toHaveValue('Normalisation worksheet');
    expect(screen.getByRole('checkbox', { name: /Atlas/ })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: /Atlas/ })).toBeChecked();
    expect(screen.getByLabelText('Due date and time')).toHaveValue(
      toDatetimeLocalValue('2026-12-20T16:30:00.000Z'),
    );
    await user.type(screen.getByLabelText('Description'), ' Add an index.');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/admin/assignments/${IDS.assignmentOverdue}`),
    );
    expect(sent).not.toHaveProperty('dueDate');
    expect(sent).toHaveProperty(
      'description',
      'Normalise the schema up to third normal form and upload the PDF. Add an index.',
    );
  });

  it('U12 asks before discarding edits and can keep editing', async () => {
    handlers();
    const user = userEvent.setup();
    const { router } = renderApp('/admin/assignments/new', { token: 'token' });
    await user.type(await screen.findByLabelText('Title'), 'Draft title');
    await user.click(screen.getByRole('link', { name: 'Cancel' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Discard unsaved changes?');
    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByLabelText('Title')).toHaveValue('Draft title');
    await user.click(screen.getByRole('link', { name: 'Cancel' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Discard changes' }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/assignments'));
  });
});
