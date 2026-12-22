import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { cn } from '../lib/cn';

export type ToastTone = 'success' | 'info' | 'danger';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  leaving: boolean;
}

interface ToastContextValue {
  notify: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const MAX_VISIBLE = 3;
const AUTO_DISMISS_MS = 6_000;
const EXIT_MS = 120;

const toneStyles: Record<ToastTone, string> = {
  success: 'border-success-text/30 bg-success-tint text-success-text',
  info: 'border-border-strong/50 bg-surface text-ink',
  danger: 'border-danger-text/30 bg-danger-tint text-danger-text',
};

const toneIcons: Record<ToastTone, typeof Info> = {
  success: CircleCheck,
  info: Info,
  danger: CircleAlert,
};

let nextId = 1;

/**
 * Toast provider: at most three visible, announced through a polite live region,
 * dismissible, and paused on hover or while focus is inside.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const removeTimers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const paused = useRef(false);
  const pending = useRef<ToastItem[]>([]);

  const clearTimer = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const finishRemove = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const pendingToast = pending.current.shift();
    if (!pendingToast || paused.current) {
      if (pendingToast) pending.current.unshift(pendingToast);
      return;
    }
    setToasts((current) => [...current, pendingToast].slice(-MAX_VISIBLE));
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      clearTimer(id);
      if (removeTimers.current.has(id)) return;
      setToasts((current) =>
        current.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast)),
      );
      const timer = setTimeout(() => {
        removeTimers.current.delete(id);
        finishRemove(id);
      }, EXIT_MS);
      removeTimers.current.set(id, timer);
    },
    [clearTimer, finishRemove],
  );

  const arm = useCallback(
    (id: number) => {
      clearTimer(id);
      if (paused.current) return;
      const timer = setTimeout(() => {
        timers.current.delete(id);
        dismiss(id);
      }, AUTO_DISMISS_MS);
      timers.current.set(id, timer);
    },
    [clearTimer, dismiss],
  );

  const notify = useCallback(
    (message: string, tone: ToastTone = 'success') => {
      const toast: ToastItem = { id: nextId++, message, tone, leaving: false };
      setToasts((current) => {
        if (current.length >= MAX_VISIBLE) {
          pending.current.push(toast);
          return current;
        }
        arm(toast.id);
        return [...current, toast];
      });
    },
    [arm],
  );

  const handlePause = useCallback(() => {
    paused.current = true;
    for (const id of timers.current.keys()) {
      const timer = timers.current.get(id);
      if (timer) clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const handleResume = useCallback(() => {
    paused.current = false;
    for (const toast of toasts) {
      if (!toast.leaving) arm(toast.id);
    }
  }, [arm, toasts]);

  useEffect(() => {
    const activeTimers = timers.current;
    const activeRemoveTimers = removeTimers.current;
    return () => {
      for (const timer of activeTimers.values()) clearTimeout(timer);
      for (const timer of activeRemoveTimers.values()) clearTimeout(timer);
    };
  }, []);

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-3 p-4 sm:items-end sm:p-6"
        onMouseEnter={handlePause}
        onMouseLeave={handleResume}
        onFocus={handlePause}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) handleResume();
        }}
      >
        {toasts.map((toast) => {
          const Icon = toneIcons[toast.tone];
          return (
            <div
              key={toast.id}
              role={toast.tone === 'danger' ? 'alert' : 'status'}
              className={cn(
                'toast-item pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border p-4 text-sm shadow-toast transition-opacity duration-120',
                toneStyles[toast.tone],
                toast.leaving && 'opacity-0',
              )}
            >
              <Icon aria-hidden="true" strokeWidth={1.5} className="mt-1 h-4 w-4 shrink-0" />
              <p className="min-w-0 flex-1 break-words font-medium">{toast.message}</p>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(toast.id)}
                className="-m-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm hover:bg-ink/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <X aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside ToastProvider.');
  return context;
}
