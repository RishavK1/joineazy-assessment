import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { queryKeys } from '../../hooks/queries';
import {
  api,
  errorResponse,
  IDS,
  meHandler,
  overdueAssignmentDetail,
  pendingAssignmentDetail,
  studentUser,
} from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';
import type { StudentAssignmentDetail } from '../../lib/types';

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

async function openConfirmation(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Yes, I have submitted' }));
  return screen.findByRole('dialog');
}

describe('Confirm submission', () => {
  it('shows the assignment detail with the submission link and group roll first', async () => {
    useDetail(pendingAssignmentDetail);
    renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Query performance memo' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Submission link' })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Open OneDrive folder/ });
    expect(link).toHaveAttribute('href', 'https://1drv.ms/f/s!demo-link');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('heading', { name: 'Your group: Atlas' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /1 of 3 confirmed/ })).toBeInTheDocument();
    expect(screen.getByText('Yes, I have submitted')).toBeInTheDocument();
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
        return HttpResponse.json(
          {
            submission: {
              assignmentId: IDS.assignmentDue,
              confirmedAt: '2026-12-21T09:15:00.000Z',
              timeliness: 'on_time',
            },
          },
          { status: 201 },
        );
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
    expect(screen.getByRole('img', { name: /2 of 3 confirmed/ })).toBeInTheDocument();
  });

  it('refreshes group progress after a confirmation', async () => {
    const detail = useDetail(pendingAssignmentDetail);
    server.use(
      http.post(api(`/assignments/${IDS.assignmentDue}/confirm`), () => {
        detail.countCall();
        return HttpResponse.json(
          {
            submission: {
              assignmentId: IDS.assignmentDue,
              confirmedAt: '2026-12-21T09:15:00.000Z',
              timeliness: 'on_time',
            },
          },
          { status: 201 },
        );
      }),
    );
    const user = userEvent.setup();
    const { queryClient } = renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    await screen.findByRole('button', { name: 'Yes, I have submitted' });
    queryClient.setQueryData(queryKeys.groupMe, null);
    const dialog = await openConfirmation(user);
    await user.click(within(dialog).getByRole('button', { name: 'Confirm submission' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(queryClient.getQueryState(queryKeys.groupMe)?.isInvalidated).toBe(true),
    );
  });

  it('C4 records a late confirmation after the due date and shows the late stamp', async () => {
    const detail = useDetail(overdueAssignmentDetail);
    server.use(
      http.post(api(`/assignments/${IDS.assignmentOverdue}/confirm`), () => {
        detail.countCall();
        return HttpResponse.json(
          {
            submission: {
              assignmentId: IDS.assignmentOverdue,
              confirmedAt: '2026-12-21T09:30:00.000Z',
              timeliness: 'late',
            },
          },
          { status: 201 },
        );
      }),
    );
    const user = userEvent.setup();
    renderApp(`/app/assignments/${IDS.assignmentOverdue}`, { token: 'token' });

    expect(
      await screen.findByText(
        'The due date has passed. You can still confirm, and it will be recorded as late.',
      ),
    ).toBeInTheDocument();
    const dialog = await openConfirmation(user);
    await user.click(within(dialog).getByRole('button', { name: 'Confirm submission' }));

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
    const { queryClient } = renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    await screen.findByRole('button', { name: 'Yes, I have submitted' });
    queryClient.setQueryData(queryKeys.groupMe, null);
    const dialog = await openConfirmation(user);
    await user.click(within(dialog).getByRole('button', { name: 'Confirm submission' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByRole('status')).toHaveTextContent(
      'This assignment was already confirmed.',
    );
    await waitFor(() => expect(detailReads).toBeGreaterThanOrEqual(2));
    await waitFor(() =>
      expect(queryClient.getQueryState(queryKeys.groupMe)?.isInvalidated).toBe(true),
    );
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
    const { queryClient } = renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    await screen.findByRole('button', { name: 'Yes, I have submitted' });
    queryClient.setQueryData(queryKeys.groupMe, null);
    const dialog = await openConfirmation(user);
    await user.click(within(dialog).getByRole('button', { name: 'Confirm submission' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This assignment is no longer available.',
    );
    await waitFor(() => expect(detailReads).toBeGreaterThanOrEqual(2));
    await waitFor(() =>
      expect(queryClient.getQueryState(queryKeys.groupMe)?.isInvalidated).toBe(true),
    );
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
          {
            submission: {
              assignmentId: IDS.assignmentDue,
              confirmedAt: '2026-12-21T09:45:00.000Z',
              timeliness: 'on_time',
            },
          },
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

  it('surfaces the server lock message without closing the dialog', async () => {
    const detail = useDetail(pendingAssignmentDetail);
    server.use(
      http.post(api(`/assignments/${IDS.assignmentDue}/confirm`), () => {
        detail.countCall();
        return errorResponse(
          409,
          'GROUP_REMOVED_FROM_TARGET',
          'Your group is no longer assigned to this assignment.',
        );
      }),
    );
    const user = userEvent.setup();
    renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    const dialog = await openConfirmation(user);
    await user.click(within(dialog).getByRole('button', { name: 'Confirm submission' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Your group is no longer assigned to this assignment.',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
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
      screen.getByText('It may have been removed or assigned to other groups.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to all assignments' })).toHaveAttribute(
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

  it('shows a static stamp and no confirm zone for an assignment already submitted', async () => {
    const submitted: StudentAssignmentDetail = {
      ...pendingAssignmentDetail,
      myStatus: 'submitted',
      confirmedAt: '2026-12-20T12:00:00.000Z',
      group: pendingAssignmentDetail.group
        ? {
            ...pendingAssignmentDetail.group,
            confirmed: 2,
            members: pendingAssignmentDetail.group.members.map((member) =>
              member.isYou
                ? {
                    ...member,
                    confirmed: true,
                    confirmedAt: '2026-12-20T12:00:00.000Z',
                    timeliness: 'on_time',
                  }
                : member,
            ),
          }
        : null,
    };
    useDetail(submitted);
    renderApp(`/app/assignments/${IDS.assignmentDue}`, { token: 'token' });

    const stamp = await screen.findByRole('img', { name: /^Submitted on / });
    expect(stamp.className).not.toContain('stamp-enter');
    expect(screen.queryByRole('button', { name: 'Yes, I have submitted' })).not.toBeInTheDocument();
  });
});
