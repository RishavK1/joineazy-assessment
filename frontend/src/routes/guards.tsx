import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { Spinner } from '../components/ui/Spinner';
import { useAuth } from '../context/AuthContext';
import type { Role } from '../lib/types';
import { ForbiddenPage } from '../features/errors/ForbiddenPage';
import { homeForRole, nextForRole, paths } from './paths';
import { Button } from '../components/ui/Button';

function SessionFailure() {
  const { sessionError, retrySession, signOut } = useAuth();
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg items-center px-4 py-8">
      <section className="w-full rounded-lg border border-border bg-surface p-6">
        <h1 className="font-display text-3xl font-medium">Couldn't check your session.</h1>
        <p role="alert" className="mt-3 text-sm text-muted">
          {sessionError}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button onClick={retrySession}>Try again</Button>
          <Button variant="secondary" onClick={signOut}>
            Back to sign in
          </Button>
        </div>
      </section>
    </main>
  );
}

/** Neutral full-page placeholder while the stored session is checked. */
export function SessionLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas">
      <Spinner label="Checking your session" className="h-6 w-6 text-primary" />
    </div>
  );
}

/** Any signed-in user. Anonymous visitors go to sign in with a return path. */
export function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <SessionLoading />;
  if (status === 'error') return <SessionFailure />;
  if (status === 'anonymous') {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`${paths.login}?next=${next}`} replace />;
  }
  return <Outlet />;
}

/**
 * Role gate. A student visiting a professor route sees the forbidden page. A
 * professor visiting a student route (for example `/app`) is sent to their own home.
 */
export function RequireRole({ role }: { role: Role }) {
  const { user } = useAuth();
  if (!user) return null;
  if (user.role === role) return <Outlet />;
  if (role === 'student') return <Navigate to={paths.professor} replace />;
  return <ForbiddenPage />;
}

/** Login and register: signed-in users are sent to their home (or a safe `next`). */
export function GuestOnly() {
  const { status, user } = useAuth();
  const [searchParams] = useSearchParams();
  if (status === 'loading') return <SessionLoading />;
  if (status === 'error') return <SessionFailure />;
  if (status === 'authenticated' && user) {
    return (
      <Navigate
        to={nextForRole(user.role, searchParams.get('next')) ?? homeForRole(user.role)}
        replace
      />
    );
  }
  return <Outlet />;
}
