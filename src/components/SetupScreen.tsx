import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Cloud, Loader2, Minus, Plus } from 'lucide-react';
import {
  MAX_EXAM_DAYS,
  MAX_HOURS_PER_DAY,
  MIN_EXAM_DAYS,
  MIN_HOURS_PER_DAY,
  SUBJECT_MAX_LENGTH,
  SYLLABUS_MAX_LENGTH,
  SYLLABUS_MIN_LENGTH,
  validateSetupForm,
  type SetupErrors,
} from '../lib/planner';
import { addDays, diffDays, getLocalToday, isValidYMD } from '../lib/dates';

interface SetupScreenProps {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  subject: string;
  syllabus: string;
  examDate: string;
  hoursPerDay: number;
  isSubmitting: boolean;
  submitError: string | null;
  onSubjectChange: (value: string) => void;
  onSyllabusChange: (value: string) => void;
  onExamDateChange: (value: string) => void;
  onHoursChange: (value: number) => void;
  onTrySample: () => void;
  onSubmit: () => void;
  onRetry: () => void;
  onClearError: () => void;
  onOpenDrive: (tab: 'syllabus' | 'backups' | 'recent') => void;
}

const DATE_CHIPS = [7, 10, 15, 30] as const;

export function SetupScreen({
  headingRef,
  subject,
  syllabus,
  examDate,
  hoursPerDay,
  isSubmitting,
  submitError,
  onSubjectChange,
  onSyllabusChange,
  onExamDateChange,
  onHoursChange,
  onTrySample,
  onSubmit,
  onRetry,
  onClearError,
  onOpenDrive,
}: SetupScreenProps) {
  const [submitted, setSubmitted] = useState(false);
  const [titleCollapsed, setTitleCollapsed] = useState(false);
  const titleSentinelRef = useRef<HTMLDivElement>(null);

  const today = getLocalToday();
  const minDate = addDays(today, MIN_EXAM_DAYS);
  const maxDate = addDays(today, MAX_EXAM_DAYS);

  useEffect(() => {
    const el = titleSentinelRef.current;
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

  const errors: SetupErrors = useMemo(() => {
    if (!submitted) return {};
    return validateSetupForm({ subject, syllabus, examDate, hoursPerDay }, today);
  }, [submitted, subject, syllabus, examDate, hoursPerDay, today]);

  const trimmedSyllabusLen = syllabus.trim().length;
  const rawSyllabusLen = syllabus.length;
  const syllabusCounterWarning =
    rawSyllabusLen > 0 &&
    (trimmedSyllabusLen < SYLLABUS_MIN_LENGTH || rawSyllabusLen > SYLLABUS_MAX_LENGTH);

  const datePreview = useMemo(() => {
    if (!examDate || !isValidYMD(examDate)) {
      return {
        valid: false,
        text: 'Pick an exam date from tomorrow up to 90 days ahead to see your study time.',
      };
    }
    const days = diffDays(today, examDate);
    if (days < MIN_EXAM_DAYS) {
      return { valid: false, text: 'Exam date must be tomorrow or later to build a study plan.' };
    }
    if (days > MAX_EXAM_DAYS) {
      return { valid: false, text: 'Exam date must be within 90 days from today.' };
    }
    const totalHours = days * hoursPerDay;
    return {
      valid: true,
      text: `${days} study ${days === 1 ? 'day' : 'days'} × ${hoursPerDay} ${hoursPerDay === 1 ? 'hour' : 'hours'} = up to ${totalHours} ${totalHours === 1 ? 'hour' : 'hours'} of study before the exam.`,
    };
  }, [examDate, hoursPerDay, today]);

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setSubmitted(true);
    const nextErrors = validateSetupForm({ subject, syllabus, examDate, hoursPerDay }, today);
    if (Object.keys(nextErrors).length > 0) {
      onClearError();
      return;
    }
    onSubmit();
  };

  const handleSampleClick = () => {
    if (isSubmitting) return;
    setSubmitted(false);
    onClearError();
    onTrySample();
  };

  return (
    <div className="space-y-6">
      {/* Collapsing sticky glass header */}
      <header
        aria-label="Exam Planner header"
        className={`ios-glass-bar safe-header-pad fixed inset-x-0 top-0 z-30 transition-all duration-200 ${
          titleCollapsed ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0'
        }`}
      >
        <div className="mx-auto flex h-12 max-w-5xl items-center justify-center px-4">
          <p className="truncate font-display text-base font-bold tracking-tight" style={{ color: 'var(--ink)' }}>
            Exam Planner
          </p>
        </div>
      </header>

      <div className="animate-surface-enter space-y-6">

      {/* Large title */}
      <section ref={titleSentinelRef} className="space-y-2 pt-1">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="font-display text-4xl font-bold tracking-[-0.03em] outline-none sm:text-5xl"
          style={{ color: 'var(--ink)' }}
        >
          Exam Planner
        </h1>
        <p className="max-w-2xl text-base leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
          Paste one subject syllabus and your exam date. Get a realistic day-by-day plan with short notes, 5-question quizzes, and revision suggestions you approve first.
        </p>
      </section>

      {/* How it works — grouped inset row strip */}
      <section aria-label="How it works" className="space-y-2">
        <p className="ios-section-label">How it works</p>
        <ol className="ios-card grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0" style={{ borderColor: 'var(--rule)' }}>
          <li className="flex items-start gap-3 px-4 py-3.5" style={{ borderColor: 'var(--rule)' }}>
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              1
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                Paste syllabus
              </p>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
                Add topics or units for one subject
              </p>
            </div>
          </li>
          <li className="flex items-start gap-3 px-4 py-3.5" style={{ borderColor: 'var(--rule)' }}>
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              2
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                Get your day-by-day plan
              </p>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
                Balanced across days with revision slots
              </p>
            </div>
          </li>
          <li className="flex items-start gap-3 px-4 py-3.5" style={{ borderColor: 'var(--rule)' }}>
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              3
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                Study, take quizzes, fix weak topics
              </p>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
                The agent asks before changing your plan
              </p>
            </div>
          </li>
        </ol>
      </section>

      {/* Main grouped form */}
      <form
        id="setup-form"
        noValidate
        onSubmit={handleFormSubmit}
        className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start"
      >
        {/* Left column: Subject + Syllabus */}
        <div className="space-y-2 lg:col-span-7">
          <p className="ios-section-label">Subject details</p>
          <div className="ios-card divide-y overflow-hidden" style={{ borderColor: 'var(--rule)' }}>
            <div className="p-4 sm:p-5" style={{ borderColor: 'var(--rule)' }}>
              <label
                htmlFor="subject-input"
                className="block text-sm font-semibold"
                style={{ color: 'var(--ink)' }}
              >
                Subject name
              </label>
              <input
                id="subject-input"
                type="text"
                value={subject}
                maxLength={SUBJECT_MAX_LENGTH}
                disabled={isSubmitting}
                onChange={(e) => {
                  onSubjectChange(e.target.value);
                  if (submitError) onClearError();
                }}
                placeholder="e.g., Operating Systems"
                aria-invalid={Boolean(errors.subject)}
                aria-describedby={errors.subject ? 'subject-error' : undefined}
                className="mt-2 min-h-[44px] w-full rounded-2xl border px-3.5 py-2.5 text-base disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  color: 'var(--ink)',
                  borderColor: errors.subject ? 'var(--weak)' : 'var(--rule)',
                }}
              />
              {errors.subject && (
                <p id="subject-error" className="mt-1.5 text-xs font-medium" style={{ color: 'var(--weak)' }}>
                  {errors.subject}
                </p>
              )}
            </div>

            <div className="p-4 sm:p-5" style={{ borderColor: 'var(--rule)' }}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <label
                  htmlFor="syllabus-input"
                  className="block text-sm font-semibold"
                  style={{ color: 'var(--ink)' }}
                >
                  Syllabus
                </label>
                <span
                  aria-live="polite"
                  className="text-xs font-medium tabular-nums"
                  style={{ color: syllabusCounterWarning ? 'var(--weak)' : 'var(--ink-muted)' }}
                >
                  {rawSyllabusLen} / {SYLLABUS_MAX_LENGTH}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                <p id="syllabus-helper" className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                  Paste only the syllabus. No marks, phone numbers or personal details.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => onOpenDrive('syllabus')}
                    className="pressable inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold disabled:opacity-50"
                    style={{
                      borderColor: 'var(--accent-border)',
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent-text)',
                    }}
                  >
                    <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Import from Drive</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => onOpenDrive('backups')}
                    className="pressable inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold disabled:opacity-50"
                    style={{
                      borderColor: 'var(--rule-strong)',
                      backgroundColor: 'var(--surface)',
                      color: 'var(--ink)',
                    }}
                  >
                    <span>Restore backup</span>
                  </button>
                </div>
              </div>
              <textarea
                id="syllabus-input"
                rows={9}
                value={syllabus}
                disabled={isSubmitting}
                onChange={(e) => {
                  onSyllabusChange(e.target.value);
                  if (submitError) onClearError();
                }}
                placeholder={'Unit 1: Topic A, Topic B\nUnit 2: Topic C, Topic D'}
                aria-invalid={Boolean(errors.syllabus)}
                aria-describedby={
                  errors.syllabus ? 'syllabus-helper syllabus-error' : 'syllabus-helper'
                }
                className="mt-2.5 w-full resize-y rounded-2xl border px-3.5 py-3 text-sm leading-relaxed disabled:opacity-60 sm:text-base"
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  color: 'var(--ink)',
                  borderColor:
                    errors.syllabus || syllabusCounterWarning ? 'var(--weak)' : 'var(--rule)',
                }}
              />
              {errors.syllabus && (
                <p id="syllabus-error" className="mt-1.5 text-xs font-medium" style={{ color: 'var(--weak)' }}>
                  {errors.syllabus}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Right column: Schedule */}
        <div className="space-y-2 lg:col-span-5">
          <p className="ios-section-label">Schedule</p>
          <div className="ios-card divide-y overflow-hidden" style={{ borderColor: 'var(--rule)' }}>
            <div className="p-4 sm:p-5" style={{ borderColor: 'var(--rule)' }}>
              <label
                htmlFor="exam-date-input"
                className="block text-sm font-semibold"
                style={{ color: 'var(--ink)' }}
              >
                Exam date
              </label>
              <div
                className="mt-2.5 flex flex-wrap gap-2"
                role="group"
                aria-label="Quick exam date choices"
              >
                {DATE_CHIPS.map((days) => {
                  const chipDate = addDays(today, days);
                  const isSelected = examDate === chipDate;
                  return (
                    <button
                      key={days}
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => {
                        onExamDateChange(chipDate);
                        if (submitError) onClearError();
                      }}
                      aria-pressed={isSelected}
                      className="pressable min-h-[44px] whitespace-nowrap rounded-full border px-3.5 py-2 text-xs font-semibold disabled:opacity-60"
                      style={
                        isSelected
                          ? {
                              borderColor: 'var(--accent)',
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent-text)',
                            }
                          : {
                              borderColor: 'var(--rule)',
                              backgroundColor: 'var(--surface-subtle)',
                              color: 'var(--ink)',
                            }
                      }
                    >
                      In {days} days
                    </button>
                  );
                })}
              </div>
              <input
                id="exam-date-input"
                type="date"
                value={examDate}
                min={minDate}
                max={maxDate}
                disabled={isSubmitting}
                onChange={(e) => {
                  onExamDateChange(e.target.value);
                  if (submitError) onClearError();
                }}
                aria-invalid={Boolean(errors.examDate)}
                aria-describedby={errors.examDate ? 'exam-date-error' : undefined}
                className="mt-3 min-h-[44px] w-full rounded-2xl border px-3.5 py-2.5 text-base tabular-nums disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--surface-subtle)',
                  color: 'var(--ink)',
                  borderColor: errors.examDate ? 'var(--weak)' : 'var(--rule)',
                }}
              />
              {errors.examDate && (
                <p id="exam-date-error" className="mt-1.5 text-xs font-medium" style={{ color: 'var(--weak)' }}>
                  {errors.examDate}
                </p>
              )}
            </div>

            <div className="p-4 sm:p-5" style={{ borderColor: 'var(--rule)' }}>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="hours-range"
                  className="text-sm font-semibold"
                  style={{ color: 'var(--ink)' }}
                >
                  Study hours per day
                </label>
                <span
                  className="font-display text-lg font-bold tabular-nums"
                  style={{ color: 'var(--accent-text)' }}
                >
                  {hoursPerDay} {hoursPerDay === 1 ? 'hr' : 'hrs'}
                </span>
              </div>
              <div className="mt-3 flex items-center gap-3">
                <button
                  type="button"
                  disabled={isSubmitting || hoursPerDay <= MIN_HOURS_PER_DAY}
                  onClick={() => onHoursChange(Math.max(MIN_HOURS_PER_DAY, hoursPerDay - 1))}
                  aria-label="Decrease study hours per day"
                  className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full border disabled:opacity-40"
                  style={{
                    borderColor: 'var(--rule)',
                    backgroundColor: 'var(--surface-subtle)',
                    color: 'var(--ink)',
                  }}
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <input
                  id="hours-range"
                  type="range"
                  min={MIN_HOURS_PER_DAY}
                  max={MAX_HOURS_PER_DAY}
                  step={1}
                  value={hoursPerDay}
                  disabled={isSubmitting}
                  onChange={(e) => onHoursChange(Number(e.target.value))}
                  className="h-2 w-full accent-[#1E3BD8]"
                />
                <button
                  type="button"
                  disabled={isSubmitting || hoursPerDay >= MAX_HOURS_PER_DAY}
                  onClick={() => onHoursChange(Math.min(MAX_HOURS_PER_DAY, hoursPerDay + 1))}
                  aria-label="Increase study hours per day"
                  className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full border disabled:opacity-40"
                  style={{
                    borderColor: 'var(--rule)',
                    backgroundColor: 'var(--surface-subtle)',
                    color: 'var(--ink)',
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {errors.hoursPerDay && (
                <p className="mt-1.5 text-xs font-medium" style={{ color: 'var(--weak)' }}>
                  {errors.hoursPerDay}
                </p>
              )}
            </div>

            <div className="p-4 sm:p-5" style={{ borderColor: 'var(--rule)' }}>
              <div
                aria-live="polite"
                className="rounded-2xl px-4 py-3 text-sm font-medium leading-relaxed tabular-nums"
                style={
                  datePreview.valid
                    ? {
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--ink)',
                      }
                    : {
                        backgroundColor: 'var(--surface-subtle)',
                        color: 'var(--ink-muted)',
                      }
                }
              >
                {datePreview.text}
              </div>
            </div>
          </div>

          {submitError && (
            <div
              role="alert"
              aria-live="polite"
              className="mt-3 rounded-[20px] border p-4 text-sm"
              style={{
                borderColor: 'var(--weak-border)',
                backgroundColor: 'var(--weak-soft)',
                color: 'var(--weak)',
              }}
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1 space-y-2.5">
                  <p className="font-medium leading-snug">{submitError}</p>
                  <button
                    type="button"
                    onClick={onRetry}
                    className="pressable min-h-[44px] rounded-full border px-4 py-2 text-xs font-semibold"
                    style={{
                      borderColor: 'var(--weak-border)',
                      backgroundColor: 'var(--surface)',
                      color: 'var(--weak)',
                    }}
                  >
                    Try again
                  </button>
                </div>
              </div>
            </div>
          )}

          {isSubmitting && (
            <div
              role="status"
              aria-live="polite"
              className="ios-card mt-3 p-4"
            >
              <div
                className="flex items-center gap-2.5 text-sm font-semibold"
                style={{ color: 'var(--accent-text)' }}
              >
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Reading your syllabus...</span>
              </div>
              <div className="mt-3 space-y-2">
                <div
                  className="h-2.5 w-3/4 rounded-full"
                  style={{ backgroundColor: 'var(--accent-soft)' }}
                />
                <div
                  className="h-2.5 w-1/2 rounded-full"
                  style={{ backgroundColor: 'var(--surface-subtle)' }}
                />
              </div>
            </div>
          )}
        </div>
      </form>
      </div>

      {/* Floating glass bottom action bar */}
      <div className="safe-bottom-bar pointer-events-none fixed inset-x-0 z-30 flex justify-center px-4">
        <div className="ios-glass pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-full p-1.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleSampleClick}
            className="pressable min-h-[44px] shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50"
            style={{
              borderColor: 'var(--rule-strong)',
              backgroundColor: 'var(--surface)',
              color: 'var(--ink)',
            }}
          >
            Try a sample
          </button>
          <button
            type="submit"
            form="setup-form"
            disabled={isSubmitting}
            className="pressable flex min-h-[44px] flex-1 items-center justify-center whitespace-nowrap rounded-full px-5 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-65"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {isSubmitting ? 'Reading...' : 'Make my plan'}
          </button>
        </div>
      </div>
    </div>
  );
}
