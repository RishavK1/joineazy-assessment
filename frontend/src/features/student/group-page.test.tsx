import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { api, atlasGroup, errorResponse, IDS, meHandler, studentUser } from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';
import type { Group, User } from '../../lib/types';

function useGroup(group: Group | null, user: User = studentUser) {
  let reads = 0;
  server.use(
    meHandler(user),
    http.get(api('/groups/me'), () => {
      reads += 1;
      return HttpResponse.json({ group });
    }),
  );
  return { reads: () => reads };
}

const bhavnaUser: User = {
  ...studentUser,
  id: IDS.bhavna,
  fullName: 'Bhavna Rao',
  email: 'bhavna.rao@college.test',
  studentCode: '2023UCS1002',
};

const soleOwnerGroup: Group = {
  ...atlasGroup,
  targetedAssignmentCount: 0,
  confirmedOnTargetedCount: 0,
  members: [atlasGroup.members[0]!],
};

describe('Create a group', () => {
  it('explains the group rules and validates the name before sending', async () => {
    const group = useGroup(null);
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    expect(
      await screen.findByText(
        "You're not in a group yet. Create one, then add your teammates by email or student ID. You can be in one group at a time.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('2 to 60 characters. Names are visible to your professor.'),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Group name'), '   A   ');
    await user.click(screen.getByRole('button', { name: 'Create group' }));

    expect(
      await screen.findByText('Use 2 to 60 characters for the group name.'),
    ).toBeInTheDocument();
    expect(group.reads()).toBe(1);
  });

  it('maps a taken group name onto the field (G3)', async () => {
    useGroup(null);
    server.use(
      http.post(api('/groups'), () =>
        errorResponse(
          409,
          'GROUP_NAME_TAKEN',
          'A group with this name already exists. Try another name.',
          {
            fields: { name: 'A group with this name already exists. Try another name.' },
          },
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.type(await screen.findByLabelText('Group name'), 'meridian');
    await user.click(screen.getByRole('button', { name: 'Create group' }));

    expect(
      await screen.findByText('A group with this name already exists. Try another name.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('collapses whitespace, creates the group and shows the group view with a toast', async () => {
    let created = false;
    let sentName: unknown;
    const createdGroup: Group = { ...atlasGroup, name: 'Atlas team' };
    server.use(
      meHandler(studentUser),
      http.get(api('/groups/me'), () =>
        HttpResponse.json({ group: created ? createdGroup : null }),
      ),
      http.post(api('/groups'), async ({ request }) => {
        sentName = ((await request.json()) as { name: string }).name;
        created = true;
        return HttpResponse.json({ group: createdGroup }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.type(await screen.findByLabelText('Group name'), '  Atlas   team ');
    await user.click(screen.getByRole('button', { name: 'Create group' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Atlas team' }),
    ).toBeInTheDocument();
    expect(sentName).toBe('Atlas team');
    expect(await screen.findByRole('status')).toHaveTextContent('Group Atlas team created.');
  });

  it('shows a form-level alert for an unexpected server failure', async () => {
    useGroup(null);
    server.use(
      http.post(api('/groups'), () =>
        errorResponse(500, 'INTERNAL', 'Something went wrong on our side. Try again in a moment.'),
      ),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.type(await screen.findByLabelText('Group name'), 'Atlas');
    await user.click(screen.getByRole('button', { name: 'Create group' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong on our side. Try again in a moment.',
    );
  });
});

describe('Manage a group as its owner', () => {
  it('shows the owner view with member details, facts and management controls', async () => {
    useGroup(atlasGroup);
    renderApp('/app/group', { token: 'token' });

    expect(await screen.findByRole('heading', { level: 1, name: 'Atlas' })).toBeInTheDocument();
    expect(screen.getByText('3 members. You own this group.')).toBeInTheDocument();
    expect(
      screen.getByText(
        '2 assignments target this group. 1 confirmation recorded across those assignments.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Add a member')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rename' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete group' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leave group' })).not.toBeInTheDocument();

    // The owner cannot remove themselves; the row tags are shown.
    expect(screen.queryByRole('button', { name: 'Remove Aarav Nair' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Bhavna Rao' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Chirag Patel' })).toBeInTheDocument();
    expect(screen.getByText('Owner')).toBeInTheDocument();
    expect(screen.getByText('You')).toBeInTheDocument();
    expect(screen.getAllByText('2023UCS1001').length).toBeGreaterThan(0);
  });

  it('renames the group inline and maps a taken name error', async () => {
    useGroup(atlasGroup);
    let patchBody: unknown;
    server.use(
      http.patch(api(`/groups/${IDS.atlas}`), async ({ request }) => {
        patchBody = await request.json();
        return errorResponse(
          409,
          'GROUP_NAME_TAKEN',
          'A group with this name already exists. Try another name.',
          {
            fields: { name: 'A group with this name already exists. Try another name.' },
          },
        );
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.click(await screen.findByRole('button', { name: 'Rename' }));
    const input = screen.getByLabelText('Group name');
    expect(input).toHaveValue('Atlas');
    await user.clear(input);
    await user.type(input, 'Meridian');
    await user.click(screen.getByRole('button', { name: 'Save name' }));

    expect(
      await screen.findByText('A group with this name already exists. Try another name.'),
    ).toBeInTheDocument();
    expect(patchBody).toEqual({ name: 'Meridian' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('saves a rename and closes the inline form', async () => {
    useGroup(atlasGroup);
    const renamedGroup: Group = { ...atlasGroup, name: 'Meridian' };
    server.use(
      http.patch(api(`/groups/${IDS.atlas}`), () => HttpResponse.json({ group: renamedGroup })),
      http.get(api('/groups/me'), () => HttpResponse.json({ group: renamedGroup })),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.click(await screen.findByRole('button', { name: 'Rename' }));
    const input = screen.getByLabelText('Group name');
    await user.clear(input);
    await user.type(input, 'Meridian');
    await user.click(screen.getByRole('button', { name: 'Save name' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Group renamed.');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Save name' })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Meridian' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rename' })).toBeInTheDocument();
  });

  it('G6 maps an add-member conflict onto the input and keeps the typed value', async () => {
    useGroup(atlasGroup);
    let posted: unknown;
    server.use(
      http.post(api(`/groups/${IDS.atlas}/members`), async ({ request }) => {
        posted = await request.json();
        return errorResponse(
          409,
          'STUDENT_IN_ANOTHER_GROUP',
          'This student is already in another group.',
        );
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    const input = await screen.findByLabelText('Add a member');
    await user.type(input, '  divya@college.test  ');
    await user.click(screen.getByRole('button', { name: 'Add member' }));

    expect(
      await screen.findByText('This student is already in another group.'),
    ).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveValue('  divya@college.test  ');
    expect(posted).toEqual({ identifier: 'divya@college.test' });
  });

  it('G5 shows the self-add message on the input', async () => {
    useGroup(atlasGroup);
    server.use(
      http.post(api(`/groups/${IDS.atlas}/members`), () =>
        errorResponse(
          409,
          'SELF_ADD',
          'You are already in this group, so you cannot add yourself.',
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.type(await screen.findByLabelText('Add a member'), '2023UCS1001');
    await user.click(screen.getByRole('button', { name: 'Add member' }));

    expect(
      await screen.findByText('You are already in this group, so you cannot add yourself.'),
    ).toBeInTheDocument();
  });

  it('G4 shows the not-found message for an identifier with no student account', async () => {
    useGroup(atlasGroup);
    server.use(
      http.post(api(`/groups/${IDS.atlas}/members`), () =>
        errorResponse(
          404,
          'STUDENT_NOT_FOUND',
          'No student matches that email address or student ID.',
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.type(await screen.findByLabelText('Add a member'), 'nobody@college.test');
    await user.click(screen.getByRole('button', { name: 'Add member' }));

    expect(
      await screen.findByText('No student matches that email address or student ID.'),
    ).toBeInTheDocument();
  });

  it('validates the identifier before sending', async () => {
    useGroup(atlasGroup);
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.type(await screen.findByLabelText('Add a member'), 'ab');
    await user.click(screen.getByRole('button', { name: 'Add member' }));

    expect(await screen.findByText('Enter an email address or student ID.')).toBeInTheDocument();
  });

  it('adds a member, clears the input and announces the name', async () => {
    useGroup(atlasGroup);
    server.use(
      http.post(api(`/groups/${IDS.atlas}/members`), () =>
        HttpResponse.json(
          {
            member: {
              id: 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',
              fullName: 'Divya Menon',
              email: 'divya.menon@college.test',
              studentCode: '2023UCS1010',
              isOwner: false,
              joinedAt: '2026-12-21T09:00:00.000Z',
            },
          },
          { status: 201 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    const input = await screen.findByLabelText('Add a member');
    await user.type(input, 'divya.menon@college.test');
    await user.click(screen.getByRole('button', { name: 'Add member' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Added Divya Menon.');
    expect(input).toHaveValue('');
  });

  it('removes a member after confirmation and keeps the dialog on failure', async () => {
    useGroup(atlasGroup);
    let deletes = 0;
    let fail = true;
    server.use(
      http.delete(api(`/groups/${IDS.atlas}/members/${IDS.chirag}`), () => {
        deletes += 1;
        if (fail) {
          fail = false;
          return errorResponse(
            500,
            'INTERNAL',
            'Something went wrong on our side. Try again in a moment.',
          );
        }
        return HttpResponse.json({ removedStudentId: IDS.chirag });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.click(await screen.findByRole('button', { name: 'Remove Chirag Patel' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Remove Chirag Patel?' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'They will stop seeing assignments that target this group. Confirmations they already recorded stay on their record.',
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Remove member' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Something went wrong on our side. Try again in a moment.',
    );
    expect(deletes).toBe(1);

    await user.click(within(dialog).getByRole('button', { name: 'Remove member' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(deletes).toBe(2);
    expect(await screen.findByRole('status')).toHaveTextContent('Removed Chirag Patel.');
  });

  it('cancelling the remove dialog keeps the member (G13 copy)', async () => {
    useGroup(atlasGroup);
    let deletes = 0;
    server.use(
      http.delete(api(`/groups/${IDS.atlas}/members/${IDS.chirag}`), () => {
        deletes += 1;
        return HttpResponse.json({ removedStudentId: IDS.chirag });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.click(await screen.findByRole('button', { name: 'Remove Chirag Patel' }));
    const dialog = await screen.findByRole('dialog');
    const keep = within(dialog).getByRole('button', { name: 'Keep member' });
    await waitFor(() => expect(keep).toHaveFocus());
    await user.click(keep);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(deletes).toBe(0);
    expect(screen.getByRole('button', { name: 'Remove Chirag Patel' })).toBeInTheDocument();
  });

  it('G12 deletes a group with others and states the real consequences first', async () => {
    useGroup(atlasGroup);
    let deletes = 0;
    server.use(
      http.delete(api(`/groups/${IDS.atlas}`), () => {
        deletes += 1;
        return HttpResponse.json({
          deletedGroupId: IDS.atlas,
          releasedAssignmentCount: 2,
          releasedConfirmationCount: 1,
        });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.click(await screen.findByRole('button', { name: 'Delete group' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Delete Atlas?' })).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Ownership would otherwise pass to Bhavna Rao\./),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        /Assignments that target Atlas \(2\) will no longer include its members\. Confirmations already recorded stay on each student's record\./,
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Keep group' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(deletes).toBe(0);

    await user.click(screen.getByRole('button', { name: 'Delete group' }));
    const again = await screen.findByRole('dialog');
    await user.click(within(again).getByRole('button', { name: 'Delete group' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(deletes).toBe(1);
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Group deleted. 2 assignments no longer target it.',
    );
  });

  it('G11 lets a sole owner leave, which deletes the group, with copy that says so', async () => {
    useGroup(soleOwnerGroup);
    let leaves = 0;
    server.use(
      http.post(api(`/groups/${IDS.atlas}/leave`), () => {
        leaves += 1;
        return HttpResponse.json({
          groupDeleted: true,
          groupId: IDS.atlas,
          newOwnerId: null,
          releasedAssignmentCount: 0,
        });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    expect(
      await screen.findByText(
        'No assignments target this group yet. No confirmations have been recorded for them yet.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete group' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Leave and delete group' }));

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Leave and delete Atlas?' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/You are the only member, so leaving deletes the group\./),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Leave and delete group' }),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/Ownership would otherwise pass/)).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Leave and delete group' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(leaves).toBe(1);
    expect(await screen.findByRole('status')).toHaveTextContent('You left and Atlas was deleted.');
  });
});

describe('A regular member', () => {
  it('G8 sees no owner controls and can leave the group', async () => {
    useGroup(atlasGroup, bhavnaUser);
    let leaves = 0;
    server.use(
      http.post(api(`/groups/${IDS.atlas}/leave`), () => {
        leaves += 1;
        return HttpResponse.json({
          groupDeleted: false,
          groupId: IDS.atlas,
          newOwnerId: IDS.aarav,
          releasedAssignmentCount: 0,
        });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    expect(await screen.findByRole('heading', { level: 1, name: 'Atlas' })).toBeInTheDocument();
    expect(screen.getByText('3 members. Aarav Nair owns this group.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Add a member')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rename' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete group' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument();
    // The "You" tag sits on Bhavna's row, not on the owner's row.
    const members = screen.getByRole('region', { name: 'Members' });
    const bhavnaRow = within(members).getByText('Bhavna Rao').closest('li') as HTMLElement;
    expect(within(bhavnaRow).getByText('You')).toBeInTheDocument();
    const ownerRow = within(members).getByText('Aarav Nair').closest('li') as HTMLElement;
    expect(within(ownerRow).queryByText('You')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Leave group' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Leave Atlas?' })).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'You will stop seeing assignments that target Atlas. Your past confirmations stay on your record.',
      ),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Leave group' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(leaves).toBe(1);
    expect(await screen.findByRole('status')).toHaveTextContent('You left Atlas.');
  });

  it('keeps the leave dialog open with an alert when the request fails', async () => {
    useGroup(atlasGroup, bhavnaUser);
    server.use(
      http.post(api(`/groups/${IDS.atlas}/leave`), () =>
        errorResponse(500, 'INTERNAL', 'Something went wrong on our side. Try again in a moment.'),
      ),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.click(await screen.findByRole('button', { name: 'Leave group' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Leave group' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Something went wrong on our side. Try again in a moment.',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('Loading and errors', () => {
  it('U3 shows a retryable error when the group cannot be loaded', async () => {
    let reads = 0;
    server.use(
      meHandler(studentUser),
      http.get(api('/groups/me'), () => {
        reads += 1;
        if (reads === 1) return HttpResponse.error();
        return HttpResponse.json({ group: atlasGroup });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    expect(await screen.findByText("Couldn't load your group.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Atlas' })).toBeInTheDocument();
  });
});
