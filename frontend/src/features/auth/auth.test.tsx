import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { TOKEN_STORAGE_KEY } from '../../lib/api';
import {
  api,
  errorResponse,
  meHandler,
  professorOverview,
  professorUser,
  studentCourses,
  studentUser,
} from '../../test/fixtures';
import { server } from '../../test/msw/server';
import { renderApp } from '../../test/renderApp';

function studentHomeHandlers() {
  server.use(
    meHandler(studentUser),
    http.get(api('/courses'), () => HttpResponse.json({ courses: studentCourses })),
    http.get(api('/assignments'), () =>
      HttpResponse.json({
        assignments: [],
        summary: { total: 0, submitted: 0, submittedLate: 0, pending: 0, overdue: 0 },
      }),
    ),
  );
}

function professorHomeHandlers() {
  server.use(
    meHandler(professorUser),
    http.get(api('/professor/overview'), () => HttpResponse.json(professorOverview)),
    http.get(api('/courses'), () => HttpResponse.json({ courses: [] })),
    http.get(api('/assignments'), () => HttpResponse.json({ assignments: [] })),
  );
}

describe('Sign in', () => {
  it('shows field validation messages and sends no request when the form is empty', async () => {
    const user = userEvent.setup();
    let requests = 0;
    server.use(
      http.post(api('/auth/login'), () => {
        requests += 1;
        return HttpResponse.json({});
      }),
    );
    renderApp('/login');

    await user.click(await screen.findByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Enter your email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(requests).toBe(0);
  });

  it('U14 shows the page title for the sign-in route', async () => {
    renderApp('/login');
    await screen.findByRole('heading', { name: 'Sign in' });
    expect(document.title).toBe('Sign in | Joineazy Assignment Desk');
  });

  it('shows the server alert for a wrong email or password', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(api('/auth/login'), () =>
        errorResponse(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.'),
      ),
    );
    renderApp('/login');

    await user.type(await screen.findByLabelText('Email'), 'aarav.nair@college.test');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('maps a 422 field error onto the matching input', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(api('/auth/login'), () =>
        errorResponse(422, 'VALIDATION_ERROR', 'Check the highlighted fields.', {
          fields: { email: 'Enter a valid email address.' },
        }),
      ),
    );
    renderApp('/login');

    await user.type(await screen.findByLabelText('Email'), 'someone@college.test');
    await user.type(screen.getByLabelText('Password'), 'secret-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('A8 shows a form-level alert when rate limited', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(api('/auth/login'), () =>
        errorResponse(429, 'RATE_LIMITED', 'Too many attempts. Try again in a minute.'),
      ),
    );
    renderApp('/login');

    await user.type(await screen.findByLabelText('Email'), 'aarav.nair@college.test');
    await user.type(screen.getByLabelText('Password'), 'secret-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many attempts. Try again in a minute.',
    );
  });

  it('stores the token and sends a student to their overview', async () => {
    const user = userEvent.setup();
    studentHomeHandlers();
    server.use(
      http.post(api('/auth/login'), () =>
        HttpResponse.json({ token: 'student-token', user: studentUser }),
      ),
    );
    const { router } = renderApp('/login');

    await user.type(await screen.findByLabelText('Email'), 'aarav.nair@college.test');
    await user.type(screen.getByLabelText('Password'), 'secret-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('student-token');
    expect(await screen.findByRole('heading', { name: 'Your courses' })).toBeInTheDocument();
  });

  it('sends a professor to the professor overview', async () => {
    const user = userEvent.setup();
    professorHomeHandlers();
    server.use(
      http.post(api('/auth/login'), () =>
        HttpResponse.json({ token: 'professor-token', user: professorUser }),
      ),
    );
    const { router } = renderApp('/login');

    await user.type(await screen.findByLabelText('Email'), 'professor@college.test');
    await user.type(screen.getByLabelText('Password'), 'secret-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/professor'));
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
  });

  it('A10 honours a relative next path but ignores an absolute redirect', async () => {
    const user = userEvent.setup();
    studentHomeHandlers();
    server.use(
      http.post(api('/auth/login'), () =>
        HttpResponse.json({ token: 'student-token', user: studentUser }),
      ),
      http.get(api('/courses'), () => HttpResponse.json({ courses: studentCourses })),
      http.get(api('/groups/me'), () => HttpResponse.json({ groups: [] })),
    );
    const first = renderApp('/login?next=%2Fapp%2Fgroup');
    await user.type(await screen.findByLabelText('Email'), 'aarav.nair@college.test');
    await user.type(screen.getByLabelText('Password'), 'secret-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(first.router.state.location.pathname).toBe('/app/group'));
    first.unmount();
    window.localStorage.clear();

    const second = renderApp('/login?next=https%3A%2F%2Fevil.example%2Fsteal');
    await user.type(await screen.findByLabelText('Email'), 'aarav.nair@college.test');
    await user.type(screen.getByLabelText('Password'), 'secret-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(second.router.state.location.pathname).toBe('/app'));
  });

  it('A10 ignores a protocol-relative next path', async () => {
    const user = userEvent.setup();
    studentHomeHandlers();
    server.use(
      http.post(api('/auth/login'), () =>
        HttpResponse.json({ token: 'student-token', user: studentUser }),
      ),
    );
    const { router } = renderApp('/login?next=%2F%2Fevil.example%2Fsteal');

    await user.type(await screen.findByLabelText('Email'), 'aarav.nair@college.test');
    await user.type(screen.getByLabelText('Password'), 'secret-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
  });

  it('A10 falls back to the role home when next belongs to another role', async () => {
    const user = userEvent.setup();
    studentHomeHandlers();
    server.use(
      http.post(api('/auth/login'), () =>
        HttpResponse.json({ token: 'student-token', user: studentUser }),
      ),
    );
    const studentLogin = renderApp('/login?next=%2Fprofessor');
    await user.type(await screen.findByLabelText('Email'), 'aarav.nair@college.test');
    await user.type(screen.getByLabelText('Password'), 'secret-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(studentLogin.router.state.location.pathname).toBe('/app'));
    studentLogin.unmount();
    window.localStorage.clear();

    professorHomeHandlers();
    server.use(
      http.post(api('/auth/login'), () =>
        HttpResponse.json({ token: 'professor-token', user: professorUser }),
      ),
    );
    const professorLogin = renderApp('/login?next=%2Fapp%2Fgroup');
    await user.type(await screen.findByLabelText('Email'), 'professor@college.test');
    await user.type(screen.getByLabelText('Password'), 'secret-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(professorLogin.router.state.location.pathname).toBe('/professor'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
  });

  it('redirects an already signed-in visitor away from the sign-in page', async () => {
    studentHomeHandlers();
    const { router } = renderApp('/login', { token: 'student-token' });

    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
  });

  it('reveals the password when the show control is pressed', async () => {
    const user = userEvent.setup();
    renderApp('/login');
    const input = await screen.findByLabelText('Password');
    expect(input).toHaveAttribute('type', 'password');

    const toggle = screen.getByRole('button', { name: 'Show password' });
    await user.click(toggle);

    expect(input).toHaveAttribute('type', 'text');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Create student account', () => {
  it('validates every field before sending anything', async () => {
    const user = userEvent.setup();
    let requests = 0;
    server.use(
      http.post(api('/auth/register'), () => {
        requests += 1;
        return HttpResponse.json({});
      }),
    );
    renderApp('/register');

    await user.click(await screen.findByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Enter your full name using 2 to 80 characters.')).toBeVisible();
    expect(screen.getByText('Enter your email address.')).toBeVisible();
    expect(
      screen.getByText('Use 3 to 20 letters, numbers, hyphens or underscores for the student ID.'),
    ).toBeVisible();
    expect(screen.getByText('Use at least 8 characters for your password.')).toBeVisible();
    expect(screen.getByText('Re-enter your password.')).toBeVisible();
    expect(requests).toBe(0);
  });

  it('rejects a mismatched confirmation and an over-long password', async () => {
    const user = userEvent.setup();
    renderApp('/register');

    await user.type(await screen.findByLabelText('Full name'), 'Aarav Nair');
    await user.type(screen.getByLabelText('College email'), 'aarav.nair@college.test');
    await user.type(screen.getByLabelText('Student ID'), '2023ucs1001');
    await user.type(screen.getByLabelText('Password'), 'a'.repeat(73));
    await user.type(screen.getByLabelText('Confirm password'), 'different');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Use 72 bytes or fewer for your password.')).toBeVisible();
    expect(screen.getByText('Passwords do not match.')).toBeVisible();
  });

  it('maps duplicate email and student ID conflicts onto their fields (A1, A2)', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(api('/auth/register'), () =>
        errorResponse(409, 'EMAIL_TAKEN', 'An account with this email already exists.', {
          fields: {
            email: 'An account with this email already exists.',
            studentCode: 'This student ID is already registered.',
          },
        }),
      ),
    );
    renderApp('/register');

    await user.type(await screen.findByLabelText('Full name'), 'Aarav Nair');
    await user.type(screen.getByLabelText('College email'), 'AARAV.NAIR@college.test');
    await user.type(screen.getByLabelText('Student ID'), '2023ucs1001');
    await user.type(screen.getByLabelText('Password'), 'correct horse battery');
    await user.type(screen.getByLabelText('Confirm password'), 'correct horse battery');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('An account with this email already exists.')).toBeVisible();
    expect(screen.getByText('This student ID is already registered.')).toBeVisible();
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('normalises the payload, never sends a role, and signs the student in', async () => {
    const user = userEvent.setup();
    let sent: Record<string, unknown> | null = null;
    studentHomeHandlers();
    server.use(
      http.post(api('/auth/register'), async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ token: 'new-token', user: studentUser }, { status: 201 });
      }),
    );
    const { router } = renderApp('/register');

    await user.type(await screen.findByLabelText('Full name'), '  Aarav   Nair  ');
    await user.type(screen.getByLabelText('College email'), ' Aarav.Nair@College.test ');
    await user.type(screen.getByLabelText('Student ID'), '2023ucs1001');
    await user.type(screen.getByLabelText('Password'), 'correct horse battery');
    await user.type(screen.getByLabelText('Confirm password'), 'correct horse battery');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(sent).toEqual({
      fullName: 'Aarav Nair',
      email: 'aarav.nair@college.test',
      studentCode: '2023UCS1001',
      password: 'correct horse battery',
    });
    expect(sent).not.toHaveProperty('role');
  });
});
