import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  api,
  IDS,
  meHandler,
  professorCourses,
  professorGroup,
  professorGroupsResponse,
  professorUser,
} from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';

function useGroups() {
  const requests: Array<string | null> = [];
  server.use(
    meHandler(professorUser),
    http.get(api('/courses'), () => HttpResponse.json({ courses: professorCourses })),
    http.get(api('/professor/groups'), ({ request }) => {
      const courseId = new URL(request.url).searchParams.get('courseId');
      requests.push(courseId);
      const groups = courseId
        ? professorGroupsResponse.groups.filter((group) => group.course.id === courseId)
        : professorGroupsResponse.groups;
      return HttpResponse.json({ groups });
    }),
  );
  return { requests };
}

describe('Professor groups page', () => {
  it('lists course-scoped groups with leaders and expands members with leader badges', async () => {
    useGroups();
    const user = userEvent.setup();
    renderApp('/professor/groups', { token: 'token' });

    expect(await screen.findByRole('heading', { level: 1, name: 'Groups' })).toBeInTheDocument();

    const atlasRow = (await screen.findByText('Atlas')).closest('li') as HTMLElement;
    expect(within(atlasRow).getByText('CS301 · Database Systems')).toBeInTheDocument();
    expect(within(atlasRow).getByText('Leader: Aarav Nair')).toBeInTheDocument();
    expect(within(atlasRow).getByText('3 members')).toBeInTheDocument();
    expect(within(atlasRow).getByText('3 of 4')).toBeInTheDocument();
    expect(within(atlasRow).getByText('75%')).toBeInTheDocument();
    expect(within(atlasRow).getByText('1 pending')).toBeInTheDocument();
    expect(within(atlasRow).getByText('1 overdue')).toBeInTheDocument();
    expect(within(atlasRow).queryByText('Bhavna Rao')).not.toBeInTheDocument();

    const toggle = within(atlasRow).getByRole('button', { name: /Show members of Atlas/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);

    expect(within(atlasRow).getByRole('button', { name: /Hide members of Atlas/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    const members = within(atlasRow).getByText('Bhavna Rao').closest('li') as HTMLElement;
    expect(within(members).getByText('2023UCS1002')).toBeInTheDocument();
    expect(within(members).getByText('bhavna.rao@college.test')).toBeInTheDocument();
    expect(within(atlasRow).getAllByText('Leader').length).toBeGreaterThan(0);
  });

  it('filters groups by course through the URL and refetches for that course', async () => {
    const { requests } = useGroups();
    const user = userEvent.setup();
    const { router } = renderApp('/professor/groups', { token: 'token' });

    await user.selectOptions(await screen.findByLabelText('Course'), IDS.cs302);

    await waitFor(() => expect(router.state.location.search).toBe(`?courseId=${IDS.cs302}`));
    await waitFor(() => expect(requests).toContain(IDS.cs302));
    expect(await screen.findByText('Atlas Web')).toBeInTheDocument();
    expect(screen.queryByText('Atlas')).not.toBeInTheDocument();
  });

  it('shows an empty state when the selected course has no groups', async () => {
    useGroups();
    renderApp(`/professor/groups?courseId=${IDS.cs303}`, { token: 'token' });

    expect(
      await screen.findByRole('heading', { name: 'No groups in this course yet.' }),
    ).toBeInTheDocument();
  });

  it('U3 shows a retryable error when groups fail to load', async () => {
    let reads = 0;
    server.use(
      meHandler(professorUser),
      http.get(api('/courses'), () => HttpResponse.json({ courses: professorCourses })),
      http.get(api('/professor/groups'), () => {
        reads += 1;
        if (reads === 1) return HttpResponse.error();
        return HttpResponse.json({ groups: [professorGroup()] });
      }),
    );
    const user = userEvent.setup();
    renderApp('/professor/groups', { token: 'token' });

    expect(await screen.findByText("Couldn't load groups.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Atlas')).toBeInTheDocument();
  });
});
