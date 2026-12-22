import { ChevronDown } from 'lucide-react';
import type { ComponentPropsWithRef, ReactNode } from 'react';
import { cn } from '../../lib/cn';

export const inputClass =
  'h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-base text-ink transition-colors duration-120 placeholder:text-subtle hover:border-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:bg-inset disabled:text-subtle aria-[invalid=true]:border-danger-text';

function describedBy(
  id: string,
  error: string | undefined,
  helper: ReactNode,
  extra: string | undefined,
): string | undefined {
  const ids: string[] = [];
  if (!error && helper !== undefined && helper !== null && helper !== '') ids.push(`${id}-helper`);
  if (error) ids.push(`${id}-error`);
  if (extra) ids.push(extra);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

interface FieldShellProps {
  id: string;
  label: ReactNode;
  helper?: ReactNode;
  error?: string;
  labelAside?: ReactNode;
  hideLabel?: boolean;
  className?: string;
  children: ReactNode;
}

export function FieldShell({
  id,
  label,
  helper,
  error,
  labelAside,
  hideLabel = false,
  className,
  children,
}: FieldShellProps) {
  const showHelper = helper !== undefined && helper !== null && helper !== '' && !error;
  return (
    <div className={cn('flex min-w-0 flex-col gap-2', className)}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className={cn('text-sm font-medium text-ink', hideLabel && 'sr-only')}>
          {label}
        </label>
        {labelAside ? <span className="text-xs text-subtle tabular">{labelAside}</span> : null}
      </div>
      {children}
      {showHelper ? (
        <p id={`${id}-helper`} className="text-sm text-muted">
          {helper}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-sm font-medium text-danger-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type InputRest = Omit<ComponentPropsWithRef<'input'>, 'id' | 'aria-invalid' | 'aria-describedby'>;

export interface TextFieldProps extends InputRest {
  id: string;
  label: ReactNode;
  helper?: ReactNode;
  error?: string;
  labelAside?: ReactNode;
  hideLabel?: boolean;
  containerClassName?: string;
  /** Extra ids (space separated) referenced by aria-describedby. */
  describedByExtra?: string;
  /** A control placed inside the field on the right, such as a show password toggle. */
  trailing?: ReactNode;
}

export function TextField({
  id,
  label,
  helper,
  error,
  labelAside,
  hideLabel,
  containerClassName,
  describedByExtra,
  trailing,
  className,
  ...rest
}: TextFieldProps) {
  const input = (
    <input
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(id, error, helper, describedByExtra)}
      className={cn(inputClass, trailing && 'pr-12', className)}
      {...rest}
    />
  );
  return (
    <FieldShell
      id={id}
      label={label}
      helper={helper}
      error={error}
      labelAside={labelAside}
      hideLabel={hideLabel}
      className={containerClassName}
    >
      {trailing ? (
        <div className="relative">
          {input}
          <div className="absolute right-1 top-1/2 -translate-y-1/2">{trailing}</div>
        </div>
      ) : (
        input
      )}
    </FieldShell>
  );
}

type TextareaRest = Omit<
  ComponentPropsWithRef<'textarea'>,
  'id' | 'aria-invalid' | 'aria-describedby'
>;

export interface TextareaProps extends TextareaRest {
  id: string;
  label: ReactNode;
  helper?: ReactNode;
  error?: string;
  labelAside?: ReactNode;
  containerClassName?: string;
}

export function Textarea({
  id,
  label,
  helper,
  error,
  labelAside,
  containerClassName,
  className,
  rows = 5,
  ...rest
}: TextareaProps) {
  return (
    <FieldShell
      id={id}
      label={label}
      helper={helper}
      error={error}
      labelAside={labelAside}
      className={containerClassName}
    >
      <textarea
        id={id}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, helper, undefined)}
        className={cn(inputClass, 'h-auto min-h-32 resize-y py-3 leading-relaxed', className)}
        {...rest}
      />
    </FieldShell>
  );
}

type SelectRest = Omit<ComponentPropsWithRef<'select'>, 'id' | 'aria-invalid' | 'aria-describedby'>;

export interface SelectProps extends SelectRest {
  id: string;
  label: ReactNode;
  helper?: ReactNode;
  error?: string;
  hideLabel?: boolean;
  containerClassName?: string;
  children: ReactNode;
}

export function Select({
  id,
  label,
  helper,
  error,
  hideLabel,
  containerClassName,
  className,
  children,
  ...rest
}: SelectProps) {
  return (
    <FieldShell
      id={id}
      label={label}
      helper={helper}
      error={error}
      hideLabel={hideLabel}
      className={containerClassName}
    >
      <div className="relative">
        <select
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, helper, undefined)}
          className={cn(inputClass, 'cursor-pointer appearance-none pr-10', className)}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          strokeWidth={1.5}
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
        />
      </div>
    </FieldShell>
  );
}

export interface CheckboxProps {
  id: string;
  name?: string;
  value?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
  /** Extra ids (space separated) referenced by aria-describedby. */
  describedBy?: string;
  invalid?: boolean;
}

export function Checkbox({
  id,
  name,
  value,
  checked,
  onChange,
  label,
  description,
  disabled = false,
  className,
  describedBy,
  invalid = false,
}: CheckboxProps) {
  const descriptionId = description ? `${id}-description` : undefined;
  const describedByIds = [descriptionId, describedBy].filter(Boolean).join(' ') || undefined;
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex min-h-11 items-start gap-3 py-3 text-sm',
        disabled ? 'cursor-not-allowed text-subtle' : 'cursor-pointer text-ink',
        className,
      )}
    >
      <input
        id={id}
        name={name}
        value={value}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-describedby={describedByIds}
        aria-invalid={invalid || undefined}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 h-5 w-5 shrink-0 cursor-pointer rounded-sm border-border-strong accent-primary disabled:cursor-not-allowed"
      />
      <span className="min-w-0 flex-1">
        <span className={cn('block font-medium', disabled && 'text-muted')}>{label}</span>
        {description ? (
          <span id={descriptionId} className="mt-1 block text-sm text-muted">
            {description}
          </span>
        ) : null}
      </span>
    </label>
  );
}

export interface RadioCardProps {
  id: string;
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  title: string;
  description: string;
  disabled?: boolean;
}

export function RadioCard({
  id,
  name,
  value,
  checked,
  onChange,
  title,
  description,
  disabled = false,
}: RadioCardProps) {
  const descriptionId = `${id}-description`;
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-md border p-4 transition-colors duration-120 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-surface',
        checked
          ? 'border-primary bg-primary-tint'
          : 'border-border-strong bg-surface hover:bg-inset',
        disabled && 'cursor-not-allowed opacity-60',
      )}
    >
      <input
        id={id}
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        aria-describedby={descriptionId}
        onChange={() => onChange(value)}
        className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-primary"
      />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-ink">{title}</span>
        <span id={descriptionId} className="mt-1 block text-sm text-muted">
          {description}
        </span>
      </span>
    </label>
  );
}
