import { Link } from 'react-router-dom';
import { SkipLink } from '../../components/layout/SkipLink';
import { buttonClass } from '../../components/ui/Button';
import { useAuth } from '../../context/AuthContext';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { homeForRole, paths } from '../../routes/paths';

const STEPS = [
  {
    title: 'Open your courses',
    body: 'Students see every enrolled course with a progress bar and its pending work.',
  },
  {
    title: 'Acknowledge the upload',
    body: 'Individuals confirm for themselves. For group work, only the group leader acknowledges, and it counts for every member.',
  },
  {
    title: 'Track the register',
    body: 'Professors post individual or group assignments per course and filter every acknowledgement by status.',
  },
];

function Wordmark() {
  return (
    <Link
      to={paths.home}
      className="flex shrink-0 items-baseline gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <span className="font-display text-xl font-medium text-ink">Joineazy</span>
      <span className="hidden text-xs font-medium text-muted xs:inline">Assignment desk</span>
    </Link>
  );
}

export function LandingPage() {
  useDocumentTitle(null);
  const { status, user } = useAuth();
  const authed = status === 'authenticated' && user;
  const home = user ? homeForRole(user.role) : paths.app;

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <SkipLink />
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Wordmark />
          <nav aria-label="Account" className="flex items-center gap-3 sm:gap-4">
            {authed ? (
              <Link to={home} className={buttonClass('primary', 'md')}>
                Open your overview
              </Link>
            ) : (
              <>
                <Link
                  to={paths.login}
                  className="rounded-sm px-2 py-2 text-sm font-medium text-ink underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >
                  Sign in
                </Link>
                <Link
                  to={paths.register}
                  className={buttonClass('primary', 'md', 'hidden sm:inline-flex')}
                >
                  Create student account
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
        <section aria-labelledby="hero-heading" className="border-b border-border">
          <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-8 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-12 lg:gap-12 lg:px-8 lg:py-24">
            <div className="lg:col-span-5">
              <h1
                id="hero-heading"
                className="font-display font-medium leading-[1.1] tracking-[-0.02em] text-ink"
                style={{ fontSize: 'clamp(36px, 7vw, 60px)' }}
              >
                Course work, accounted for.
              </h1>
              <p className="mt-6 max-w-prose text-lg leading-relaxed text-muted">
                Students track assignments per course and acknowledge OneDrive uploads for
                themselves or their group. Professors see every acknowledgement as it happens.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                {authed ? (
                  <Link to={home} className={buttonClass('primary', 'lg')}>
                    Open your overview
                  </Link>
                ) : (
                  <>
                    <Link to={paths.register} className={buttonClass('primary', 'lg')}>
                      Create student account
                    </Link>
                    <Link to={paths.login} className={buttonClass('secondary', 'lg')}>
                      Sign in
                    </Link>
                  </>
                )}
              </div>
            </div>

            <div className="lg:col-span-7">
              <figure className="rounded-lg border border-border bg-surface p-2">
                <img
                  src="/screenshot-student-overview.png"
                  width={1280}
                  height={900}
                  alt="Student courses in Joineazy Assignment Desk: enrolled course cards with progress bars, group badges and pending counts."
                  className="h-auto w-full rounded-sm border border-border"
                  decoding="async"
                />
                <figcaption className="px-2 pb-1 pt-3 text-sm text-muted">
                  Student courses with demo data.
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section aria-labelledby="steps-heading" className="border-b border-border">
          <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-24">
            <h2
              id="steps-heading"
              className="font-display text-3xl font-medium text-ink sm:text-4xl"
            >
              How a week runs
            </h2>
            <ol className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-12">
              {STEPS.map((step) => (
                <li key={step.title} className="border-t border-border pt-4">
                  <h3 className="text-lg font-semibold text-ink">{step.title}</h3>
                  <p className="mt-2 max-w-prose text-muted">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>

      <footer className="bg-canvas">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-4 py-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>Joineazy Assignment Desk. Demo accounts are listed in the README.</p>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link
              to={paths.login}
              className="rounded-sm underline-offset-4 hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              Student sign in
            </Link>
            <Link
              to={paths.login}
              className="rounded-sm underline-offset-4 hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              Professor sign in
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
