import { cn } from '../../lib/cn';
import { Button } from './Button';

export interface PaginationProps {
  page: number;
  totalPages: number;
  total: number;
  limit: number;
  onPageChange: (page: number) => void;
  className?: string;
}

export function Pagination({
  page,
  totalPages,
  total,
  limit,
  onPageChange,
  className,
}: PaginationProps) {
  if (total === 0) return null;
  const lastPage = Math.max(1, totalPages);
  const from = (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  const inRange = from <= to && from <= total;
  return (
    <div
      className={cn(
        'flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <p className="text-sm text-muted tabular">
        {inRange ? `Showing ${from} to ${to} of ${total}` : `Page ${page} of ${lastPage}`}
      </p>
      <div className="flex items-center gap-3">
        <Button
          variant="secondary"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
        >
          Previous
        </Button>
        <span className="text-sm text-muted tabular">
          Page {page} of {lastPage}
        </span>
        <Button
          variant="secondary"
          disabled={page >= lastPage}
          onClick={() => onPageChange(Math.min(lastPage, page + 1))}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
