import { Link } from 'react-router-dom';
import { SkipLink } from '../../components/layout/SkipLink';
import { buttonClass } from '../../components/ui/Button';
import { useAuth } from '../../context/AuthContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { homeForRole, paths } from '../../routes/paths';

/** 404 for unknown routes: masthead-less centred column on the canvas. */
export function NotFoundPage() {
  useDocumentTitle('Page not found');
  const { status, user } = useAuth();
  const authed = status === 'authenticated' && user;
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <SkipLink />
      <main
        id="main"
        tabIndex={-1}
        className="flex flex-1 items-center justify-center px-4 py-16 focus:outline-none"
      >
        <div className="w-full max-w-md">
          <p className="text-sm font-medium text-subtle tabular">404</p>
          <h1 className="mt-2 font-display text-3xl font-medium text-ink sm:text-4xl">
            This page doesn&apos;t exist.
          </h1>
          <p className="mt-3 text-muted">Check the address, or head back to a page you can use.</p>
          <div className="mt-6">
            {authed ? (
              <Link to={homeForRole(user.role)} className={buttonClass('primary', 'lg')}>
                Go to your overview
              </Link>
            ) : (
              <Link to={paths.login} className={buttonClass('primary', 'lg')}>
                Sign in
              </Link>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
