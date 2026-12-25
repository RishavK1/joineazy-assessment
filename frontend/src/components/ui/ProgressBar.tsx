import { cn } from '../../lib/cn';

export interface ProgressBarProps {
  /** Percentage from 0 to 100. */
  value: number;
  /** Accessible name; include the underlying counts, for example "9 of 12 confirmed". */
  label: string;
  className?: string;
}

/** A plain linear completion bar: primary fill on an inset track. */
export function ProgressBar({ value, label, className }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const rounded = Math.round(clamped);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={rounded}
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-inset', className)}
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
