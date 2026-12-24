import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  RotateCw,
} from 'lucide-react';
import type {
  PendingSuggestion,
  QuizAttempt,
  RevisionItem,
  ShuffledQuizQuestion,
  Topic,
} from '../types';
import { shuffleQuizQuestions } from '../lib/planner';
import { formatDisplayDate } from '../lib/dates';
import { StatusBadge } from './StatusBadge';
import { ScoreRing } from './ScoreRing';
import { SegmentedControl, type SegmentedOption } from './SegmentedControl';

type NoteTab = 'summary' | 'keyPoints' | 'keyTerms' | 'examTip';
type TopicPhase = 'notes' | 'quiz' | 'result';

interface TopicScreenProps {
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  subject: string;
  topic: Topic;
  waitingRevision: RevisionItem | null;
  pendingSuggestion: PendingSuggestion | null;
  autoRetakeSignal: number;
  isLoadingContent: boolean;
  contentError: string | null;
  isRetaking: boolean;
  retakeError: string | null;
  lastAgentMessage: string | null;
  onBack: () => void;
  onRetryContent: () => void;
  onToggleUnderstood: (index: number) => void;
  onQuizSubmitted: (shuffledQuestions: ShuffledQuizQuestion[], selectedIndices: number[]) => void;
  onRequestRetake: () => Promise<boolean>;
  onClearRetakeError: () => void;
  onAnswerAgent: (choice: 'Yes' | 'No', activityId: string) => void;
  onBottomBarChange?: (visible: boolean) => void;
}

const NOTE_TABS: Array<SegmentedOption<NoteTab>> = [
  { id: 'summary', label: 'Summary', controlsId: 'panel-summary' },
  { id: 'keyPoints', label: 'Key points', controlsId: 'panel-keyPoints' },
  { id: 'keyTerms', label: 'Key terms', controlsId: 'panel-keyTerms' },
  { id: 'examTip', label: 'Exam tip', controlsId: 'panel-examTip' },
];

