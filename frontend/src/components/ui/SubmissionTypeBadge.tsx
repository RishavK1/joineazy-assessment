import { User, Users } from 'lucide-react';
import { cn } from '../../lib/cn';
import type { SubmissionType } from '../../lib/types';

export interface SubmissionTypeBadgeProps {
  type: SubmissionType;
  className?: string;
}

/** Individual or group submission marker, paired with an icon so it never relies on colour. */
export function SubmissionTypeBadge({ type, className }: SubmissionTypeBadgeProps) {
  const Icon = type === 'group' ? Users : User;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border-strong/40 bg-inset px-2 py-1 text-xs font-medium leading-none text-muted',
        className,
      )}
    >
      <Icon aria-hidden="true" strokeWidth={1.5} className="h-3.5 w-3.5 shrink-0" />
      {type === 'group' ? 'Group' : 'Individual'}
    </span>
  );
}
