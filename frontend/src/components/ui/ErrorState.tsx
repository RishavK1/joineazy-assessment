import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { Button } from './Button';

export interface ErrorStateProps {
  title?: string;
  description?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  secondary?: ReactNode;
  className?: string;
}

export function ErrorState({
  title = 'Something went wrong on this page.',
  description = 'Check your connection and try again.',
  onRetry,
  retryLabel = 'Try again',
  secondary,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn('rounded-lg border border-border bg-surface p-6 sm:p-8', className)}
    >
      <h2 className="font-display text-2xl font-medium text-ink">{title}</h2>
      <p className="mt-2 max-w-prose text-muted">{description}</p>
      {onRetry || secondary ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {onRetry ? (
            <Button variant="primary" onClick={onRetry}>
              {retryLabel}
            </Button>
          ) : null}
          {secondary}
        </div>
      ) : null}
    </div>
  );
}
