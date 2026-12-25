import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Cloud,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { Plan, PlanFilter } from '../types';
import {
  SHORT_TIME_WARNING,
  buildDaySchedules,
  filterTopics,
  getTopicProgress,
} from '../lib/planner';
import {
  compareYMD,
  diffDays,
  formatActivityTime,
  formatDisplayDate,
  formatFullDate,
  getLocalToday,
} from '../lib/dates';
import { StatusBadge } from './StatusBadge';
import { SegmentedControl, type SegmentedOption } from './SegmentedControl';

interface PlanScreenProps {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  plan: Plan;
  onStudyTopic: (topicId: string) => void;
  onRetakeTopic: (topicId: string) => void;
  onRequestStartOver: () => void;
  onOpenDrive: () => void;
}

const FILTER_OPTIONS: Array<SegmentedOption<PlanFilter>> = [
  { id: 'All', label: 'All' },
  { id: 'Today', label: 'Today' },
  { id: 'Weak', label: 'Weak' },
  { id: 'Not started', label: 'Not started' },
  { id: 'Done', label: 'Done' },
];

export function PlanScreen({
  headingRef,
  plan,
  onStudyTopic,
  onRetakeTopic,
  onRequestStartOver,
  onOpenDrive,
}: PlanScreenProps) {
  const today = getLocalToday();
  const [filter, setFilter] = useState<PlanFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>(() => ({
    [today]: true,
  }));
  const [showAllActivity, setShowAllActivity] = useState(false);
  const [titleCollapsed, setTitleCollapsed] = useState(false);

  const headerSentinelRef = useRef<HTMLDivElement>(null);
  const todayCardRef = useRef<HTMLElement>(null);
  const didScrollTodayRef = useRef(false);

  const daysLeft = Math.max(0, diffDays(today, plan.examDate));
  const progress = useMemo(() => getTopicProgress(plan), [plan]);
  const schedules = useMemo(() => buildDaySchedules(plan, today), [plan, today]);

  const matchingTopics = useMemo(
    () => filterTopics(plan.topics, filter, searchQuery, today),
    [plan.topics, filter, searchQuery, today]
  );
  const matchingIds = useMemo(
    () => new Set(matchingTopics.map((t) => t.id)),
    [matchingTopics]
  );
  const isFiltered = filter !== 'All' || searchQuery.trim().length > 0;

  const pendingTopic = plan.pendingSuggestion
    ? plan.topics.find((t) => t.id === plan.pendingSuggestion?.topicId) ?? null
    : null;

  const visibleSchedules = useMemo(() => {
    if (!isFiltered) return schedules;
    return schedules.filter((day) => {
      const hasTopic = day.topics.some((t) => matchingIds.has(t.id));
      const hasRevRef = day.revisionRefs.some((t) => matchingIds.has(t.id));
      const hasAgentRev = day.agentRevisions.some((r) => matchingIds.has(r.topicId));
      return hasTopic || hasRevRef || hasAgentRev;
    });
  }, [schedules, isFiltered, matchingIds]);

  // Expand Today by default and scroll cleanly below sticky header once
  useEffect(() => {
    if (didScrollTodayRef.current) return;
    didScrollTodayRef.current = true;
    const hasToday = schedules.some((s) => s.date === today);
    if (hasToday && todayCardRef.current) {
      window.requestAnimationFrame(() => {
        todayCardRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' });
      });
    } else if (schedules.length > 0) {
      setExpandedDates((prev) => ({ ...prev, [schedules[0].date]: true }));
    }
  }, [schedules, today]);

  // Collapse large subject title into sticky glass header on scroll
  useEffect(() => {
    const el = headerSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        setTitleCollapsed(!entries[0].isIntersecting);
      },
      { threshold: 0 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const toggleDay = (date: string) => {
    setExpandedDates((prev) => ({ ...prev, [date]: !prev[date] }));
  };

  const clearFilters = () => {
    setFilter('All');
    setSearchQuery('');
  };

  const activityToShow = showAllActivity ? plan.activity : plan.activity.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Collapsing sticky glass header */}
      <header
        aria-label="Plan summary"
        className={`ios-glass-bar safe-header-pad fixed inset-x-0 top-0 z-30 transition-all duration-200 ${
          titleCollapsed ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0'
        }`}
      >
        <div className="mx-auto flex h-12 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <p
            className="min-w-0 truncate font-display text-sm font-bold tracking-tight sm:text-base"
            style={{ color: 'var(--ink)' }}
          >
            {plan.subject}
          </p>
          <div
            className="flex shrink-0 items-center gap-2 text-xs font-semibold tabular-nums"
            style={{ color: 'var(--ink-muted)' }}
          >
            <span>
              {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
            </span>
            <span aria-hidden="true">·</span>
            <span style={{ color: 'var(--accent-text)' }}>
              {progress.done}/{progress.total} done
            </span>
          </div>
        </div>
      </header>

      <div className="animate-surface-enter space-y-6">

      {/* Large title header */}
      <section ref={headerSentinelRef} className="space-y-4 pt-1">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="font-display text-3xl font-bold tracking-[-0.03em] outline-none sm:text-4xl"
              style={{ color: 'var(--ink)' }}
            >
              {plan.subject}
            </h1>
            <p
              className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
              style={{ color: 'var(--ink-muted)' }}
            >
              <span>Exam: {formatFullDate(plan.examDate)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold tabular-nums" style={{ color: 'var(--ink)' }}>
                {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{plan.hoursPerDay} hrs/day</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start">
            <button
              type="button"
              onClick={onOpenDrive}
              className="pressable inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold"
              style={{
                borderColor: 'var(--accent-border)',
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent-text)',
              }}
            >
              <Cloud className="h-4 w-4" aria-hidden="true" />
              <span>Google Drive</span>
            </button>
            <button
              type="button"
              onClick={onRequestStartOver}
              className="pressable inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold"
              style={{
                borderColor: 'var(--rule)',
                backgroundColor: 'var(--surface)',
                color: 'var(--ink)',
              }}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Start over</span>
            </button>
          </div>
        </div>

        {/* Progress card */}
        <div className="ios-card p-5">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="font-semibold" style={{ color: 'var(--ink)' }}>
              Progress
            </span>
            <span
              className="font-semibold tabular-nums"
              style={{ color: 'var(--accent-text)' }}
            >
              {progress.done} of {progress.total} topics done
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={progress.done}
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-label={`${progress.done} of ${progress.total} topics done`}
            className="mt-2.5 h-3 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: 'var(--surface-subtle)' }}
          >
            <div
              className="progress-fill h-full w-full rounded-full"
              style={{
                backgroundColor: 'var(--accent)',
                transform: `scaleX(${progress.percent / 100})`,
              }}
            />
          </div>

          {plan.timeWarning && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm font-medium"
              style={{
                borderColor: 'var(--okay-border)',
                backgroundColor: 'var(--okay-soft)',
                color: 'var(--okay)',
              }}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{SHORT_TIME_WARNING}</p>
            </div>
          )}
        </div>
      </section>

      {/* Glass pending agent suggestion banner */}
      {plan.pendingSuggestion && pendingTopic && (
        <section
          aria-label="Pending agent suggestion"
          className="ios-glass flex flex-col gap-3 rounded-[24px] p-5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--accent-text)' }}>
              Agent suggestion waiting
            </p>
            <p className="mt-1 text-sm font-medium leading-relaxed" style={{ color: 'var(--ink)' }}>
              You scored {plan.pendingSuggestion.score} out of 5 in {pendingTopic.title}. Add a 30-minute revision on {formatDisplayDate(plan.pendingSuggestion.suggestedDate)}?
            </p>
          </div>
          <button
            type="button"
            onClick={() => onStudyTopic(pendingTopic.id)}
            className="pressable inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-5 py-2 text-sm font-semibold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <span>Review suggestion</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </section>
      )}

      {/* Segmented filter & search toolbar */}
      <section aria-label="Filter and search topics" className="space-y-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="max-w-full overflow-x-auto pb-0.5">
            <SegmentedControl
              ariaLabel="Filter topics by status"
              options={FILTER_OPTIONS}
              value={filter}
              onChange={setFilter}
              mode="filter"
            />
          </div>

          <div className="relative w-full md:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: 'var(--ink-muted)' }}
              aria-hidden="true"
            />
            <label htmlFor="plan-search" className="sr-only">
              Search topics by title or unit
            </label>
            <input
              id="plan-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search topic or unit..."
              className="min-h-[44px] w-full rounded-full border pl-10 pr-10 text-sm"
              style={{
                borderColor: 'var(--rule)',
                backgroundColor: 'var(--surface)',
                color: 'var(--ink)',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="pressable absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full"
                style={{ color: 'var(--ink-muted)' }}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Day Cards */}
      <div className="space-y-2">
        <p className="ios-section-label">Study days</p>
        {isFiltered && visibleSchedules.length === 0 ? (
          <section className="ios-card px-6 py-10 text-center">
            <p className="text-base font-medium" style={{ color: 'var(--ink)' }}>
              No topics match. Clear search or choose All.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="pressable mt-4 min-h-[44px] rounded-full px-5 py-2.5 text-sm font-semibold text-white"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Clear filters
            </button>
          </section>
        ) : (
          <section
            aria-label="Study days"
            className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start"
          >
            {visibleSchedules.map((day) => {
              const isToday = day.date === today;
              const isPast = compareYMD(day.date, today) < 0;
              const isExpanded = isFiltered ? true : Boolean(expandedDates[day.date]);
              const budgetRatio =
                day.budgetMinutes > 0 ? Math.min(1, day.totalMinutes / day.budgetMinutes) : 0;
              const overBudget = day.totalMinutes > day.budgetMinutes;

              const shownTopics = isFiltered
                ? day.topics.filter((t) => matchingIds.has(t.id))
                : day.topics;
              const shownRevRefs = isFiltered
                ? day.revisionRefs.filter((t) => matchingIds.has(t.id))
                : day.revisionRefs;
              const shownAgentRevs = isFiltered
                ? day.agentRevisions.filter((r) => matchingIds.has(r.topicId))
                : day.agentRevisions;

              return (
                <article
                  key={day.date}
                  ref={isToday ? todayCardRef : undefined}
                  aria-label={`${formatDisplayDate(day.date)}${isToday ? ' (Today)' : ''}`}
                  className={`ios-card scroll-mt-20 overflow-hidden ${
                    isPast && !isToday ? 'opacity-80' : ''
                  }`}
                  style={
                    isToday
                      ? {
                          borderColor: 'var(--accent)',
                          boxShadow:
                            '0 0 0 1px var(--accent-border), var(--card-shadow)',
                        }
                      : undefined
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleDay(day.date)}
                    aria-expanded={isExpanded}
                    className="flex min-h-[44px] w-full flex-col gap-3 p-4 text-left sm:p-5"
                  >
                    <div className="flex w-full items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2
                            className="font-display text-lg font-bold tracking-tight"
                            style={{ color: 'var(--ink)' }}
                          >
                            {formatDisplayDate(day.date)}
                          </h2>
                          {isToday && (
                            <span
                              className="whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold text-white"
                              style={{ backgroundColor: 'var(--accent)' }}
                            >
                              Today
                            </span>
                          )}
                          {isPast && (
                            <span
                              className="whitespace-nowrap text-xs font-medium"
                              style={{ color: 'var(--ink-muted)' }}
                            >
                              Past day
                            </span>
                          )}
                        </div>
                        <div
                          className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium"
                          style={{ color: 'var(--ink-muted)' }}
                        >
                          <span
                            className="rounded-full px-2.5 py-0.5 font-semibold"
                            style={
                              day.type === 'Revision'
                                ? {
                                    backgroundColor: 'var(--accent-soft)',
                                    color: 'var(--accent-text)',
                                  }
                                : {
                                    backgroundColor: 'var(--surface-subtle)',
                                    color: 'var(--ink)',
                                  }
                            }
                          >
                            {day.type}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums" style={{ color: 'var(--ink)' }}>
                            {day.type === 'Revision' && day.agentRevisionMinutes === 0
                              ? 'Revision day'
                              : `${day.totalMinutes} min planned`}
                          </span>
                          {day.type === 'Revision' && day.agentRevisionMinutes > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {day.agentRevisionMinutes} min revision
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                        style={{
                          backgroundColor: 'var(--surface-subtle)',
                          color: 'var(--ink)',
                        }}
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                    </div>

                    <div className="w-full">
                      <div
                        className="h-1.5 w-full overflow-hidden rounded-full"
                        style={{ backgroundColor: 'var(--surface-subtle)' }}
                      >
                        <div
                          className="progress-fill h-full w-full rounded-full"
                          style={{
                            transform: `scaleX(${budgetRatio})`,
                            backgroundColor: overBudget
                              ? 'var(--okay)'
                              : isToday
                                ? 'var(--accent)'
                                : 'var(--ink-muted)',
                          }}
                        />
                      </div>
                      <p
                        className="mt-1 text-[11px] tabular-nums"
                        style={{ color: 'var(--ink-muted)' }}
                      >
                        {day.totalMinutes} / {day.budgetMinutes} min daily budget
                      </p>
                    </div>
                  </button>

                  <div className="expand-panel" data-open={isExpanded}>
                    <div className="expand-panel-inner">
                      <div
                        className="divide-y border-t"
                        style={{ borderColor: 'var(--rule)' }}
                      >
                        {day.type === 'Light day' && shownAgentRevs.length === 0 && (
                          <p
                            className="px-5 py-4 text-sm"
                            style={{ color: 'var(--ink-muted)' }}
                          >
                            Light day. Revise or rest.
                          </p>
                        )}

                        {shownTopics.map((topic) => (
                          <div
                            key={topic.id}
                            className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                            style={{ borderColor: 'var(--rule)' }}
                          >
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <p
                                className="font-semibold leading-snug"
                                style={{ color: 'var(--ink)' }}
                              >
                                {topic.title}
                              </p>
                              <div
                                className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
                                style={{ color: 'var(--ink-muted)' }}
                              >
                                {topic.unit && (
                                  <>
                                    <span>{topic.unit}</span>
                                    <span aria-hidden="true">·</span>
                                  </>
                                )}
                                <span>{topic.difficulty}</span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">{topic.minutes} min</span>
                                {topic.lastScore !== null && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span
                                      className="font-semibold tabular-nums"
                                      style={{ color: 'var(--ink)' }}
                                    >
                                      Last score: {topic.lastScore}/5
                                    </span>
                                  </>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                <StatusBadge status={topic.status} />
                                {topic.status === 'Weak' &&
                                  topic.missedConcepts.map((concept) => (
                                    <span
                                      key={concept}
                                      className="rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                                      style={{
                                        borderColor: 'var(--weak-border)',
                                        backgroundColor: 'var(--weak-soft)',
                                        color: 'var(--weak)',
                                      }}
                                    >
                                      {concept}
                                    </span>
                                  ))}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => onStudyTopic(topic.id)}
                              className="pressable inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold text-white sm:w-auto"
                              style={{ backgroundColor: 'var(--accent)' }}
                            >
                              <span>Study</span>
                              <ChevronRight className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        ))}

                        {day.type === 'Revision' && (
                          <div style={{ borderColor: 'var(--rule)' }}>
                            {shownRevRefs.length === 0 ? (
                              <p
                                className="px-5 py-4 text-sm"
                                style={{ color: 'var(--ink-muted)' }}
                              >
                                Nothing weak right now. Revise any topic or rest.
                              </p>
                            ) : (
                              <div className="divide-y" style={{ borderColor: 'var(--rule)' }}>
                                <p
                                  className="px-5 py-2.5 text-xs font-semibold"
                                  style={{
                                    backgroundColor: 'var(--surface-subtle)',
                                    color: 'var(--ink-muted)',
                                  }}
                                >
                                  Topics to revise ({shownRevRefs.length}) · separate from learning minutes
                                </p>
                                {shownRevRefs.map((topic) => (
                                  <div
                                    key={`ref-${day.date}-${topic.id}`}
                                    className="flex flex-col gap-2.5 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                                    style={{ borderColor: 'var(--rule)' }}
                                  >
                                    <div className="min-w-0 space-y-1">
                                      <p
                                        className="text-sm font-semibold"
                                        style={{ color: 'var(--ink)' }}
                                      >
                                        {topic.title}
                                      </p>
                                      <div
                                        className="flex flex-wrap items-center gap-2 text-xs"
                                        style={{ color: 'var(--ink-muted)' }}
                                      >
                                        <StatusBadge status={topic.status} />
                                        {topic.unit && <span>{topic.unit}</span>}
                                        {topic.lastScore !== null && (
                                          <span className="tabular-nums">
                                            Last score: {topic.lastScore}/5
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => onStudyTopic(topic.id)}
                                      className="pressable inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold"
                                      style={{
                                        borderColor: 'var(--rule-strong)',
                                        backgroundColor: 'var(--surface-subtle)',
                                        color: 'var(--ink)',
                                      }}
                                    >
                                      <span>Study</span>
                                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {shownAgentRevs.map((rev) => {
                          const topic = plan.topics.find((t) => t.id === rev.topicId);
                          if (!topic) return null;
                          return (
                            <div
                              key={rev.id}
                              className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                              style={{
                                backgroundColor: 'var(--accent-soft)',
                                borderColor: 'var(--rule)',
                              }}
                            >
                              <div className="min-w-0 space-y-1">
                                <p className="font-semibold" style={{ color: 'var(--ink)' }}>
                                  {topic.title}
                                </p>
                                <div
                                  className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
                                  style={{ color: 'var(--ink-muted)' }}
                                >
                                  <span
                                    className="font-semibold"
                                    style={{ color: 'var(--accent-text)' }}
                                  >
                                    Added by agent
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">30 min revision</span>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className="rounded-full border px-2 py-0.5 font-semibold"
                                    style={
                                      rev.state === 'done'
                                        ? {
                                            borderColor: 'var(--strong-border)',
                                            backgroundColor: 'var(--strong-soft)',
                                            color: 'var(--strong)',
                                          }
                                        : {
                                            borderColor: 'var(--okay-border)',
                                            backgroundColor: 'var(--okay-soft)',
                                            color: 'var(--okay)',
                                          }
                                    }
                                  >
                                    {rev.state}
                                  </span>
                                </div>
                              </div>
                              {rev.state === 'waiting' && (
                                <button
                                  type="button"
                                  onClick={() => onRetakeTopic(topic.id)}
                                  className="pressable inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold text-white sm:w-auto"
                                  style={{ backgroundColor: 'var(--accent)' }}
                                >
                                  <span>Retake quiz</span>
                                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </div>

      {/* Agent Activity Timeline — grouped inset list */}
      <section aria-label="Agent activity" className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-1">
          <p className="ios-section-label pl-2">Agent activity</p>
          {plan.activity.length > 0 && (
            <span
              className="text-xs font-medium tabular-nums"
              style={{ color: 'var(--ink-muted)' }}
            >
              {plan.activity.length} {plan.activity.length === 1 ? 'entry' : 'entries'}
            </span>
          )}
        </div>

        <div className="ios-card overflow-hidden">
          {plan.activity.length === 0 ? (
            <p className="p-5 text-sm" style={{ color: 'var(--ink-muted)' }}>
              No agent activity yet. Finish a quiz and the agent will check your score.
            </p>
          ) : (
            <>
              <ol className="divide-y" style={{ borderColor: 'var(--rule)' }}>
                {activityToShow.map((entry) => (
                  <li key={entry.id} className="p-4 sm:px-5" style={{ borderColor: 'var(--rule)' }}>
                    <div
                      className="flex flex-wrap items-center justify-between gap-2 text-xs"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      <span className="tabular-nums">{formatActivityTime(entry.time)}</span>
                      <span
                        className="rounded-full border px-2.5 py-0.5 font-semibold"
                        style={
                          entry.choice === 'Yes'
                            ? {
                                borderColor: 'var(--strong-border)',
                                backgroundColor: 'var(--strong-soft)',
                                color: 'var(--strong)',
                              }
                            : entry.choice === 'No'
                              ? {
                                  borderColor: 'var(--neutral-border)',
                                  backgroundColor: 'var(--neutral-soft)',
                                  color: 'var(--ink-muted)',
                                }
                              : {
                                  borderColor: 'var(--accent-border)',
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent-text)',
                                }
                        }
                      >
                        Choice: {entry.choice}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-medium" style={{ color: 'var(--ink)' }}>
                      Noticed:{' '}
                      <span className="font-normal" style={{ color: 'var(--ink-muted)' }}>
                        {entry.noticed}
                      </span>
                    </p>
                    <p className="mt-1 text-sm font-medium" style={{ color: 'var(--ink)' }}>
                      Suggested:{' '}
                      <span className="font-normal" style={{ color: 'var(--ink-muted)' }}>
                        {entry.suggestion}
                      </span>
                    </p>
                  </li>
                ))}
              </ol>

              {plan.activity.length > 5 && (
                <div
                  className="border-t p-3 text-center"
                  style={{ borderColor: 'var(--rule)' }}
                >
                  <button
                    type="button"
                    onClick={() => setShowAllActivity((prev) => !prev)}
                    className="pressable min-h-[44px] rounded-full border px-5 py-2 text-sm font-semibold"
                    style={{
                      borderColor: 'var(--rule)',
                      backgroundColor: 'var(--surface-subtle)',
                      color: 'var(--ink)',
                    }}
                  >
                    {showAllActivity
                      ? 'Show less'
                      : `Show all ${plan.activity.length} entries`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>
      </div>
    </div>
  );
}
