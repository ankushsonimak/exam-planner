import type { TopicStatus } from '../types';

interface StatusBadgeProps {
  status: TopicStatus;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const style =
    status === 'Weak'
      ? {
          backgroundColor: 'var(--weak-soft)',
          color: 'var(--weak)',
          borderColor: 'var(--weak-border)',
        }
      : status === 'Okay'
        ? {
            backgroundColor: 'var(--okay-soft)',
            color: 'var(--okay)',
            borderColor: 'var(--okay-border)',
          }
        : status === 'Strong'
          ? {
              backgroundColor: 'var(--strong-soft)',
              color: 'var(--strong)',
              borderColor: 'var(--strong-border)',
            }
          : {
              backgroundColor: 'var(--neutral-soft)',
              color: 'var(--ink-muted)',
              borderColor: 'var(--neutral-border)',
            };

  return (
    <span
      className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold"
      style={style}
    >
      {status}
    </span>
  );
}
