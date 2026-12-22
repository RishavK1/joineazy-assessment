import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Right-aligned meta text beside the title, for example "3 of 5 submitted". */
  aside?: ReactNode;
  className?: string;
  titleId?: string;
}

export function PageHeader({
  title,
  subtitle,
  actions,
  aside,
  className,
  titleId,
}: PageHeaderProps) {
  return (
    <div
      className={cn('flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between', className)}
    >
      <div className="min-w-0">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:gap-4">
          <h1
            id={titleId}
            className="break-words font-display text-3xl font-medium text-ink sm:text-4xl"
          >
            {title}
          </h1>
          {aside ? <p className="text-sm text-muted tabular">{aside}</p> : null}
        </div>
        {subtitle ? (
          <div className="mt-2 max-w-prose text-sm leading-relaxed text-muted">{subtitle}</div>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div> : null}
    </div>
  );
}
