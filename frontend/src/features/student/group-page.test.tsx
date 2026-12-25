import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  api,
  atlasGroup,
  atlasWebGroup,
  bhavnaUser,
  errorResponse,
  IDS,
  meHandler,
  studentCourses,
  studentUser,
} from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';
import type { Group, StudentCourse, User } from '../../lib/types';

function useGroups(
  groups: Group[],
  user: User = studentUser,
  courses: StudentCourse[] = studentCourses,
) {
  let reads = 0;
  server.use(
    meHandler(user),
    http.get(api('/courses'), () => HttpResponse.json({ courses })),
    http.get(api('/groups/me'), () => {
      reads += 1;
      return HttpResponse.json({ groups });
    }),
  );
  return { reads: () => reads };
}

const soleLeaderGroup: Group = {
  ...atlasGroup,
  members: [atlasGroup.members[0]!],
};

describe('Create a group', () => {
  it('explains the per-course rules and validates the name before sending', async () => {
    const groups = useGroups([]);
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    expect(
      await screen.findByText(
        "You're not in a group yet. Create one for a course, then add your teammates by email or student ID. You can be in one group per course.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('2 to 60 characters. Names are visible to your professor.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Course')).toHaveValue(IDS.cs301);
    expect(
      within(screen.getByLabelText('Course')).getByRole('option', {
        name: 'CS301 · Database Systems',
      }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Group name'), '   A   ');
    await user.click(screen.getByRole('button', { name: 'Create group' }));

    expect(
      await screen.findByText('Use 2 to 60 characters for the group name.'),
    ).toBeInTheDocument();
    expect(groups.reads()).toBeGreaterThanOrEqual(1);
  });

  it('sends the selected course and maps a taken group name onto the field (G3)', async () => {
    useGroups([]);
    let sent: unknown;
    server.use(
      http.post(api('/groups'), async ({ request }) => {
        sent = await request.json();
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

    await user.selectOptions(await screen.findByLabelText('Course'), IDS.cs302);
    await user.type(screen.getByLabelText('Group name'), 'meridian');
    await user.click(screen.getByRole('button', { name: 'Create group' }));

    expect(
      await screen.findByText('A group with this name already exists. Try another name.'),
    ).toBeInTheDocument();
    expect(sent).toEqual({ courseId: IDS.cs302, name: 'meridian' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('collapses whitespace, creates the group for the course and shows a toast', async () => {
    let created = false;
    let sent: unknown;
    const createdGroup: Group = { ...atlasGroup, name: 'Atlas team' };
    server.use(
      meHandler(studentUser),
      http.get(api('/courses'), () => HttpResponse.json({ courses: studentCourses })),
      http.get(api('/groups/me'), () =>
        HttpResponse.json({ groups: created ? [createdGroup] : [] }),
      ),
      http.post(api('/groups'), async ({ request }) => {
        sent = await request.json();
        created = true;
        return HttpResponse.json({ group: createdGroup }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.type(await screen.findByLabelText('Group name'), '  Atlas   team ');
    await user.click(screen.getByRole('button', { name: 'Create group' }));

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Atlas team' }),
    ).toBeInTheDocument();
    expect(sent).toEqual({ courseId: IDS.cs301, name: 'Atlas team' });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Group Atlas team created for CS301.',
    );
  });

  it('lets a student create a second group for a course that has none yet', async () => {
    useGroups([atlasGroup]);
    renderApp('/app/group', { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: 'Create a group for another course' }),
    ).toBeInTheDocument();
    const select = screen.getByLabelText('Course');
    expect(within(select).queryByRole('option', { name: /CS301/ })).not.toBeInTheDocument();
    expect(
      within(select).getByRole('option', { name: 'CS302 · Web Engineering' }),
    ).toBeInTheDocument();
    expect(select).toHaveValue(IDS.cs302);
  });

  it('preselects the course from the ?course= query when that course has no group', async () => {
    useGroups([atlasGroup]);
    renderApp(`/app/group?course=${IDS.cs302}`, { token: 'token' });

    const select = await screen.findByLabelText('Course');
    expect(select).toHaveValue(IDS.cs302);
  });

  it('shows a form-level alert for an unexpected server failure', async () => {
    useGroups([]);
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

  it('shows that every course already has a group instead of a create form', async () => {
    useGroups([atlasGroup, atlasWebGroup]);
    renderApp('/app/group', { token: 'token' });

    expect(
      await screen.findByText("You already have a group in every course you're enrolled in."),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create group' })).not.toBeInTheDocument();
  });
});

describe('Manage a group as its leader', () => {
  it('shows both course-scoped groups, leader controls and member details', async () => {
    useGroups([atlasGroup, atlasWebGroup]);
    renderApp('/app/group', { token: 'token' });

    expect(await screen.findByRole('heading', { level: 2, name: 'Atlas' })).toBeInTheDocument();
    expect(screen.getByText('CS301 · Database Systems')).toBeInTheDocument();
    expect(screen.getByText('CS302 · Web Engineering')).toBeInTheDocument();
    expect(screen.getByText(/3 members\. Leader:/)).toHaveTextContent('Leader: Aarav Nair (you).');
    expect(screen.getAllByText('You are the group leader').length).toBeGreaterThan(0);
    expect(
      screen.getByText(
        'You can acknowledge group assignments for CS301 on behalf of everyone in Atlas.',
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByLabelText('Add a member')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Rename' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Delete group' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Leave group' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Remove Aarav Nair' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Bhavna Rao' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Chirag Patel' })).toBeInTheDocument();
    expect(screen.getAllByText('2023UCS1001').length).toBeGreaterThan(0);
  });

  it('renames the group inline and maps a taken name error', async () => {
    useGroups([atlasGroup]);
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
    const renameForm = screen
      .getByRole('heading', { name: 'Rename group' })
      .closest('form') as HTMLElement;
    const input = within(renameForm).getByLabelText('Group name');
    expect(input).toHaveValue('Atlas');
    await user.clear(input);
    await user.type(input, 'Meridian');
    await user.click(within(renameForm).getByRole('button', { name: 'Save name' }));

    expect(
      await screen.findByText('A group with this name already exists. Try another name.'),
    ).toBeInTheDocument();
    expect(patchBody).toEqual({ name: 'Meridian' });
  });

  it('saves a rename and closes the inline form', async () => {
    useGroups([atlasGroup]);
    const renamedGroup: Group = { ...atlasGroup, name: 'Meridian' };
    server.use(
      http.patch(api(`/groups/${IDS.atlas}`), () => HttpResponse.json({ group: renamedGroup })),
      http.get(api('/groups/me'), () => HttpResponse.json({ groups: [renamedGroup] })),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.click(await screen.findByRole('button', { name: 'Rename' }));
    const renameForm = screen
      .getByRole('heading', { name: 'Rename group' })
      .closest('form') as HTMLElement;
    const input = within(renameForm).getByLabelText('Group name');
    await user.clear(input);
    await user.type(input, 'Meridian');
    await user.click(within(renameForm).getByRole('button', { name: 'Save name' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Group renamed.');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Save name' })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Meridian' })).toBeInTheDocument();
  });

  it('G6 maps an add-member conflict onto the input and keeps the typed value', async () => {
    useGroups([atlasGroup]);
    let posted: unknown;
    server.use(
      http.post(api(`/groups/${IDS.atlas}/members`), async ({ request }) => {
        posted = await request.json();
        return errorResponse(
          409,
          'STUDENT_IN_ANOTHER_GROUP',
          'This student is already in another group for this course.',
        );
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    const input = await screen.findByLabelText('Add a member');
    await user.type(input, '  divya@college.test  ');
    await user.click(screen.getByRole('button', { name: 'Add member' }));

    expect(
      await screen.findByText('This student is already in another group for this course.'),
    ).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveValue('  divya@college.test  ');
    expect(posted).toEqual({ identifier: 'divya@college.test' });
  });

  it('G5 shows the self-add message on the input', async () => {
    useGroups([atlasGroup]);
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

  it('adds a member, clears the input and announces the name', async () => {
    useGroups([atlasGroup]);
    server.use(
      http.post(api(`/groups/${IDS.atlas}/members`), () =>
        HttpResponse.json(
          {
            member: {
              id: 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',
              fullName: 'Divya Menon',
              email: 'divya.menon@college.test',
              studentCode: '2023UCS1010',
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
    useGroups([atlasGroup]);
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
        'They will leave Atlas for CS301. Group acknowledgements already recorded stay on record.',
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

  it('G12 deletes a group with others and states the real consequences first', async () => {
    useGroups([atlasGroup]);
    let deletes = 0;
    server.use(
      http.delete(api(`/groups/${IDS.atlas}`), () => {
        deletes += 1;
        return HttpResponse.json({ deletedGroupId: IDS.atlas });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.click(await screen.findByRole('button', { name: 'Delete group' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Delete Atlas?' })).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "This removes Atlas for CS301 and its 3 members. Group acknowledgements recorded for Atlas will also be removed. This can't be undone.",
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
    expect(await screen.findByRole('status')).toHaveTextContent('Group Atlas deleted.');
  });

  it('G11 lets a sole leader leave, which deletes the group, with copy that says so', async () => {
    useGroups([soleLeaderGroup]);
    let leaves = 0;
    server.use(
      http.post(api(`/groups/${IDS.atlas}/leave`), () => {
        leaves += 1;
        return HttpResponse.json({ left: true, groupDeleted: true, newLeaderId: null });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    expect(screen.queryByRole('button', { name: 'Delete group' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Leave and delete group' }));

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Leave and delete Atlas?' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "You are the only member, so leaving deletes Atlas for CS301. Group acknowledgements recorded for it will also be removed. This can't be undone.",
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Leave and delete group' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(leaves).toBe(1);
    expect(await screen.findByRole('status')).toHaveTextContent('You left and Atlas was deleted.');
  });

  it('passes leadership to the longest-standing member when a leader leaves', async () => {
    useGroups([atlasGroup]);
    server.use(
      http.post(api(`/groups/${IDS.atlas}/leave`), () =>
        HttpResponse.json({ left: true, groupDeleted: false, newLeaderId: IDS.bhavna }),
      ),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    await user.click(await screen.findByRole('button', { name: 'Leave group' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(
        'Leadership of Atlas passes to Bhavna Rao. You will no longer be in this group for CS301. Group acknowledgements already recorded stay on record.',
      ),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Leave group' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByRole('status')).toHaveTextContent(
      'You left Atlas. Leadership passed to Bhavna Rao.',
    );
  });
});

describe('A regular member', () => {
  it('G8 sees leader-only controls hidden and only sees groups where they are a member', async () => {
    useGroups([atlasGroup], bhavnaUser);
    server.use(
      http.post(api(`/groups/${IDS.atlas}/leave`), () =>
        HttpResponse.json({ left: true, groupDeleted: false, newLeaderId: IDS.aarav }),
      ),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    expect(await screen.findByRole('heading', { level: 2, name: 'Atlas' })).toBeInTheDocument();
    expect(screen.getByText(/3 members\. Leader:/)).toHaveTextContent('Leader: Aarav Nair.');
    expect(screen.getByText('Group leader only')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Aarav Nair is the leader of Atlas. Only the group leader can acknowledge group assignments for this course.',
      ),
    ).toBeInTheDocument();
    // Bhavna is a member of Atlas, not its leader; she leads Atlas Web instead.
    expect(screen.queryByRole('button', { name: 'Rename' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete group' })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: /^Remove / })).toHaveLength(0);
    expect(screen.queryByLabelText('Add a member')).not.toBeInTheDocument();

    const members = screen.getByRole('heading', { name: 'Members' }).closest('div')!
      .parentElement as HTMLElement;
    const bhavnaRow = within(members).getByText('Bhavna Rao').closest('li') as HTMLElement;
    expect(within(bhavnaRow).getByText('You')).toBeInTheDocument();
    const leaderRow = within(members).getByText('Aarav Nair').closest('li') as HTMLElement;
    expect(within(leaderRow).queryByText('You')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Leave group' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Leave Atlas?' })).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'You will leave Atlas for CS301. Group acknowledgements already recorded stay on record.',
      ),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Leave group' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByRole('status')).toHaveTextContent('You left Atlas.');
  });

  it('keeps the leave dialog open with an alert when the request fails', async () => {
    useGroups([atlasGroup], bhavnaUser);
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
  it('U3 shows a retryable error when groups cannot be loaded', async () => {
    let reads = 0;
    server.use(
      meHandler(studentUser),
      http.get(api('/courses'), () => HttpResponse.json({ courses: studentCourses })),
      http.get(api('/groups/me'), () => {
        reads += 1;
        if (reads === 1) return HttpResponse.error();
        return HttpResponse.json({ groups: [atlasGroup] });
      }),
    );
    const user = userEvent.setup();
    renderApp('/app/group', { token: 'token' });

    expect(await screen.findByText("Couldn't load your groups.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Atlas' })).toBeInTheDocument();
  });
});
