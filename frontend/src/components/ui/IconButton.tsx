import type { ComponentPropsWithRef } from 'react';
import { cn } from '../../lib/cn';
import type { ButtonVariant } from './Button';

const base =
  'touch-target inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition-colors duration-120 ease-standard focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface active:translate-y-px motion-reduce:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60';

const variants: Record<'ghost' | 'secondary' | 'danger-ghost', string> = {
  ghost: 'bg-transparent text-muted hover:bg-inset hover:text-ink',
  secondary: 'border border-border-strong bg-surface text-ink hover:bg-inset',
  'danger-ghost': 'bg-transparent text-danger-text hover:bg-danger-tint',
};

export interface IconButtonProps extends Omit<ComponentPropsWithRef<'button'>, 'aria-label'> {
  /** Accessible name; also used as the native tooltip. */
  label: string;
  variant?: Extract<ButtonVariant, 'ghost' | 'secondary' | 'danger-ghost'>;
  /** Overrides the tooltip text when it should differ from the accessible name. */
  tooltip?: string;
}

export function IconButton({
  label,
  tooltip,
  variant = 'ghost',
  className,
  children,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={tooltip ?? label}
      className={cn(base, variants[variant], className)}
      {...rest}
    >
      {children}
    </button>
  );
}
