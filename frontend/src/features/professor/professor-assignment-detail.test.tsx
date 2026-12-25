import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  api,
  errorResponse,
  IDS,
  meHandler,
  professorAssignmentDetail,
  professorUser,
} from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';
import type { ProfessorAssignmentDetail as Detail } from '../../lib/types';

function useDetail(detail: Detail = professorAssignmentDetail()) {
  server.use(
    meHandler(professorUser),
    http.get(api(`/assignments/${detail.id}`), () => HttpResponse.json({ assignment: detail })),
  );
}

describe('Professor assignment detail', () => {
  it('shows the group assignment summary, overdue notice and group progress', async () => {
    useDetail();
    renderApp(`/professor/assignments/${IDS.assignmentOverdue}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Normalisation worksheet' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View course' })).toHaveAttribute(
      'href',
      `/professor/courses/${IDS.cs301}`,
    );
    expect(screen.getByRole('link', { name: 'Edit assignment' })).toHaveAttribute(
      'href',
      `/professor/assignments/${IDS.assignmentOverdue}/edit`,
    );
    expect(screen.getAllByText('Group').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Closed').length).toBeGreaterThan(0);

    const summary = screen.getByRole('region', { name: 'Acknowledgement summary' });
    expect(within(summary).getByText('Eligible').parentElement).toHaveTextContent('3');
    expect(within(summary).getByText('Acknowledged').parentElement).toHaveTextContent('1');
    expect(within(summary).getByText('Pending').parentElement).toHaveTextContent('2');
    expect(within(summary).getByText('Late').parentElement).toHaveTextContent('0');
    expect(within(summary).getByText('Overdue').parentElement).toHaveTextContent('2');
    expect(within(summary).getByText('Completion').parentElement).toHaveTextContent('33%');

    expect(
      screen.getByText("2 students haven't acknowledged and the due date has passed."),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open OneDrive link/ })).toHaveAttribute(
      'href',
      'https://1drv.ms/f/s!demo-link',
    );

    // Group assignments open on the By group view.
    expect(screen.getByRole('tab', { name: 'By group' })).toHaveAttribute('aria-selected', 'true');
    const atlasRow = screen.getByText('Atlas').closest('li') as HTMLElement;
    expect(within(atlasRow).getByText('Leader: Aarav Nair')).toBeInTheDocument();
    expect(within(atlasRow).getByText('3 of 3')).toBeInTheDocument();
    expect(within(atlasRow).getByText('Aarav Nair')).toBeInTheDocument();
    expect(within(atlasRow).getByText('Complete')).toBeInTheDocument();

    const bravoRow = screen.getByText('Bravo').closest('li') as HTMLElement;
    expect(within(bravoRow).getByText('Leader: Chirag Patel')).toBeInTheDocument();
    expect(within(bravoRow).getByText('Not yet acknowledged')).toBeInTheDocument();
    expect(within(bravoRow).getByText('Not started')).toBeInTheDocument();
  });

  it('switches to the By student view, filters by status and searches students', async () => {
    useDetail();
    const user = userEvent.setup();
    const { router } = renderApp(`/professor/assignments/${IDS.assignmentOverdue}`, {
      token: 'token',
    });

    await screen.findByRole('heading', { level: 1, name: 'Normalisation worksheet' });
    await user.click(screen.getByRole('tab', { name: 'By student' }));

    await waitFor(() => expect(router.state.location.search).toBe('?view=students'));
    expect(screen.getByRole('tab', { name: 'By student' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // Pending and overdue students sort above confirmed students.
    const rows = screen.getAllByRole('listitem').filter((item) => item.querySelector('a'));
    const names = rows.map((row) => row.querySelector('a')?.textContent);
    expect(names.slice(0, 3)).toEqual(['Aarav Nair', 'Chirag Patel', 'Bhavna Rao']);

    await user.selectOptions(screen.getByLabelText('Submission status'), 'confirmed');
    expect(screen.getByText('Confirmed (1)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bhavna Rao' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Aarav Nair' })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Submission status'), 'all');
    await user.type(screen.getByLabelText('Filter students'), 'chirag');
    expect(screen.getByRole('link', { name: 'Chirag Patel' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Bhavna Rao' })).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText('Filter students'));
    await user.type(screen.getByLabelText('Filter students'), 'no such student');
    expect(screen.getByText('No students match these filters.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByRole('link', { name: 'Aarav Nair' })).toBeInTheDocument();
  });

  it('explains that individual assignments use the By student view', async () => {
    useDetail(
      professorAssignmentDetail({
        id: IDS.assignmentDue,
        title: 'Query performance memo',
        submissionType: 'individual',
        state: 'active',
        hasAcknowledgements: false,
        totalAcknowledgementCount: 0,
        byGroup: [],
      }),
    );
    renderApp(`/professor/assignments/${IDS.assignmentDue}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Query performance memo' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'By student' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await userEvent.setup().click(screen.getByRole('tab', { name: 'By group' }));
    expect(
      await screen.findByText(/This is an individual assignment, so each student acknowledges/),
    ).toBeInTheDocument();
  });

  it('deletes the assignment after a confirmation that names the recorded acknowledgements', async () => {
    let deletes = 0;
    useDetail();
    server.use(
      http.delete(api(`/assignments/${IDS.assignmentOverdue}`), () => {
        deletes += 1;
        return HttpResponse.json({ deletedAssignmentId: IDS.assignmentOverdue });
      }),
      http.get(api('/assignments'), () => HttpResponse.json({ assignments: [] })),
      http.get(api('/courses'), () => HttpResponse.json({ courses: [] })),
    );
    const user = userEvent.setup();
    const { router } = renderApp(`/professor/assignments/${IDS.assignmentOverdue}`, {
      token: 'token',
    });

    await user.click(await screen.findByRole('button', { name: 'Delete assignment' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Delete "Normalisation worksheet"?' }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "This removes the assignment and its 1 recorded acknowledgement. Students will no longer see it. This can't be undone.",
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Delete assignment' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(deletes).toBe(1);
    await waitFor(() => expect(router.state.location.pathname).toBe('/professor/assignments'));
    expect(await screen.findByRole('status')).toHaveTextContent('Assignment deleted.');
  });

  it('says when there are no acknowledgements to remove and keeps the dialog open on failure', async () => {
    const detail = professorAssignmentDetail({
      totalAcknowledgementCount: 0,
      submissionType: 'individual',
      byGroup: [],
    });
    useDetail(detail);
    server.use(
      http.delete(api(`/assignments/${IDS.assignmentOverdue}`), () =>
        errorResponse(500, 'INTERNAL', 'Something went wrong on our side. Try again in a moment.'),
      ),
    );
    const user = userEvent.setup();
    renderApp(`/professor/assignments/${IDS.assignmentOverdue}`, { token: 'token' });

    await user.click(await screen.findByRole('button', { name: 'Delete assignment' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(
        "This removes the assignment. No acknowledgements have been recorded yet. Students will no longer see it. This can't be undone.",
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Delete assignment' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Something went wrong on our side. Try again in a moment.',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('shows a friendly panel when the assignment no longer exists', async () => {
    server.use(
      meHandler(professorUser),
      http.get(api(`/assignments/${IDS.assignmentClosed}`), () =>
        errorResponse(404, 'ASSIGNMENT_NOT_FOUND', 'This assignment is not available.'),
      ),
    );
    renderApp(`/professor/assignments/${IDS.assignmentClosed}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: 'This assignment is no longer available.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to assignments' })).toHaveAttribute(
      'href',
      '/professor/assignments',
    );
  });
});
