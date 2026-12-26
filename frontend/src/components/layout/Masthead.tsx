import { LogOut } from 'lucide-react';
import { flushSync } from 'react-dom';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../lib/cn';

interface NavItem {
  to: string;
  label: string;
  end?: boolean;
}

const studentNav: NavItem[] = [
  { to: '/app', label: 'Courses', end: true },
  { to: '/app/group', label: 'My groups' },
];

const professorNav: NavItem[] = [
  { to: '/professor', label: 'Overview', end: true },
  { to: '/professor/assignments', label: 'Assignments' },
  { to: '/professor/groups', label: 'Groups' },
  { to: '/professor/students', label: 'Students' },
];

function Wordmark() {
  return (
    <Link
      to="/"
      className="action-link flex shrink-0 items-baseline gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <span className="font-display text-xl font-medium text-ink">Joineazy</span>
      <span className="hidden text-xs font-medium text-muted xl:inline">Assignment desk</span>
    </Link>
  );
}

function DesktopNavLink({ item }: { item: NavItem }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        cn(
          'action-link flex h-9 items-center rounded-md px-3 text-sm font-medium transition-colors duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
          isActive ? 'bg-primary-tint text-primary' : 'text-muted hover:bg-inset hover:text-ink',
        )
      }
    >
      {item.label}
    </NavLink>
  );
}

function MobileNavLink({ item }: { item: NavItem }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        cn(
          'action-link flex h-11 min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-md px-1 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
          item.to === '/professor/assignments' && 'flex-[1.4]',
          isActive ? 'bg-primary-tint text-primary' : 'text-muted hover:bg-inset hover:text-ink',
        )
      }
    >
      {item.label}
    </NavLink>
  );
}

/**
 * Authenticated masthead: 56px, surface with a bottom hairline, sticky on
 * desktop only. Under 640px it becomes two rows, wordmark and sign out above
 * a row of text links, with no menu to open.
 */
export function Masthead() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;
  const items = user.role === 'professor' ? professorNav : studentNav;

  const handleSignOut = (): void => {
    // Flush the anonymous auth state before navigating so RequireAuth can't
    // race in and attach the previous page as a post-login `next` path.
    flushSync(() => signOut());
    navigate('/login', { replace: true });
  };

  return (
    <header className="border-b border-border bg-surface md:sticky md:top-0 md:z-10">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <div className="flex h-14 items-center justify-between gap-4 sm:gap-8">
          <div className="flex min-w-0 items-center gap-8">
            <Wordmark />
            <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
              {items.map((item) => (
                <DesktopNavLink key={item.to} item={item} />
              ))}
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="hidden max-w-48 truncate text-sm text-muted md:inline">
              {user.fullName}
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              className="touch-target hidden h-9 items-center gap-2 rounded-md px-3 text-sm font-medium text-primary transition-colors duration-120 hover:bg-primary-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:inline-flex"
            >
              <LogOut aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
              Sign out
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="touch-target inline-flex h-9 w-9 items-center justify-center rounded-md text-primary transition-colors duration-120 hover:bg-primary-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:hidden"
            >
              <LogOut aria-hidden="true" strokeWidth={1.5} className="h-5 w-5" />
            </button>
          </div>
        </div>
        <nav aria-label="Primary mobile" className="flex items-center gap-1 pb-3 lg:hidden">
          {items.map((item) => (
            <MobileNavLink key={item.to} item={item} />
          ))}
        </nav>
      </div>
    </header>
  );
}
