import { X } from 'lucide-react';
import type { ToastMessage } from '../types';

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
  hasBottomBar?: boolean;
}

export function ToastStack({ toasts, onDismiss, hasBottomBar = false }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className={`pointer-events-none fixed inset-x-0 z-50 flex flex-col items-center gap-2 px-4 sm:items-end sm:px-6 ${
        hasBottomBar ? 'bottom-24' : 'bottom-5'
      }`}
    >
      {toasts.map((toast) => {
        const labelText =
          toast.tone === 'success'
            ? 'Done'
            : toast.tone === 'warning'
              ? 'Notice'
              : 'Updated';

        const labelColor =
          toast.tone === 'success'
            ? 'var(--strong)'
            : toast.tone === 'warning'
              ? 'var(--weak)'
              : 'var(--accent-text)';

        return (
          <div
            key={toast.id}
            role="status"
            className="ios-glass-elevated animate-toast-enter pointer-events-auto flex w-full max-w-sm items-center justify-between gap-3 rounded-full py-2 pl-4 pr-2"
            style={{ color: 'var(--ink)' }}
          >
            <div className="min-w-0 text-sm">
              <span className="mr-1.5 font-semibold" style={{ color: labelColor }}>
                {labelText}:
              </span>
              <span className="break-words">{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss message"
              className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
              style={{ color: 'var(--ink-muted)' }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
