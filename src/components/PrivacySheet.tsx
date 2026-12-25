import { useEffect, useRef } from 'react';
import { Shield, Trash2, X } from 'lucide-react';

interface PrivacySheetProps {
  open: boolean;
  hasPlan: boolean;
  onClose: () => void;
  onRequestDeletePlan: () => void;
}

export function PrivacySheet({
  open,
  hasPlan,
  onClose,
  onRequestDeletePlan,
}: PrivacySheetProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-sheet-title"
        className="ios-glass-elevated animate-sheet-enter max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-[28px] p-5 sm:p-6"
        style={{ color: 'var(--ink)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
              aria-hidden="true"
            >
              <Shield className="h-4 w-4" />
            </span>
            <h2
              id="privacy-sheet-title"
              className="font-display text-xl font-bold tracking-tight"
            >
              Privacy &amp; security
            </h2>
          </div>

          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close privacy and security info"
            className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
            style={{
              backgroundColor: 'var(--surface-subtle)',
              color: 'var(--ink)',
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div
            className="divide-y rounded-[20px]"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--rule)',
              borderWidth: '1px',
              borderStyle: 'solid',
            }}
          >
            <section className="p-4" style={{ borderColor: 'var(--rule)' }}>
              <h3 className="text-sm font-semibold">Stored on this device</h3>
              <p className="mt-1 text-sm leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                Your study plan, topic notes, quiz scores, missed concepts, agent activity, and demo-guide state are saved only in this browser&apos;s local storage under <span className="font-mono text-xs">exam-planner-agent:v1</span>. No API keys, tokens, or personal details are stored.
              </p>
            </section>

            <section className="p-4" style={{ borderColor: 'var(--rule)' }}>
              <h3 className="text-sm font-semibold">Sent for AI notes and quizzes</h3>
              <p className="mt-1 text-sm leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                When generating a plan or topic content, the app sends only what is needed to its own server: subject name, syllabus text, topic title and unit, plus missed concepts and previous questions for retakes. No names, phone numbers, marks, or device identifiers are sent.
              </p>
            </section>

            <section className="p-4" style={{ borderColor: 'var(--rule)' }}>
              <h3 className="text-sm font-semibold">Optional Google Drive access</h3>
              <p className="mt-1 text-sm leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                You can optionally sign in with Google to import syllabus documents, back up or restore study plans, and export notes directly to your Google Drive. Your Google access token stays only in memory while the tab is open and is never written to local storage. Overwriting or deleting a file in Drive always asks for your confirmation first.
              </p>
            </section>

            <section className="p-4" style={{ borderColor: 'var(--rule)' }}>
              <h3 className="text-sm font-semibold">No ads or tracking</h3>
              <p className="mt-1 text-sm leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                This app has no ads, no analytics, no tracking cookies, and loads no external fonts. AI output, syllabus text, and Drive file names are rendered strictly as plain text.
              </p>
            </section>

            <section className="p-4" style={{ borderColor: 'var(--rule)' }}>
              <h3 className="text-sm font-semibold">Honest limits</h3>
              <p className="mt-1 text-sm leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                This is a personal study tool, not a proctored or secure exam system. Quiz answers are stored on your device so scoring works in code without a server round-trip.
              </p>
            </section>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-between">
            <button
              type="button"
              disabled={!hasPlan}
              onClick={() => {
                onClose();
                onRequestDeletePlan();
              }}
              className="pressable inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-45"
              style={{
                borderColor: 'var(--weak-border)',
                backgroundColor: 'var(--weak-soft)',
                color: 'var(--weak)',
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>{hasPlan ? 'Delete my saved plan' : 'No saved plan to delete'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="pressable min-h-[44px] rounded-full px-6 py-2.5 text-sm font-semibold text-white"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
