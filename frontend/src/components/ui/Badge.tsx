import { Check, Circle, CircleDashed, CircleSlash, Clock, Lock, TriangleAlert } from 'lucide-react';
import { cn } from '../../lib/cn';

export type StatusKind =
  | 'submitted'
  | 'submitted_late'
  | 'pending'
  | 'overdue'
  | 'active'
  | 'closed'
  | 'complete'
  | 'in_progress'
  | 'not_started'
  | 'no_assignments'
  | 'none'
  | 'confirmed'
  | 'confirmed_late'
  | 'late';

type Tone = 'success' | 'warning' | 'danger' | 'primary' | 'neutral';

interface StatusDefinition {
  label: string;
  tone: Tone;
  icon: typeof Check;
}

const definitions: Record<StatusKind, StatusDefinition> = {
  submitted: { label: 'Submitted', tone: 'success', icon: Check },
  submitted_late: { label: 'Submitted late', tone: 'warning', icon: Clock },
  pending: { label: 'Pending', tone: 'neutral', icon: Clock },
  overdue: { label: 'Overdue', tone: 'danger', icon: TriangleAlert },
  active: { label: 'Active', tone: 'primary', icon: Clock },
  closed: { label: 'Closed', tone: 'neutral', icon: Lock },
  complete: { label: 'Complete', tone: 'success', icon: Check },
  in_progress: { label: 'In progress', tone: 'primary', icon: CircleDashed },
  not_started: { label: 'Not started', tone: 'neutral', icon: Circle },
  no_assignments: { label: 'No assignments', tone: 'neutral', icon: CircleSlash },
  none: { label: 'No eligible members', tone: 'neutral', icon: CircleSlash },
  confirmed: { label: 'Confirmed', tone: 'success', icon: Check },
  confirmed_late: { label: 'Confirmed late', tone: 'warning', icon: Clock },
  late: { label: 'Late', tone: 'warning', icon: Clock },
};

const tones: Record<Tone, string> = {
  success: 'border-success-text/30 bg-success-tint text-success-text',
  warning: 'border-warning-text/30 bg-warning-tint text-warning-text',
  danger: 'border-danger-text/30 bg-danger-tint text-danger-text',
  primary: 'border-primary/30 bg-primary-tint text-primary',
  neutral: 'border-border-strong/40 bg-inset text-muted',
};

export interface StatusBadgeProps {
  kind: StatusKind;
  /** Overrides the default label while keeping the icon and tone. */
  label?: string;
  /** Plays a short pop when a status changes after an acknowledgement. */
  animate?: boolean;
  className?: string;
}

/** A status always pairs an icon with text so colour is never the only signal. */
export function StatusBadge({ kind, label, animate = false, className }: StatusBadgeProps) {
  const definition = definitions[kind];
  const Icon = definition.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-2 py-1 text-xs font-medium leading-none',
        tones[definition.tone],
        animate && 'status-pop',
        className,
      )}
    >
      <Icon aria-hidden="true" strokeWidth={1.5} className="h-4 w-4 shrink-0" />
      {label ?? definition.label}
    </span>
  );
}
