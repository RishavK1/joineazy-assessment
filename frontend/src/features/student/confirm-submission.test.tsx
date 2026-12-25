import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { queryKeys } from '../../hooks/queries';
import {
  api,
  errorResponse,
  groupAcknowledgedDetail,
  groupLeaderDetail,
  groupMemberDetail,
  groupUngroupedDetail,
  IDS,
  meHandler,
  overdueAssignmentDetail,
  pendingAssignmentDetail,
  studentUser,
} from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';
import type { ConfirmSubmissionResponse, StudentAssignmentDetail } from '../../lib/types';

function useDetail(detail: StudentAssignmentDetail) {
  let confirmCalls = 0;
  server.use(
    meHandler(studentUser),
    http.get(api(`/assignments/${detail.id}`), () => HttpResponse.json({ assignment: detail })),
  );
  return {
    calls: () => confirmCalls,
    countCall: () => {
      confirmCalls += 1;
    },
  };
}

function submissionResponse(
  assignmentId: string,
  overrides: Partial<ConfirmSubmissionResponse['submission']> = {},
): ConfirmSubmissionResponse {
  return {
    submission: {
      assignmentId,
      confirmedAt: '2026-12-21T09:15:00.000Z',
      timeliness: 'on_time',
      submissionType: 'individual',
      groupId: null,
      affectedStudentIds: [IDS.aarav],
      ...overrides,
    },
  };
}

async function openConfirmation(
  user: ReturnType<typeof userEvent.setup>,
  name = 'Yes, I have submitted',
) {
  await user.click(await screen.findByRole('button', { name }));
  return screen.findByRole('dialog');
}

