import { useRouteError } from 'react-router-dom';
import { SkipLink } from '../../components/layout/SkipLink';
import { Button } from '../../components/ui/Button';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

/** Router error boundary for render failures in route elements. */
export function RouteErrorPage() {
  useDocumentTitle('Something went wrong');
  // Read the error so React Router treats it as handled; details stay out of the UI.
  const error = useRouteError();
  if (import.meta.env.DEV) console.error(error);

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <SkipLink />
      <main
        id="main"
        tabIndex={-1}
        className="flex flex-1 items-center justify-center px-4 py-16 focus:outline-none"
      >
        <div className="w-full max-w-md">
          <h1 className="font-display text-3xl font-medium text-ink sm:text-4xl">
            Something went wrong on this page.
          </h1>
          <p className="mt-3 text-muted">
            Reload the page to try again. If it keeps happening, sign in again.
          </p>
          <div className="mt-6">
            <Button size="lg" onClick={() => window.location.reload()}>
              Reload page
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
