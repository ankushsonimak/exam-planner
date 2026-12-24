import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  controlsId?: string;
}

interface SegmentedControlProps<T extends string> {
  ariaLabel: string;
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  mode?: 'tabs' | 'filter';
}

export function SegmentedControl<T extends string>({
  ariaLabel,
  options,
  value,
  onChange,
  mode = 'filter',
}: SegmentedControlProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [thumb, setThumb] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.id === value)
  );

  const measure = () => {
    const container = containerRef.current;
    const btn = btnRefs.current[activeIndex];
    if (!container || !btn) return;
    const cRect = container.getBoundingClientRect();
    const bRect = btn.getBoundingClientRect();
    setThumb({
      left: bRect.left - cRect.left + container.scrollLeft,
      width: bRect.width,
      ready: true,
    });
  };

  useLayoutEffect(() => {
    measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, options.length, value]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(container);
    for (const btn of btnRefs.current) {
      if (btn) ro.observe(btn);
    }
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, options.length]);

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (mode !== 'tabs') return;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % options.length;
    if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + options.length) % options.length;
    if (e.key === 'Home') nextIdx = 0;
    if (e.key === 'End') nextIdx = options.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      onChange(options[nextIdx].id);
      btnRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <div
      ref={containerRef}
      role={mode === 'tabs' ? 'tablist' : 'group'}
      aria-label={ariaLabel}
      className="relative inline-flex max-w-full items-center gap-0 overflow-x-auto rounded-full p-1 sm:gap-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      style={{ backgroundColor: 'var(--segmented-bg)' }}
    >
      {thumb.ready && (
        <span
          aria-hidden="true"
          className="segmented-thumb pointer-events-none absolute bottom-1 top-1 rounded-full"
          style={{
            backgroundColor: 'var(--segmented-thumb)',
            width: `${thumb.width}px`,
            transform: `translateX(${thumb.left - 4}px)`,
            left: '4px',
          }}
        />
      )}

      {options.map((opt, idx) => {
        const selected = opt.id === value;
        return (
          <button
            key={opt.id}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            type="button"
            role={mode === 'tabs' ? 'tab' : undefined}
            id={mode === 'tabs' ? `tab-${opt.id}` : undefined}
            aria-selected={mode === 'tabs' ? selected : undefined}
            aria-controls={mode === 'tabs' ? opt.controlsId : undefined}
            aria-pressed={mode === 'filter' ? selected : undefined}
            tabIndex={mode === 'tabs' ? (selected ? 0 : -1) : undefined}
            onClick={() => onChange(opt.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className="pressable relative z-10 min-h-[44px] shrink-0 whitespace-nowrap rounded-full px-2 py-2 text-[11px] font-semibold sm:px-4 sm:text-sm"
            style={{
              color: selected ? 'var(--ink)' : 'var(--ink-muted)',
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
