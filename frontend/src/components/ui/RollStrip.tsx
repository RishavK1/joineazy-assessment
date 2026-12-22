import { cn } from '../../lib/cn';
import type { Timeliness } from '../../lib/types';

export interface RollMember {
  id: string;
  fullName: string;
  isYou?: boolean;
  confirmed: boolean;
  timeliness?: Timeliness | null;
}

export interface RollStripProps {
  members: RollMember[];
  /** Confirmed members beyond this count collapse into a "+N" marker. */
  max?: number;
  size?: 'md' | 'sm';
  className?: string;
}

function segmentClass(confirmed: boolean, timeliness: Timeliness | null | undefined): string {
  if (!confirmed) return 'border-border-strong bg-inset';
  if (timeliness === 'late') return 'border-warning-text bg-warning-text';
  return 'border-primary bg-primary';
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export function rollSummary(members: RollMember[]): string {
  const confirmed = members.filter((member) => member.confirmed);
  const pending = members.filter((member) => !member.confirmed);
  const parts = [`${confirmed.length} of ${members.length} confirmed.`];
  if (confirmed.length > 0) {
    const late = confirmed.filter((member) => member.timeliness === 'late');
    const onTime = confirmed.filter((member) => member.timeliness !== 'late');
    const details: string[] = [];
    if (onTime.length > 0) details.push(`${joinNames(onTime.map((m) => m.fullName))} confirmed`);
    if (late.length > 0) details.push(`${joinNames(late.map((m) => m.fullName))} confirmed late`);
    parts.push(`${details.join('; ')}.`);
  }
  if (pending.length > 0) parts.push(`${joinNames(pending.map((m) => m.fullName))} pending.`);
  return parts.join(' ');
}

/**
 * One segment per eligible group member: primary for on-time confirmations,
 * warning for late ones and an inset outline while pending. Never colour alone:
 * the strip carries a full text alternative and sits beside visible counts.
 */
export function RollStrip({ members, max = 10, size = 'md', className }: RollStripProps) {
  const visible = members.slice(0, max);
  const overflow = members.length - visible.length;
  return (
    <div
      role="img"
      aria-label={rollSummary(members)}
      className={cn('flex flex-wrap items-center gap-1', className)}
    >
      {visible.map((member) => (
        <span
          key={member.id}
          aria-hidden="true"
          className={cn(
            'w-2 rounded-sm border',
            size === 'sm' ? 'h-3' : 'h-4',
            segmentClass(member.confirmed, member.timeliness),
          )}
        />
      ))}
      {overflow > 0 ? (
        <span aria-hidden="true" className="ml-1 text-xs font-medium text-muted tabular">
          +{overflow}
        </span>
      ) : null}
    </div>
  );
}

export interface RollCountStripProps {
  confirmed: number;
  expected: number;
  max?: number;
  size?: 'md' | 'sm';
  className?: string;
}

/** The roll strip when only counts are known (student overview list). */
export function RollCountStrip({
  confirmed,
  expected,
  max = 10,
  size = 'md',
  className,
}: RollCountStripProps) {
  const total = Math.max(0, expected);
  const done = Math.max(0, Math.min(total, confirmed));
  const segments = Array.from({ length: Math.min(total, max) }, (_, index) => index < done);
  const overflow = total - segments.length;
  return (
    <div
      role="img"
      aria-label={`${done} of ${total} in your group confirmed`}
      className={cn('flex flex-wrap items-center gap-1', className)}
    >
      {segments.map((filled, index) => (
        <span
          key={index}
          aria-hidden="true"
          className={cn(
            'w-2 rounded-sm border',
            size === 'sm' ? 'h-3' : 'h-4',
            filled ? 'border-primary bg-primary' : 'border-border-strong bg-inset',
          )}
        />
      ))}
      {overflow > 0 ? (
        <span aria-hidden="true" className="ml-1 text-xs font-medium text-muted tabular">
          +{overflow}
        </span>
      ) : null}
    </div>
  );
}