export function TopicScreen({
  headingRef,
  subject,
  topic,
  waitingRevision,
  pendingSuggestion,
  autoRetakeSignal,
  isLoadingContent,
  contentError,
  isRetaking,
  retakeError,
  lastAgentMessage,
  onBack,
  onRetryContent,
  onToggleUnderstood,
  onQuizSubmitted,
  onRequestRetake,
  onClearRetakeError,
  onAnswerAgent,
  onBottomBarChange,
}: TopicScreenProps) {
  const [activeTab, setActiveTab] = useState<NoteTab>('summary');
  const [cardIndex, setCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);

  const [phase, setPhase] = useState<TopicPhase>(() =>
    topic.lastAttempt ? 'result' : 'notes'
  );
  const [shuffledQuiz, setShuffledQuiz] = useState<ShuffledQuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Array<number | null>>([null, null, null, null, null]);
  const [answeringLocked, setAnsweringLocked] = useState(false);
  const [titleCollapsed, setTitleCollapsed] = useState(false);

  const titleSentinelRef = useRef<HTMLDivElement>(null);
  const lastHandledRetakeRef = useRef(0);
  const quizSectionRef = useRef<HTMLElement>(null);
  const resultSectionRef = useRef<HTMLElement>(null);

  const hasActiveSuggestion = Boolean(
    pendingSuggestion && pendingSuggestion.topicId === topic.id
  );
  const showStartQuizBar =
    !isLoadingContent && !isRetaking && Boolean(topic.content) && phase === 'notes';
  const showSubmitBar =
    !isLoadingContent && !isRetaking && phase === 'quiz' && shuffledQuiz.length === 5;
  const showAgentBar =
    !isLoadingContent && !isRetaking && phase === 'result' && hasActiveSuggestion;
  const bottomBarVisible = showStartQuizBar || showSubmitBar || showAgentBar;

  useEffect(() => {
    onBottomBarChange?.(bottomBarVisible);
  }, [bottomBarVisible, onBottomBarChange]);

  // Collapse large title into sticky glass header on scroll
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

  // Reset local quiz state when switching topics
  useEffect(() => {
    setActiveTab('summary');
    setCardIndex(0);
    setIsFlipped(false);
    setShuffledQuiz([]);
    setAnswers([null, null, null, null, null]);
    setAnsweringLocked(false);
    setPhase(topic.lastAttempt ? 'result' : 'notes');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic.id]);

  useEffect(() => {
    setAnsweringLocked(false);
  }, [pendingSuggestion?.activityId]);

  const startQuiz = () => {
    if (!topic.content) return;
    const shuffled = shuffleQuizQuestions(topic.content.quiz);
    setShuffledQuiz(shuffled);
    setAnswers(shuffled.map(() => null));
    setPhase('quiz');
    window.requestAnimationFrame(() => {
      quizSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  useEffect(() => {
    if (
      autoRetakeSignal > 0 &&
      autoRetakeSignal !== lastHandledRetakeRef.current &&
      topic.content &&
      !isLoadingContent &&
      !isRetaking
    ) {
      lastHandledRetakeRef.current = autoRetakeSignal;
      void handleRetakeClick();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRetakeSignal, topic.content, isLoadingContent]);

  const handleRetakeClick = async () => {
    if (isRetaking) return;
    onClearRetakeError();
    const ok = await onRequestRetake();
    if (ok) {
      setPhase('quiz');
      setShuffledQuiz([]);
    }
  };

  useEffect(() => {
    if (phase === 'quiz' && shuffledQuiz.length === 0 && topic.content) {
      const shuffled = shuffleQuizQuestions(topic.content.quiz);
      setShuffledQuiz(shuffled);
      setAnswers(shuffled.map(() => null));
      window.requestAnimationFrame(() => {
        quizSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }, [phase, shuffledQuiz.length, topic.content]);

  const handleQuizSubmit = () => {
    if (shuffledQuiz.length !== 5) return;
    if (answers.some((a) => a === null)) return;
    onQuizSubmitted(shuffledQuiz, answers as number[]);
    setPhase('result');
    window.requestAnimationFrame(() => {
      resultSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleAgentChoice = (choice: 'Yes' | 'No') => {
    if (!pendingSuggestion || answeringLocked) return;
    setAnsweringLocked(true);
    onAnswerAgent(choice, pendingSuggestion.activityId);
  };

  const answeredCount = answers.filter((a) => a !== null).length;
  const remainingCount = 5 - answeredCount;
  const canRetake =
    Boolean(topic.content) &&
    (Boolean(waitingRevision) || topic.status === 'Weak' || topic.status === 'Okay');

  const keyTerms = topic.content?.notes.keyTerms ?? [];
  const activeCard = keyTerms[Math.min(cardIndex, Math.max(0, keyTerms.length - 1))];
  const lastAttempt: QuizAttempt | null = topic.lastAttempt ?? null;

  return (
    <div className="space-y-6">
      {/* Collapsing sticky glass header */}
      <header
        aria-label="Topic header"
        className={`ios-glass-bar safe-header-pad fixed inset-x-0 top-0 z-30 transition-all duration-200 ${
          titleCollapsed ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0'
        }`}
      >
        <div className="mx-auto flex h-12 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to plan"
            className="pressable inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full px-2.5 text-sm font-semibold"
            style={{ color: 'var(--accent-text)' }}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Plan</span>
          </button>
          <p
            className="min-w-0 flex-1 truncate text-center font-display text-sm font-bold tracking-tight sm:text-base"
            style={{ color: 'var(--ink)' }}
          >
            {topic.title}
          </p>
          <div className="w-14 shrink-0" aria-hidden="true" />
        </div>
      </header>

      <div className="animate-surface-enter space-y-6">

      {/* Top large title block */}
      <section ref={titleSentinelRef} className="space-y-4 pt-1">
        <button
          type="button"
          onClick={onBack}
          className="pressable inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold"
          style={{
            borderColor: 'var(--rule)',
            backgroundColor: 'var(--surface)',
            color: 'var(--ink)',
          }}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to plan</span>
        </button>

        <div>
          <p className="text-xs font-semibold" style={{ color: 'var(--ink-muted)' }}>
            {subject}
          </p>
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="mt-1 font-display text-3xl font-bold tracking-[-0.03em] outline-none sm:text-4xl"
            style={{ color: 'var(--ink)' }}
          >
            {topic.title}
          </h1>
          <div
            className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-2 text-xs"
            style={{ color: 'var(--ink-muted)' }}
          >
            {topic.unit && (
              <>
                <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                  {topic.unit}
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{topic.difficulty}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{topic.minutes} min</span>
            <StatusBadge status={topic.status} />
            {topic.lastScore !== null && (
              <span
                className="inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold tabular-nums"
                style={{
                  borderColor: 'var(--rule-strong)',
                  backgroundColor: 'var(--surface-subtle)',
                  color: 'var(--ink)',
                }}
              >
                Last score: {topic.lastScore}/5
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Loading notes & quiz */}
      {isLoadingContent && (
        <section role="status" aria-live="polite" className="ios-card p-6 sm:p-8">
          <div
            className="flex items-center gap-3 text-base font-semibold"
            style={{ color: 'var(--accent-text)' }}
          >
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            <span>Writing your notes and quiz...</span>
          </div>
          <div className="mt-5 space-y-3">
            <div className="h-4 w-2/3 rounded-full" style={{ backgroundColor: 'var(--surface-subtle)' }} />
            <div className="h-3.5 w-full rounded-full" style={{ backgroundColor: 'var(--surface-subtle)' }} />
            <div className="h-3.5 w-5/6 rounded-full" style={{ backgroundColor: 'var(--surface-subtle)' }} />
            <div className="h-24 w-full rounded-2xl" style={{ backgroundColor: 'var(--surface-subtle)' }} />
          </div>
        </section>
      )}

      {/* Content error */}
      {!isLoadingContent && contentError && !topic.content && (
        <section
          role="alert"
          aria-live="polite"
          className="rounded-[24px] border p-6"
          style={{
            borderColor: 'var(--weak-border)',
            backgroundColor: 'var(--weak-soft)',
          }}
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0"
              style={{ color: 'var(--weak)' }}
              aria-hidden="true"
            />
            <div className="min-w-0 space-y-3">
              <p className="text-sm font-medium" style={{ color: 'var(--weak)' }}>
                {contentError}
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={onRetryContent}
                  className="pressable min-h-[44px] rounded-full px-5 py-2.5 text-sm font-semibold text-white"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  Try again
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="pressable min-h-[44px] rounded-full border px-5 py-2.5 text-sm font-semibold"
                  style={{
                    borderColor: 'var(--rule-strong)',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--ink)',
                  }}
                >
                  Back to plan
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Notes Section */}
      {!isLoadingContent && topic.content && (
        <section aria-label="Study notes" className="space-y-2">
          <p className="ios-section-label">Study notes</p>
          <div className="ios-card p-5 sm:p-6">
            <div className="overflow-x-auto pb-1">
              <SegmentedControl
                ariaLabel="Note sections"
                options={NOTE_TABS}
                value={activeTab}
                onChange={setActiveTab}
                mode="tabs"
              />
            </div>

            <div className="pt-5">
              {activeTab === 'summary' && (
                <div
                  role="tabpanel"
                  id="panel-summary"
                  aria-labelledby="tab-summary"
                  className="max-w-2xl text-base leading-relaxed"
                  style={{ color: 'var(--ink)' }}
                >
                  <p>{topic.content.notes.summary}</p>
                </div>
              )}

              {activeTab === 'keyPoints' && (
                <div
                  role="tabpanel"
                  id="panel-keyPoints"
                  aria-labelledby="tab-keyPoints"
                  className="space-y-3"
                >
                  <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                    Optional checkmarks are saved for your own tracking only and do not change your quiz score or plan.
                  </p>
                  <ul
                    className="divide-y overflow-hidden rounded-[20px] border"
                    style={{ borderColor: 'var(--rule)' }}
                  >
                    {topic.content.notes.keyPoints.map((point, idx) => {
                      const checked = Boolean(topic.understoodPoints?.[idx]);
                      const checkboxId = `kp-${topic.id}-${idx}`;
                      return (
                        <li
                          key={checkboxId}
                          className="p-4"
                          style={{
                            borderColor: 'var(--rule)',
                            backgroundColor: 'var(--surface-row-hover)',
                          }}
                        >
                          <p
                            className="text-sm leading-relaxed sm:text-base"
                            style={{ color: 'var(--ink)' }}
                          >
                            {point}
                          </p>
                          <label
                            htmlFor={checkboxId}
                            className="mt-2 inline-flex min-h-[44px] items-center gap-2.5 text-xs font-semibold sm:text-sm"
                            style={{ color: 'var(--ink-muted)' }}
                          >
                            <input
                              id={checkboxId}
                              type="checkbox"
                              checked={checked}
                              onChange={() => onToggleUnderstood(idx)}
                              className="h-5 w-5 rounded accent-[#1E3BD8]"
                            />
                            <span>I understood this</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {activeTab === 'keyTerms' && activeCard && (
                <div
                  role="tabpanel"
                  id="panel-keyTerms"
                  aria-labelledby="tab-keyTerms"
                  className="mx-auto max-w-lg space-y-4"
                >
                  <div
                    className="flex items-center justify-between text-xs font-semibold"
                    style={{ color: 'var(--ink-muted)' }}
                  >
                    <span>Tap the card to flip</span>
                    <span className="tabular-nums">
                      {cardIndex + 1} of {keyTerms.length}
                    </span>
                  </div>

                  <div className="flashcard-scene">
                    <button
                      type="button"
                      onClick={() => setIsFlipped((prev) => !prev)}
                      aria-label={
                        isFlipped
                          ? `Meaning: ${activeCard.meaning}. Activate to show term.`
                          : `Term: ${activeCard.term}. Activate to show meaning.`
                      }
                      className={`flashcard-inner block min-h-[190px] w-full rounded-[24px] text-left ${
                        isFlipped ? 'is-flipped' : ''
                      }`}
                    >
                      <div
                        className="flashcard-face flex min-h-[190px] w-full flex-col justify-between rounded-[24px] border p-6"
                        style={{
                          borderColor: 'var(--accent-border)',
                          backgroundColor: 'var(--accent-soft)',
                        }}
                      >
                        <span
                          className="text-xs font-semibold uppercase tracking-wide"
                          style={{ color: 'var(--accent-text)' }}
                        >
                          Term
                        </span>
                        <p
                          className="font-display text-xl font-bold sm:text-2xl"
                          style={{ color: 'var(--ink)' }}
                        >
                          {activeCard.term}
                        </p>
                        <span
                          className="inline-flex items-center gap-1.5 text-xs font-medium"
                          style={{ color: 'var(--ink-muted)' }}
                        >
                          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                          Tap to see meaning
                        </span>
                      </div>

                      <div
                        className="flashcard-face flashcard-back absolute inset-0 flex min-h-[190px] w-full flex-col justify-between rounded-[24px] border p-6"
                        style={{
                          borderColor: 'var(--rule-strong)',
                          backgroundColor: 'var(--surface)',
                        }}
                      >
                        <span
                          className="text-xs font-semibold uppercase tracking-wide"
                          style={{ color: 'var(--ink-muted)' }}
                        >
                          Meaning
                        </span>
                        <p className="text-base leading-relaxed" style={{ color: 'var(--ink)' }}>
                          {activeCard.meaning}
                        </p>
                        <span
                          className="inline-flex items-center gap-1.5 text-xs font-medium"
                          style={{ color: 'var(--accent-text)' }}
                        >
                          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                          Tap to show term
                        </span>
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={cardIndex === 0}
                      onClick={() => {
                        setIsFlipped(false);
                        setCardIndex((prev) => Math.max(0, prev - 1));
                      }}
                      className="pressable inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-40"
                      style={{
                        borderColor: 'var(--rule)',
                        backgroundColor: 'var(--surface-subtle)',
                        color: 'var(--ink)',
                      }}
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                      <span>Previous</span>
                    </button>
                    <button
                      type="button"
                      disabled={cardIndex >= keyTerms.length - 1}
                      onClick={() => {
                        setIsFlipped(false);
                        setCardIndex((prev) => Math.min(keyTerms.length - 1, prev + 1));
                      }}
                      className="pressable inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-40"
                      style={{
                        borderColor: 'var(--rule)',
                        backgroundColor: 'var(--surface-subtle)',
                        color: 'var(--ink)',
                      }}
                    >
                      <span>Next</span>
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'examTip' && (
                <div
                  role="tabpanel"
                  id="panel-examTip"
                  aria-labelledby="tab-examTip"
                  className="max-w-2xl rounded-[20px] border p-4 text-sm leading-relaxed sm:text-base"
                  style={{
                    borderColor: 'var(--okay-border)',
                    backgroundColor: 'var(--okay-soft)',
                    color: 'var(--ink)',
                  }}
                >
                  <p className="font-semibold" style={{ color: 'var(--okay)' }}>
                    Exam tip
                  </p>
                  <p className="mt-1.5">{topic.content.notes.examTip}</p>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Retake loading */}
      {isRetaking && (
        <section role="status" aria-live="polite" className="ios-card p-6">
          <div
            className="flex items-center gap-3 text-base font-semibold"
            style={{ color: 'var(--accent-text)' }}
          >
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            <span>Writing your retake quiz...</span>
          </div>
          <div className="mt-4 space-y-2.5">
            <div className="h-4 w-3/5 rounded-full" style={{ backgroundColor: 'var(--surface-subtle)' }} />
            <div className="h-14 w-full rounded-2xl" style={{ backgroundColor: 'var(--surface-subtle)' }} />
            <div className="h-14 w-full rounded-2xl" style={{ backgroundColor: 'var(--surface-subtle)' }} />
          </div>
        </section>
      )}

      {/* Retake error */}
      {!isRetaking && retakeError && (
        <section
          role="alert"
          aria-live="polite"
          className="rounded-[24px] border p-5"
          style={{
            borderColor: 'var(--weak-border)',
            backgroundColor: 'var(--weak-soft)',
          }}
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0"
              style={{ color: 'var(--weak)' }}
              aria-hidden="true"
            />
            <div className="min-w-0 space-y-3">
              <p className="text-sm font-medium" style={{ color: 'var(--weak)' }}>
                {retakeError}
              </p>
              <button
                type="button"
                onClick={handleRetakeClick}
                className="pressable min-h-[44px] rounded-full px-5 py-2 text-sm font-semibold text-white"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                Try again
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Quiz Section */}
      {showSubmitBar && (
        <section ref={quizSectionRef} aria-label="Topic quiz" className="scroll-mt-20 space-y-2">
          <div className="flex items-center justify-between px-1">
            <p className="ios-section-label pl-2">5-question quiz</p>
            <div className="flex items-center gap-2 pr-2">
              <span
                className="text-xs font-semibold tabular-nums"
                style={{ color: 'var(--ink-muted)' }}
                aria-live="polite"
              >
                Answered {answeredCount} of 5
              </span>
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {shuffledQuiz.map((_, idx) => (
                  <span
                    key={idx}
                    className="h-2.5 w-2.5 rounded-full border transition-colors"
                    style={
                      answers[idx] !== null
                        ? {
                            borderColor: 'var(--accent)',
                            backgroundColor: 'var(--accent)',
                          }
                        : {
                            borderColor: 'var(--rule-strong)',
                            backgroundColor: 'var(--surface-subtle)',
                          }
                    }
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="ios-card divide-y overflow-hidden" style={{ borderColor: 'var(--rule)' }}>
            {shuffledQuiz.map((q, qIdx) => (
              <fieldset
                key={`${qIdx}-${q.question}`}
                className="space-y-3 p-5 sm:p-6"
                style={{ borderColor: 'var(--rule)' }}
              >
                <legend
                  className="text-base font-semibold leading-snug"
                  style={{ color: 'var(--ink)' }}
                >
                  <span
                    className="mr-1.5 tabular-nums"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    {qIdx + 1}.
                  </span>
                  {q.question}
                </legend>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {q.options.map((optText, oIdx) => {
                    const selected = answers[qIdx] === oIdx;
                    const inputId = `q-${qIdx}-opt-${oIdx}`;
                    return (
                      <label
                        key={inputId}
                        htmlFor={inputId}
                        className="pressable flex min-h-[48px] items-start gap-3 rounded-2xl border p-3.5 text-sm leading-snug"
                        style={
                          selected
                            ? {
                                borderColor: 'var(--accent)',
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--ink)',
                                fontWeight: 500,
                              }
                            : {
                                borderColor: 'var(--rule)',
                                backgroundColor: 'var(--surface-row-hover)',
                                color: 'var(--ink)',
                              }
                        }
                      >
                        <input
                          id={inputId}
                          type="radio"
                          name={`quiz-q-${qIdx}`}
                          checked={selected}
                          onChange={() =>
                            setAnswers((prev) => {
                              const next = [...prev];
                              next[qIdx] = oIdx;
                              return next;
                            })
                          }
                          className="mt-0.5 h-4 w-4 shrink-0 accent-[#1E3BD8]"
                        />
                        <span className="min-w-0 break-words">{optText}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>
        </section>
      )}

      {/* Results & Agent Suggestion Section */}
      {!isLoadingContent && !isRetaking && phase === 'result' && lastAttempt && (
        <section
          ref={resultSectionRef}
          aria-label="Quiz results"
          className="scroll-mt-20 space-y-6"
        >
          {/* Score card */}
          <div className="ios-card p-5 sm:p-7">
            <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
              <ScoreRing score={lastAttempt.score} status={lastAttempt.status} />
              <div className="min-w-0 space-y-2">
                <h2
                  className="font-display text-2xl font-bold tracking-tight"
                  style={{ color: 'var(--ink)' }}
                >
                  You scored {lastAttempt.score} out of 5
                </h2>
                <div
                  className="flex flex-wrap items-center gap-2 text-sm"
                  style={{ color: 'var(--ink-muted)' }}
                >
                  <span>New status:</span>
                  <StatusBadge status={lastAttempt.status} />
                </div>
                {lastAttempt.missedConcepts.length > 0 && (
                  <div className="pt-1">
                    <p
                      className="text-xs font-semibold"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      Missed concepts:
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {lastAttempt.missedConcepts.map((c) => (
                        <span
                          key={c}
                          className="rounded-full border px-2.5 py-0.5 text-xs font-medium"
                          style={{
                            borderColor: 'var(--weak-border)',
                            backgroundColor: 'var(--weak-soft)',
                            color: 'var(--weak)',
                          }}
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div
              className="mt-6 flex flex-wrap gap-2.5 border-t pt-5"
              style={{ borderColor: 'var(--rule)' }}
            >
              <button
                type="button"
                onClick={onBack}
                className="pressable min-h-[44px] rounded-full border px-5 py-2.5 text-sm font-semibold"
                style={{
                  borderColor: 'var(--rule-strong)',
                  backgroundColor: 'var(--surface-subtle)',
                  color: 'var(--ink)',
                }}
              >
                Back to plan
              </button>
              {canRetake && (
                <button
                  type="button"
                  onClick={handleRetakeClick}
                  className="pressable inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-white"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>Retake quiz</span>
                </button>
              )}
            </div>
          </div>

          {/* Glass Agent Suggestion Card (Yes/No buttons live in floating bottom bar) */}
          {hasActiveSuggestion && pendingSuggestion ? (
            <section
              aria-label="Agent suggestion"
              className="ios-glass animate-sheet-enter rounded-[26px] p-5 sm:p-6"
              style={{ borderColor: 'var(--accent-border)' }}
            >
              <p
                className="text-xs font-semibold uppercase tracking-wide"
                style={{ color: 'var(--accent-text)' }}
              >
                Agent check
              </p>
              <div
                className="mt-3 space-y-2.5 text-sm leading-relaxed sm:text-base"
                style={{ color: 'var(--ink)' }}
              >
                <p>
                  <span className="font-semibold">Noticed:</span> You scored{' '}
                  {pendingSuggestion.score} out of 5 in {topic.title}. You missed:{' '}
                  {pendingSuggestion.missedConcepts.length > 0
                    ? pendingSuggestion.missedConcepts.join(', ')
                    : 'core concepts'}
                  .
                </p>
                <p>
                  <span className="font-semibold">Suggestion:</span> Add a 30-minute revision of{' '}
                  {topic.title} on {formatDisplayDate(pendingSuggestion.suggestedDate)}.
                </p>
                <p className="font-semibold">Should I update your plan?</p>
              </div>
              <p className="mt-3 text-xs" style={{ color: 'var(--ink-muted)' }}>
                Use the buttons in the bar below to approve or keep your plan unchanged.
              </p>
            </section>
          ) : (
            (lastAgentMessage || (lastAttempt.score <= 2 && waitingRevision)) && (
              <section
                aria-label="Agent message"
                className="animate-surface-enter rounded-[24px] border p-5 text-sm font-medium leading-relaxed sm:text-base"
                style={
                  lastAttempt.score >= 3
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
                {lastAgentMessage ??
                  (waitingRevision
                    ? `A revision for this topic is already in your plan on ${formatDisplayDate(waitingRevision.date)}. Finish that retake to update your status.`
                    : '')}
              </section>
            )
          )}

          {/* Answer review — grouped inset list */}
          <div className="space-y-2">
            <p className="ios-section-label">Answer review</p>
            <ol
              className="ios-card divide-y overflow-hidden"
              style={{ borderColor: 'var(--rule)' }}
            >
              {lastAttempt.answers.map((ans, idx) => (
                <li
                  key={`${idx}-${ans.question}`}
                  className="p-4 sm:p-5"
                  style={{ borderColor: 'var(--rule)' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                      style={
                        ans.isCorrect
                          ? {
                              borderColor: 'var(--strong-border)',
                              backgroundColor: 'var(--strong-soft)',
                              color: 'var(--strong)',
                            }
                          : {
                              borderColor: 'var(--weak-border)',
                              backgroundColor: 'var(--weak-soft)',
                              color: 'var(--weak)',
                            }
                      }
                    >
                      {ans.isCorrect ? 'Correct' : 'Incorrect'}
                    </span>
                    <span
                      className="rounded-full border px-2.5 py-0.5 text-xs font-medium"
                      style={{
                        borderColor: 'var(--rule)',
                        backgroundColor: 'var(--surface-subtle)',
                        color: 'var(--ink-muted)',
                      }}
                    >
                      {ans.concept}
                    </span>
                  </div>

                  <p
                    className="mt-2.5 text-sm font-semibold sm:text-base"
                    style={{ color: 'var(--ink)' }}
                  >
                    {idx + 1}. {ans.question}
                  </p>

                  <div className="mt-2 space-y-1 text-sm">
                    <p>
                      <span className="font-semibold" style={{ color: 'var(--ink-muted)' }}>
                        Your answer:{' '}
                      </span>
                      <span style={{ color: ans.isCorrect ? 'var(--strong)' : 'var(--weak)' }}>
                        {ans.options[ans.selectedIndex] ?? '—'}
                      </span>
                    </p>
                    {!ans.isCorrect && (
                      <p>
                        <span className="font-semibold" style={{ color: 'var(--ink-muted)' }}>
                          Correct answer:{' '}
                        </span>
                        <span className="font-medium" style={{ color: 'var(--strong)' }}>
                          {ans.options[ans.correctIndex] ?? '—'}
                        </span>
                      </p>
                    )}
                    <p className="pt-1" style={{ color: 'var(--ink-muted)' }}>
                      {ans.explanation}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}
      </div>

      {/* Floating glass bottom action bar */}
      {showStartQuizBar && (
        <div className="safe-bottom-bar pointer-events-none fixed inset-x-0 z-30 flex justify-center px-4">
          <div className="ios-glass pointer-events-auto flex w-full max-w-sm items-center justify-center rounded-full p-1.5">
            <button
              type="button"
              onClick={startQuiz}
              className="pressable min-h-[44px] w-full rounded-full px-6 py-2.5 text-base font-semibold text-white"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Start quiz
            </button>
          </div>
        </div>
      )}

      {showSubmitBar && (
        <div className="safe-bottom-bar pointer-events-none fixed inset-x-0 z-30 flex justify-center px-4">
          <div className="ios-glass pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 rounded-full py-1.5 pl-4 pr-1.5">
            <p
              className="min-w-0 truncate text-xs font-semibold tabular-nums sm:text-sm"
              style={{ color: 'var(--ink)' }}
              aria-live="polite"
            >
              {remainingCount === 0
                ? 'Ready to submit'
                : `${remainingCount} left to answer`}
            </p>
            <button
              type="button"
              disabled={remainingCount > 0}
              onClick={handleQuizSubmit}
              className="pressable min-h-[44px] shrink-0 rounded-full px-6 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Submit
            </button>
          </div>
        </div>
      )}

      {showAgentBar && pendingSuggestion && (
        <div className="safe-bottom-bar pointer-events-none fixed inset-x-0 z-30 flex justify-center px-4">
          <div className="ios-glass pointer-events-auto flex w-full max-w-lg items-center gap-2 rounded-full p-1.5">
            <button
              type="button"
              disabled={answeringLocked}
              onClick={() => handleAgentChoice('No')}
              className="pressable min-h-[44px] flex-1 whitespace-nowrap rounded-full border px-3 py-2 text-xs font-semibold disabled:opacity-55 sm:px-4 sm:text-sm"
              style={{
                borderColor: 'var(--rule-strong)',
                backgroundColor: 'var(--surface)',
                color: 'var(--ink)',
              }}
            >
              No, keep my plan
            </button>
            <button
              type="button"
              disabled={answeringLocked}
              onClick={() => handleAgentChoice('Yes')}
              className="pressable min-h-[44px] flex-1 whitespace-nowrap rounded-full px-3 py-2 text-xs font-semibold text-white disabled:opacity-55 sm:px-4 sm:text-sm"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Yes, update my plan
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
