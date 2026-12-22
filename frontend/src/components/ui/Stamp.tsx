import { cn } from '../../lib/cn';
import { formatDate } from '../../lib/format';
import type { Timeliness } from '../../lib/types';

export interface StampProps {
  confirmedAt: string;
  timeliness: Timeliness;
  /** Play the one-time entry animation; only true right after a successful confirm. */
  animate?: boolean;
  className?: string;
}

/**
 * The examiner's stamp: a circular double ring in blue ink (warning ink for
 * late work). It replaces the confirm zone once a student has submitted.
 */
export function Stamp({ confirmedAt, timeliness, animate = false, className }: StampProps) {
  const late = timeliness === 'late';
  const dateLabel = formatDate(confirmedAt);
  const spoken = `${late ? 'Submitted late' : 'Submitted'} on ${dateLabel}`;
  return (
    <div
      role="img"
      aria-label={spoken}
      className={cn(
        'stamp-ring stamp flex shrink-0 items-center justify-center rounded-full border-2 p-1',
        late ? 'border-warning-text text-warning-text' : 'border-primary text-primary',
        animate && 'stamp-enter',
        className,
      )}
    >
      <div className="flex h-full w-full flex-col items-center justify-center rounded-full border border-current px-1 text-center">
        <span
          className="text-xs font-semibold leading-none"
          style={{ letterSpacing: '0.12em' }}
          aria-hidden="true"
        >
          SUBMITTED
        </span>
        <span aria-hidden="true" className="mt-1 font-display text-sm font-medium leading-tight">
          {dateLabel}
        </span>
        {late ? (
          <span aria-hidden="true" className="mt-1 text-xs font-medium leading-tight">
            Late submission
          </span>
        ) : null}
      </div>
    </div>
  );
}
