import { useEffect, useState } from 'react';
import type { TopicStatus } from '../types';

interface ScoreRingProps {
  score: number;
  total?: number;
  status: TopicStatus;
}

export function ScoreRing({ score, total = 5, status }: ScoreRingProps) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (Math.max(0, Math.min(total, score)) / total) * circumference;
  const [offset, setOffset] = useState(circumference);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setOffset(targetOffset);
    });
    return () => cancelAnimationFrame(id);
  }, [targetOffset]);

  const strokeColor =
    status === 'Strong'
      ? 'var(--strong)'
      : status === 'Okay'
        ? 'var(--okay)'
        : 'var(--weak)';

  return (
    <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
      <svg
        viewBox="0 0 112 112"
        className="h-28 w-28 -rotate-90"
        role="img"
        aria-label={`Score ${score} out of ${total}`}
      >
        <circle
          cx="56"
          cy="56"
          r={radius}
          fill="none"
          stroke="var(--surface-subtle)"
          strokeWidth="10"
        />
        <circle
          cx="56"
          cy="56"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="score-ring-progress"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className="font-display text-2xl font-bold leading-none tabular-nums"
          style={{ color: 'var(--ink)' }}
        >
          {score}/{total}
        </span>
        <span className="mt-1 text-xs font-medium" style={{ color: 'var(--ink-muted)' }}>
          Score
        </span>
      </div>
    </div>
  );
}