describe('Individual assignment acknowledgement', () => {
  it('shows the assignment detail with course context, link and confirm action', async () => {
    useDetail(pendingAssignmentDetail);
    renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Query performance memo' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'CS301' })).toHaveAttribute(
      'href',
      `/app/courses/${IDS.cs301}`,
    );
    expect(screen.getByRole('link', { name: 'Back to CS301' })).toHaveAttribute(
      'href',
      `/app/courses/${IDS.cs301}`,
    );
    expect(screen.getByText('Individual')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Submission link' })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Open OneDrive folder/ });
    expect(link).toHaveAttribute('href', 'https://1drv.ms/f/s!demo-link');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('button', { name: 'Yes, I have submitted' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Your group/ })).not.toBeInTheDocument();
    expect(window.localStorage.getItem('jass.token')).toBe('token');
  });

  it('U11 opens the dialog with focus on the safe action and cancel sends nothing', async () => {
    const detail = useDetail(pendingAssignmentDetail);
    server.use(
      http.post(api(`/assignments/${IDS.assignmentDue}/confirm`), () => {
        detail.countCall();
        return HttpResponse.json({});
      }),
    );
    const user = userEvent.setup();
    renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    const dialog = await openConfirmation(user);
    const cancel = within(dialog).getByRole('button', { name: 'Not yet' });
    await waitFor(() => expect(cancel).toHaveFocus());

    await user.click(cancel);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(detail.calls()).toBe(0);
    expect(screen.getByRole('button', { name: 'Yes, I have submitted' })).toBeInTheDocument();
  });

  it('U11 closes on Escape and returns focus to the trigger', async () => {
    useDetail(pendingAssignmentDetail);
    const user = userEvent.setup();
    renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    await openConfirmation(user);
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Yes, I have submitted' })).toHaveFocus(),
    );
  });

  it('U11, C1 sends one request even when confirm is pressed twice, then shows the stamp and toast', async () => {
    const detail = useDetail(pendingAssignmentDetail);
    let release: () => void = () => {};
    server.use(
      http.post(api(`/assignments/${IDS.assignmentDue}/confirm`), async () => {
        detail.countCall();
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return HttpResponse.json(submissionResponse(IDS.assignmentDue), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    const dialog = await openConfirmation(user);
    const confirm = within(dialog).getByRole('button', { name: 'Confirm submission' });
    await user.click(confirm);

    const busy = await within(dialog).findByRole('button', { name: 'Confirming...' });
    expect(busy).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Not yet' })).toBeDisabled();
    await user.click(busy);
    expect(detail.calls()).toBe(1);

    // Escape is ignored while the request is in flight.
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    release();

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(detail.calls()).toBe(1);
    expect(await screen.findByRole('status')).toHaveTextContent('Submission confirmed');
    expect(screen.getByRole('img', { name: /^Submitted on / })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yes, I have submitted' })).not.toBeInTheDocument();
    expect(screen.getByText(/You confirmed on/)).toBeInTheDocument();
  });

  it('refreshes group and course caches after a confirmation', async () => {
    const detail = useDetail(pendingAssignmentDetail);
    server.use(
      http.post(api(`/assignments/${IDS.assignmentDue}/confirm`), () => {
        detail.countCall();
        return HttpResponse.json(submissionResponse(IDS.assignmentDue), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    const { queryClient } = renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    await screen.findByRole('button', { name: 'Yes, I have submitted' });
    queryClient.setQueryData(queryKeys.courses, []);
    queryClient.setQueryData(queryKeys.groupMe(IDS.cs302), []);
    const dialog = await openConfirmation(user);
    await user.click(within(dialog).getByRole('button', { name: 'Confirm submission' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(queryClient.getQueryState(queryKeys.courses)?.isInvalidated).toBe(true),
    );
    await waitFor(() =>
      expect(queryClient.getQueryState(queryKeys.groupMe(IDS.cs302))?.isInvalidated).toBe(true),
    );
  });

  it('C4 records a late acknowledgement and shows the late stamp', async () => {
    const detail = useDetail(overdueAssignmentDetail);
    server.use(
      http.post(api(`/assignments/${IDS.assignmentOverdue}/confirm`), () => {
        detail.countCall();
        return HttpResponse.json(
          submissionResponse(IDS.assignmentOverdue, {
            confirmedAt: '2026-12-21T09:30:00.000Z',
            timeliness: 'late',
          }),
          { status: 201 },
        );
      }),
    );
    const user = userEvent.setup();
    renderApp(`/app/assignments/${IDS.assignmentOverdue}`, { token: 'token' });

    expect(
      await screen.findByText(
        'The due date has passed. You can still acknowledge, and it will be recorded as late.',
      ),
    ).toBeInTheDocument();
    const dialog = await openConfirmation(user, 'Acknowledge for the group');
    await user.click(within(dialog).getByRole('button', { name: 'Acknowledge group' }));

    expect(await screen.findByRole('img', { name: /^Submitted late on / })).toBeInTheDocument();
    expect(screen.getByText('Late submission')).toBeInTheDocument();
    expect(screen.getByText(/It was recorded after the due date\./)).toBeInTheDocument();
  });

  it('closes the dialog and refreshes when the server says it was already confirmed', async () => {
    let detailReads = 0;
    server.use(
      meHandler(studentUser),
      http.get(api(`/assignments/${IDS.assignmentDue}`), () => {
        detailReads += 1;
        return HttpResponse.json({ assignment: pendingAssignmentDetail });
      }),
      http.post(api(`/assignments/${IDS.assignmentDue}/confirm`), () =>
        errorResponse(409, 'ALREADY_CONFIRMED', 'You have already confirmed this assignment.', {
          details: { confirmedAt: '2026-12-21T08:00:00.000Z' },
        }),
      ),
    );
    const user = userEvent.setup();
    renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    await screen.findByRole('button', { name: 'Yes, I have submitted' });
    const dialog = await openConfirmation(user);
    await user.click(within(dialog).getByRole('button', { name: 'Confirm submission' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByRole('status')).toHaveTextContent(
      'This assignment was already confirmed.',
    );
    await waitFor(() => expect(detailReads).toBeGreaterThanOrEqual(2));
  });

  it('closes the dialog and refreshes when the assignment has disappeared', async () => {
    let detailReads = 0;
    server.use(
      meHandler(studentUser),
      http.get(api(`/assignments/${IDS.assignmentDue}`), () => {
        detailReads += 1;
        if (detailReads === 1) return HttpResponse.json({ assignment: pendingAssignmentDetail });
        return errorResponse(
          404,
          'ASSIGNMENT_NOT_FOUND',
          'This assignment is no longer available.',
        );
      }),
      http.post(api(`/assignments/${IDS.assignmentDue}/confirm`), () =>
        errorResponse(404, 'ASSIGNMENT_NOT_FOUND', 'This assignment is no longer available.'),
      ),
    );
    const user = userEvent.setup();
    renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    await screen.findByRole('button', { name: 'Yes, I have submitted' });
    const dialog = await openConfirmation(user);
    await user.click(within(dialog).getByRole('button', { name: 'Confirm submission' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This assignment is no longer available.',
    );
    await waitFor(() => expect(detailReads).toBeGreaterThanOrEqual(2));
  });

  it('U3 keeps the dialog open with an alert when the network is down, then retries', async () => {
    const detail = useDetail(pendingAssignmentDetail);
    let attempt = 0;
    server.use(
      http.post(api(`/assignments/${IDS.assignmentDue}/confirm`), () => {
        detail.countCall();
        attempt += 1;
        if (attempt === 1) return HttpResponse.error();
        return HttpResponse.json(
          submissionResponse(IDS.assignmentDue, {
            confirmedAt: '2026-12-21T09:45:00.000Z',
          }),
          { status: 201 },
        );
      }),
    );
    const user = userEvent.setup();
    renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    const dialog = await openConfirmation(user);
    await user.click(within(dialog).getByRole('button', { name: 'Confirm submission' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "Couldn't reach the server. Check your connection and try again.",
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Confirm submission' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(detail.calls()).toBe(2);
    expect(await screen.findByRole('img', { name: /^Submitted on / })).toBeInTheDocument();
  });

  it('U4 shows the unavailable panel for an assignment the student cannot see', async () => {
    server.use(
      meHandler(studentUser),
      http.get(api(`/assignments/${IDS.assignmentClosed}`), () =>
        errorResponse(404, 'ASSIGNMENT_NOT_FOUND', 'This assignment is not available.'),
      ),
    );
    renderApp(`/app/assignments/${IDS.assignmentClosed}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: "This assignment isn't available to you." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "It may have been removed, or it may belong to a course you aren't enrolled in.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to your courses' })).toHaveAttribute(
      'href',
      '/app',
    );
  });

  it('U3 shows a retryable error panel when the detail request fails', async () => {
    let reads = 0;
    server.use(
      meHandler(studentUser),
      http.get(api(`/assignments/${IDS.assignmentDue}`), () => {
        reads += 1;
        if (reads === 1) return HttpResponse.error();
        return HttpResponse.json({ assignment: pendingAssignmentDetail });
      }),
    );
    const user = userEvent.setup();
    renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    expect(await screen.findByText("Couldn't load this assignment.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Query performance memo' }),
    ).toBeInTheDocument();
  });

  it('U13 explains how to copy manually when the clipboard is unavailable', async () => {
    useDetail(pendingAssignmentDetail);
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('Clipboard blocked')) },
      configurable: true,
    });
    renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    await user.click(await screen.findByRole('button', { name: /Copy link/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't copy. Select the link and copy it manually.",
    );
    expect(screen.getByText('https://1drv.ms/f/s!demo-link')).toBeInTheDocument();
  });

  it('shows a static stamp and no confirm zone for work already submitted', async () => {
    const submitted: StudentAssignmentDetail = {
      ...pendingAssignmentDetail,
      myStatus: 'submitted',
      confirmedAt: '2026-12-20T12:00:00.000Z',
      canAcknowledge: false,
    };
    useDetail(submitted);
    renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    const stamp = await screen.findByRole('img', { name: /^Submitted on / });
    expect(stamp.className).not.toContain('stamp-enter');
    expect(screen.queryByRole('button', { name: 'Yes, I have submitted' })).not.toBeInTheDocument();
  });
});

describe('Group assignment acknowledgement', () => {
  it('lets the group leader acknowledge and reflects it for every group member', async () => {
    let sent = false;
    server.use(
      meHandler(studentUser),
      http.get(api(`/assignments/${IDS.assignmentGroup}`), () =>
        HttpResponse.json({ assignment: groupLeaderDetail }),
      ),
      http.post(api(`/assignments/${IDS.assignmentGroup}/confirm`), () => {
        sent = true;
        return HttpResponse.json(
          submissionResponse(IDS.assignmentGroup, {
            submissionType: 'group',
            groupId: IDS.atlasWeb,
            affectedStudentIds: [IDS.aarav, IDS.bhavna],
          }),
          { status: 201 },
        );
      }),
    );
    const user = userEvent.setup();
    renderApp(`/app/assignments/${IDS.assignmentGroup}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Group project proposal' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your group: Atlas Web' })).toBeInTheDocument();
    expect(screen.getByText(/Leader:/)).toHaveTextContent('Leader: Aarav Nair (you)');
    expect(screen.getByRole('img', { name: /0 of 2 confirmed/ })).toBeInTheDocument();
    expect(
      screen.getByText(
        /As group leader, your acknowledgement confirms this submission for every member\./,
      ),
    ).toBeInTheDocument();

    const dialog = await openConfirmation(user, 'Acknowledge for the group');
    expect(
      within(dialog).getByRole('heading', { name: 'Acknowledge for your group?' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/Atlas Web/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Acknowledge group' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(sent).toBe(true);
    expect(await screen.findByRole('status')).toHaveTextContent('Group submission acknowledged');
    expect(await screen.findByRole('img', { name: /^Submitted on / })).toBeInTheDocument();
    expect(screen.getByText(/Acknowledged for Atlas Web by/)).toBeInTheDocument();
    expect(screen.getByText(/Acknowledged for the whole group by/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /2 of 2 confirmed/ })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Acknowledge for the group' }),
    ).not.toBeInTheDocument();

    // Both members now read confirmed, including the non-leader.
    const membersList = screen
      .getByRole('heading', { name: 'Your group: Atlas Web' })
      .closest('section')!
      .querySelectorAll('li');
    expect(membersList).toHaveLength(2);
    for (const row of membersList) {
      expect(within(row as HTMLElement).getByText('Confirmed')).toBeInTheDocument();
    }
  });

  it('shows the group-level acknowledgement to a regular member without an action', async () => {
    server.use(
      meHandler(studentUser),
      http.get(api(`/assignments/${IDS.assignmentGroup}`), () =>
        HttpResponse.json({ assignment: groupMemberDetail }),
      ),
    );
    renderApp(`/app/assignments/${IDS.assignmentGroup}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Group project proposal' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Only Bhavna Rao \(group leader\) can acknowledge this assignment for your group\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Only the group leader can acknowledge')).toBeInTheDocument();
    expect(screen.getByText(/Bhavna Rao needs to acknowledge/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Acknowledge/i })).not.toBeInTheDocument();
  });

  it('shows an already recorded group acknowledgement for every member, including non-leaders', async () => {
    const memberView: StudentAssignmentDetail = {
      ...groupAcknowledgedDetail,
      canAcknowledge: false,
      acknowledgeBlockedReason: null,
      group: {
        ...groupAcknowledgedDetail.group!,
        isLeader: false,
        acknowledgedByName: 'Aarav Nair',
        members: groupAcknowledgedDetail.group!.members.map((member) => ({
          ...member,
          isYou: member.id === IDS.bhavna,
          isLeader: member.id === IDS.aarav,
        })),
      },
    };
    server.use(
      meHandler(studentUser),
      http.get(api(`/assignments/${IDS.assignmentGroup}`), () =>
        HttpResponse.json({ assignment: memberView }),
      ),
    );
    renderApp(`/app/assignments/${IDS.assignmentGroup}`, { token: 'token' });

    expect(await screen.findByRole('img', { name: /^Submitted on / })).toBeInTheDocument();
    expect(screen.getByText(/Acknowledged for Atlas Web by/)).toBeInTheDocument();
    expect(screen.getByText(/Acknowledged for the whole group by/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /2 of 2 confirmed/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Acknowledge/i })).not.toBeInTheDocument();
  });

  it('prompts an ungrouped student to join a group for the course before acknowledging', async () => {
    server.use(
      meHandler(studentUser),
      http.get(api(`/assignments/${IDS.assignmentGroup}`), () =>
        HttpResponse.json({ assignment: groupUngroupedDetail }),
      ),
    );
    renderApp(`/app/assignments/${IDS.assignmentGroup}`, { token: 'token' });

    expect(await screen.findByText('Join a group for this course first')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to My groups' })).toHaveAttribute(
      'href',
      `/app/group?course=${IDS.cs302}`,
    );
    expect(screen.queryByRole('button', { name: /Acknowledge/i })).not.toBeInTheDocument();
  });

  it('closes the dialog with a group-specific toast when the group was already acknowledged', async () => {
    server.use(
      meHandler(studentUser),
      http.get(api(`/assignments/${IDS.assignmentGroup}`), () =>
        HttpResponse.json({ assignment: groupLeaderDetail }),
      ),
      http.post(api(`/assignments/${IDS.assignmentGroup}/confirm`), () =>
        errorResponse(
          409,
          'ALREADY_CONFIRMED',
          'This group submission has already been acknowledged.',
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp(`/app/assignments/${IDS.assignmentGroup}`, { token: 'token' });

    const dialog = await openConfirmation(user, 'Acknowledge for the group');
    await user.click(within(dialog).getByRole('button', { name: 'Acknowledge group' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByRole('status')).toHaveTextContent(
      'This group submission was already acknowledged.',
    );
  });

  it('surfaces the leader-only server error and keeps the dialog open', async () => {
    server.use(
      meHandler(studentUser),
      http.get(api(`/assignments/${IDS.assignmentGroup}`), () =>
        HttpResponse.json({ assignment: groupLeaderDetail }),
      ),
      http.post(api(`/assignments/${IDS.assignmentGroup}/confirm`), () =>
        errorResponse(
          403,
          'LEADER_ONLY',
          'Only the group leader can acknowledge this group assignment.',
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp(`/app/assignments/${IDS.assignmentGroup}`, { token: 'token' });

    const dialog = await openConfirmation(user, 'Acknowledge for the group');
    await user.click(within(dialog).getByRole('button', { name: 'Acknowledge group' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Only the group leader can acknowledge this group assignment.',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
