import { formatDateTimeFull, formatRelativeTime } from '../../lib/format';

export interface RelativeTimeProps {
  iso: string;
  /** Overrides the visible relative text. */
  children?: string;
  className?: string;
}

/** A <time> element with the relative span visible and the absolute datetime in title. */
export function RelativeTime({ iso, children, className }: RelativeTimeProps) {
  return (
    <time dateTime={iso} title={formatDateTimeFull(iso)} className={className}>
      {children ?? formatRelativeTime(iso)}
    </time>
  );
}
