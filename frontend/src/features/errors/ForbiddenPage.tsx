import { Link } from 'react-router-dom';
import { SkipLink } from '../../components/layout/SkipLink';
import { buttonClass } from '../../components/ui/Button';
import { useAuth } from '../../context/AuthContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { homeForRole, paths } from '../../routes/paths';

function ForbiddenMessage() {
  const { user } = useAuth();
  useDocumentTitle('Not available for this account');
  const isStudent = user?.role !== 'admin';
  return (
    <div className="w-full max-w-md">
      <h1 className="font-display text-3xl font-medium text-ink sm:text-4xl">
        {isStudent ? 'This area is for professor accounts.' : 'This area is for student accounts.'}
      </h1>
      <p className="mt-3 text-muted">
        {isStudent
          ? 'Your student account can open the overview, assignments and your group.'
          : 'Your professor account can open the overview, assignments, groups and students.'}
      </p>
      <div className="mt-6">
        <Link
          to={user ? homeForRole(user.role) : paths.login}
          className={buttonClass('primary', 'lg')}
        >
          {isStudent ? 'Go to your assignments' : 'Go to your overview'}
        </Link>
      </div>
    </div>
  );
}

/** Role mismatch shown inside the app shell, so the masthead stays available. */
export function ForbiddenPage() {
  return (
    <div className="py-8">
      <ForbiddenMessage />
    </div>
  );
}

/** Standalone `/forbidden` route without the shell. */
export function ForbiddenRoute() {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <SkipLink />
      <main
        id="main"
        tabIndex={-1}
        className="flex flex-1 items-center justify-center px-4 py-16 focus:outline-none"
      >
        <ForbiddenMessage />
      </main>
    </div>
  );
}
