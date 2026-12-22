import type { ComponentPropsWithRef } from 'react';
import { cn } from '../../lib/cn';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

const base =
  'action-link touch-target relative inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium no-underline transition-colors duration-120 ease-standard select-none hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface active:translate-y-px motion-reduce:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:active:translate-y-0';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-active',
  secondary: 'border border-border-strong bg-surface text-ink hover:bg-inset active:bg-inset',
  ghost: 'bg-transparent text-primary hover:bg-primary-tint active:bg-primary-tint',
  danger: 'bg-danger-solid text-on-danger hover:bg-danger-hover active:bg-danger-hover',
  'danger-ghost': 'bg-transparent text-danger-text hover:bg-danger-tint active:bg-danger-tint',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-sm',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-6 text-base',
};

/** Class names for a button-styled element, such as a react-router Link. */
export function buttonClass(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className?: string,
): string {
  return cn(base, variants[variant], sizes[size], className);
}

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  loadingLabel?: string;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  loadingLabel,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClass(variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && loadingLabel ? (
        <>
          <Spinner />
          {loadingLabel}
        </>
      ) : (
        <>
          <span
            className={cn('inline-flex items-center justify-center gap-2', loading && 'invisible')}
          >
            {children}
          </span>
          {loading ? <Spinner className="absolute" /> : null}
        </>
      )}
    </button>
  );
}
