import { cn } from '../../lib/cn';

/** A static placeholder block; no shimmer or pulsing, so loading feels quiet. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('rounded-sm bg-inset', className)} />;
}

export interface SkeletonRowsProps {
  rows?: number;
  label?: string;
  className?: string;
}

/** Layout-matched placeholder rows inside one surface panel. */
export function SkeletonRows({ rows = 4, label = 'Loading', className }: SkeletonRowsProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className={cn('rounded-lg border border-border bg-surface', className)}
    >
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className={cn(
            'flex items-center gap-4 p-4',
            index > 0 && 'border-t border-border',
            index === 0 && 'rounded-t-lg',
            index === rows - 1 && 'rounded-b-lg',
          )}
        >
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="h-4 w-1/5" />
          <Skeleton className="h-4 w-1/6" />
          <Skeleton className="ml-auto h-6 w-16 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** Layout-matched placeholder for the professor tables. */
export function SkeletonTable({ rows = 6, label = 'Loading table', className }: SkeletonRowsProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className={cn('overflow-hidden rounded-lg border border-border bg-surface', className)}
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="flex gap-4 bg-inset p-4">
        <Skeleton className="h-4 w-1/4" />
        <Skeleton className="h-4 w-1/6" />
        <Skeleton className="h-4 w-1/6" />
        <Skeleton className="h-4 w-1/6" />
        <Skeleton className="ml-auto h-4 w-16" />
      </div>
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="flex items-center gap-4 border-t border-border p-4"
        >
          <Skeleton className="h-4 w-1/4" />
          <Skeleton className="h-4 w-1/6" />
          <Skeleton className="h-4 w-1/6" />
          <Skeleton className="h-4 w-1/6" />
          <Skeleton className="ml-auto h-6 w-16 rounded-full" />
        </div>
      ))}
    </div>
  );
}
