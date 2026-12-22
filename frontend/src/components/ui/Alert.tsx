import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export type AlertTone = 'info' | 'success' | 'warning' | 'danger';

const tones: Record<AlertTone, { container: string; icon: typeof Info }> = {
  info: { container: 'border-border-strong/50 bg-inset text-ink', icon: Info },
  success: {
    container: 'border-success-text/30 bg-success-tint text-success-text',
    icon: CircleCheck,
  },
  warning: {
    container: 'border-warning-text/30 bg-warning-tint text-warning-text',
    icon: TriangleAlert,
  },
  danger: { container: 'border-danger-text/30 bg-danger-tint text-danger-text', icon: CircleAlert },
};

export interface AlertProps {
  tone?: AlertTone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
  id?: string;
}

export function Alert({ tone = 'info', title, children, action, className, id }: AlertProps) {
  const { container, icon: Icon } = tones[tone];
  return (
    <div
      id={id}
      role={tone === 'danger' ? 'alert' : undefined}
      className={cn('flex items-start gap-3 rounded-md border p-3 text-sm', container, className)}
    >
      <Icon aria-hidden="true" strokeWidth={1.5} className="mt-1 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn(title && 'mt-1', 'break-words')}>{children}</div> : null}
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  );
}
