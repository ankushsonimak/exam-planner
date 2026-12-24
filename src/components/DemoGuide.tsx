import { Check, ChevronDown, ChevronUp, X } from 'lucide-react';
import type { DemoProgress } from '../types';

interface DemoGuideProps {
  demo: DemoProgress;
  onToggleCollapse: () => void;
  onDismiss: () => void;
}

const STEPS: Array<{
  key: keyof Pick<
    DemoProgress,
    'triedSample' | 'madePlan' | 'openedTopic' | 'finishedQuiz' | 'answeredAgent'
  >;
  label: string;
}> = [
  { key: 'triedSample', label: 'Try a sample' },
  { key: 'madePlan', label: 'Make my plan' },
  { key: 'openedTopic', label: 'Open a topic' },
  { key: 'finishedQuiz', label: 'Finish a quiz' },
  { key: 'answeredAgent', label: 'Answer the agent' },
];

export function DemoGuide({ demo, onToggleCollapse, onDismiss }: DemoGuideProps) {
  if (demo.dismissed) return null;

  const doneCount = STEPS.filter((s) => demo[s.key]).length;

  return (
    <aside aria-label="Demo guide" className="ios-card overflow-hidden px-4 py-1.5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!demo.collapsed}
          className="flex min-h-[44px] flex-1 items-center justify-between gap-3 text-left"
        >
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-semibold">
            <span style={{ color: 'var(--ink)' }}>Demo guide</span>
            <span
              className="rounded-full px-2 py-0.5 text-xs font-medium tabular-nums"
              style={{
                backgroundColor: 'var(--surface-subtle)',
                color: 'var(--ink-muted)',
              }}
            >
              {doneCount} of {STEPS.length}
            </span>
          </span>
          {demo.collapsed ? (
            <ChevronDown
              className="h-4 w-4 shrink-0"
              style={{ color: 'var(--ink-muted)' }}
              aria-hidden="true"
            />
          ) : (
            <ChevronUp
              className="h-4 w-4 shrink-0"
              style={{ color: 'var(--ink-muted)' }}
              aria-hidden="true"
            />
          )}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss demo guide"
          className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
          style={{ color: 'var(--ink-muted)' }}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="expand-panel" data-open={!demo.collapsed}>
        <div className="expand-panel-inner">
          <ol
            className="grid grid-cols-1 gap-2 border-t py-3 sm:grid-cols-2 md:grid-cols-5"
            style={{ borderColor: 'var(--rule)' }}
          >
            {STEPS.map((step, index) => {
              const checked = demo[step.key];
              return (
                <li
                  key={step.key}
                  className="flex items-center gap-2 text-xs font-medium"
                  style={{ color: checked ? 'var(--strong)' : 'var(--ink-muted)' }}
                >
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold tabular-nums"
                    style={
                      checked
                        ? {
                            borderColor: 'var(--strong)',
                            backgroundColor: 'var(--strong)',
                            color: 'var(--surface)',
                          }
                        : {
                            borderColor: 'var(--rule-strong)',
                            backgroundColor: 'var(--surface-subtle)',
                            color: 'var(--ink-muted)',
                          }
                    }
                    aria-hidden="true"
                  >
                    {checked ? <Check className="h-3 w-3" /> : index + 1}
                  </span>
                  <span className={checked ? 'line-through opacity-85' : ''}>
                    {step.label}
                  </span>
                  <span className="sr-only">
                    {checked ? 'completed' : 'not completed'}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </aside>
  );
}
