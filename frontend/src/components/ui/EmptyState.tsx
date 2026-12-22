import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export interface EmptyStateProps {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** A calm panel that says what is missing and what to do next. Text stays left aligned. */
export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('rounded-lg border border-border bg-surface p-6 sm:p-8', className)}>
      <h2 className="font-display text-2xl font-medium text-ink">{title}</h2>
      {description ? <p className="mt-2 max-w-prose text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
