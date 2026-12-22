import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useRef, type ReactNode, type RefObject } from 'react';
import { cn } from '../../lib/cn';
import { Alert } from './Alert';
import { Button } from './Button';
import { IconButton } from './IconButton';

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  /** While false, Escape and outside clicks are ignored and the close control is hidden. */
  dismissible?: boolean;
  size?: 'md' | 'lg';
  initialFocusRef?: RefObject<HTMLElement | null>;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  dismissible = true,
  size = 'md',
  initialFocusRef,
}: DialogProps) {
  const requestChange = (next: boolean): void => {
    if (!next && !dismissible) return;
    onOpenChange(next);
  };

  // Remember what had focus before the dialog opened so focus returns there on
  // close even when the dialog is controlled by state instead of a Radix Trigger.
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current && typeof document !== 'undefined') {
    const active = document.activeElement;
    previouslyFocused.current =
      active instanceof HTMLElement && active !== document.body ? active : null;
  }
  wasOpen.current = open;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={requestChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="dialog-overlay fixed inset-0 z-30 bg-ink/45" />
        <DialogPrimitive.Content
          className={cn(
            'dialog-content fixed left-1/2 top-1/2 z-40 max-h-[90dvh] w-[calc(100%-32px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-border bg-surface p-6 shadow-dialog focus:outline-none',
            size === 'lg' ? 'max-w-2xl' : 'max-w-md',
          )}
          {...(!description ? { 'aria-describedby': undefined } : {})}
          onEscapeKeyDown={(event) => {
            if (!dismissible) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (!dismissible) event.preventDefault();
          }}
          onOpenAutoFocus={(event) => {
            if (initialFocusRef?.current) {
              event.preventDefault();
              initialFocusRef.current.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            const target = previouslyFocused.current;
            if (target && target.isConnected) {
              event.preventDefault();
              target.focus();
            }
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <DialogPrimitive.Title className="font-display text-2xl font-medium text-ink">
              {title}
            </DialogPrimitive.Title>
            {dismissible ? (
              <IconButton
                label="Close dialog"
                className="-mr-2 -mt-2"
                onClick={() => onOpenChange(false)}
              >
                <X aria-hidden="true" strokeWidth={1.5} className="h-5 w-5" />
              </IconButton>
            ) : null}
          </div>
          {description ? (
            <DialogPrimitive.Description className="mt-2 text-sm text-muted">
              {description}
            </DialogPrimitive.Description>
          ) : null}
          {children ? <div className="mt-4">{children}</div> : null}
          {footer ? <div className="mt-6">{footer}</div> : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  loadingLabel?: string;
  loading?: boolean;
  destructive?: boolean;
  error?: string | null;
  onConfirm: () => void;
}

/**
 * A dialog for one consequential decision. DOM order puts the safe action first
 * so initial focus lands on it; while loading, both actions are disabled and
 * Escape and outside clicks are ignored.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  loadingLabel,
  loading = false,
  destructive = false,
  error,
  onConfirm,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      dismissible={!loading}
      initialFocusRef={cancelRef}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            ref={cancelRef}
            variant="secondary"
            size="lg"
            className="w-full sm:w-auto"
            disabled={loading}
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? 'danger' : 'primary'}
            size="lg"
            className="w-full sm:w-auto"
            loading={loading}
            loadingLabel={loadingLabel}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Dialog>
  );
}
