import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { SkipLink } from './SkipLink';
import { cn } from '../../lib/cn';

/**
 * Bounded auth forms, with extra room for paired registration fields.
 * Short viewports scroll naturally rather than clipping a centered panel.
 */
export function AuthLayout({
  children,
  registration = false,
}: {
  children: ReactNode;
  registration?: boolean;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <SkipLink />
      <div
        className={cn(
          'mx-auto flex w-full flex-1 flex-col justify-center px-4 py-6 sm:py-8',
          registration ? 'max-w-[640px]' : 'max-w-[448px]',
        )}
      >
        <Link
          to="/"
          className="mb-4 inline-flex w-fit items-baseline gap-2 self-start rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          <span className="font-display text-xl font-medium text-ink">Joineazy</span>
          <span className="text-xs font-medium text-muted">Assignment desk</span>
        </Link>
        <main
          id="main"
          tabIndex={-1}
          className="focus:outline-none sm:rounded-lg sm:border sm:border-border sm:bg-surface sm:p-6"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
