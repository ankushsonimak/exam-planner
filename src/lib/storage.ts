import type {
  AgentActivityEntry,
  DemoProgress,
  PendingSuggestion,
  PersistedState,
  Plan,
  QuizAttempt,
  QuizQuestion,
  RevisionItem,
  TopicContent,
} from '../types';

export const STORAGE_KEY = 'exam-planner-agent:v1';

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const DIFFICULTIES = new Set(['Easy', 'Medium', 'Hard']);
const STATUSES = new Set(['Not started', 'Weak', 'Okay', 'Strong']);
const CHOICES = new Set(['Yes', 'No', 'none yet']);

export function createDefaultDemoProgress(): DemoProgress {
  return {
    triedSample: false,
    madePlan: false,
    openedTopic: false,
    finishedQuiz: false,
    answeredAgent: false,
    dismissed: false,
    collapsed: false,
  };
}

export function createDefaultState(): PersistedState {
  return {
    version: 1,
    plan: null,
    demo: createDefaultDemoProgress(),
  };
}

function isValidString(value: unknown, maxLen: number, allowEmpty = false): value is string {
  if (typeof value !== 'string') return false;
  if (value.length > maxLen) return false;
  return allowEmpty || value.trim().length > 0;
}

function isValidQuizQuestion(value: unknown): value is QuizQuestion {
  if (!value || typeof value !== 'object') return false;
  const q = value as Record<string, unknown>;
  if (!isValidString(q.question, 500)) return false;
  if (!Array.isArray(q.options) || q.options.length !== 4) return false;
  if (!q.options.every((opt) => isValidString(opt, 300))) return false;
  if (
    typeof q.correctIndex !== 'number' ||
    !Number.isInteger(q.correctIndex) ||
    q.correctIndex < 0 ||
    q.correctIndex > 3
  ) {
    return false;
  }
  if (!isValidString(q.explanation, 500)) return false;
  if (!isValidString(q.concept, 100)) return false;
  return true;
}

function isValidTopicContent(value: unknown): value is TopicContent {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if (!obj.notes || typeof obj.notes !== 'object') return false;
  const n = obj.notes as Record<string, unknown>;
  if (!isValidString(n.summary, 1000)) return false;
  if (!Array.isArray(n.keyPoints) || n.keyPoints.length !== 5) return false;
  if (!n.keyPoints.every((kp) => isValidString(kp, 500))) return false;
  if (!Array.isArray(n.keyTerms) || n.keyTerms.length < 3 || n.keyTerms.length > 5) return false;
  for (const kt of n.keyTerms) {
    if (!kt || typeof kt !== 'object') return false;
    const item = kt as Record<string, unknown>;
    if (!isValidString(item.term, 120) || !isValidString(item.meaning, 400)) return false;
  }
  if (!isValidString(n.examTip, 600)) return false;
  if (!Array.isArray(obj.quiz) || obj.quiz.length !== 5) return false;
  return obj.quiz.every(isValidQuizQuestion);
}

function isValidQuizAttempt(value: unknown): value is QuizAttempt {
  if (!value || typeof value !== 'object') return false;
  const a = value as Record<string, unknown>;
  if (
    typeof a.score !== 'number' ||
    !Number.isInteger(a.score) ||
    a.score < 0 ||
    a.score > 5
  ) {
    return false;
  }
  if (typeof a.status !== 'string' || !STATUSES.has(a.status)) return false;
  if (!Array.isArray(a.missedConcepts) || !a.missedConcepts.every((c) => isValidString(c, 120))) {
    return false;
  }
  if (!Array.isArray(a.answers) || a.answers.length !== 5) return false;
  for (const ans of a.answers) {
    if (!ans || typeof ans !== 'object') return false;
    const item = ans as Record<string, unknown>;
    if (
      !isValidString(item.question, 500) ||
      !Array.isArray(item.options) ||
      item.options.length !== 4 ||
      !item.options.every((o) => isValidString(o, 300)) ||
      typeof item.selectedIndex !== 'number' ||
      !Number.isInteger(item.selectedIndex) ||
      item.selectedIndex < 0 ||
      item.selectedIndex > 3 ||
      typeof item.correctIndex !== 'number' ||
      !Number.isInteger(item.correctIndex) ||
      item.correctIndex < 0 ||
      item.correctIndex > 3 ||
      !isValidString(item.explanation, 500) ||
      !isValidString(item.concept, 120) ||
      typeof item.isCorrect !== 'boolean'
    ) {
      return false;
    }
  }
  return isValidString(a.takenAt, 80);
}

function isValidPlanShape(value: unknown): value is Plan {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  if (!isValidString(p.subject, 80)) return false;
  if (typeof p.examDate !== 'string' || !YMD_RE.test(p.examDate)) return false;
  if (
    typeof p.hoursPerDay !== 'number' ||
    !Number.isInteger(p.hoursPerDay) ||
    p.hoursPerDay < 1 ||
    p.hoursPerDay > 8
  ) {
    return false;
  }
  if (typeof p.timeWarning !== 'boolean') return false;
  if (!isValidString(p.createdAt, 80)) return false;
  if (!Array.isArray(p.topics) || p.topics.length < 1 || p.topics.length > 25) return false;
  if (!Array.isArray(p.revisions) || !Array.isArray(p.activity)) return false;

  const topicIds = new Set<string>();
  for (const t of p.topics) {
    if (!t || typeof t !== 'object') return false;
    const topic = t as Record<string, unknown>;
    if (!isValidString(topic.id, 120) || topicIds.has(topic.id)) return false;
    topicIds.add(topic.id);
    if (!isValidString(topic.title, 160)) return false;
    if (!isValidString(topic.unit, 160, true)) return false;
    if (typeof topic.difficulty !== 'string' || !DIFFICULTIES.has(topic.difficulty)) return false;
    if (
      typeof topic.minutes !== 'number' ||
      !Number.isFinite(topic.minutes) ||
      topic.minutes < 10 ||
      topic.minutes > 480
    ) {
      return false;
    }
    if (typeof topic.dayDate !== 'string' || !YMD_RE.test(topic.dayDate)) return false;
    if (typeof topic.status !== 'string' || !STATUSES.has(topic.status)) return false;
    if (topic.content !== null && !isValidTopicContent(topic.content)) return false;
    if (
      topic.lastScore !== null &&
      (typeof topic.lastScore !== 'number' ||
        !Number.isInteger(topic.lastScore) ||
        topic.lastScore < 0 ||
        topic.lastScore > 5)
    ) {
      return false;
    }
    if (
      !Array.isArray(topic.missedConcepts) ||
      topic.missedConcepts.length > 10 ||
      !topic.missedConcepts.every((c) => isValidString(c, 120))
    ) {
      return false;
    }
    if (
      topic.lastAttempt !== undefined &&
      topic.lastAttempt !== null &&
      !isValidQuizAttempt(topic.lastAttempt)
    ) {
      return false;
    }
    if (
      topic.understoodPoints !== undefined &&
      (!Array.isArray(topic.understoodPoints) ||
        topic.understoodPoints.length > 10 ||
        !topic.understoodPoints.every((b) => typeof b === 'boolean'))
    ) {
      return false;
    }
  }

  for (const r of p.revisions as RevisionItem[]) {
    if (!r || typeof r !== 'object') return false;
    const rev = r as unknown as Record<string, unknown>;
    if (!isValidString(rev.id, 120)) return false;
    if (!isValidString(rev.topicId, 120) || !topicIds.has(rev.topicId)) return false;
    if (typeof rev.date !== 'string' || !YMD_RE.test(rev.date)) return false;
    if (rev.minutes !== 30 || rev.source !== 'agent') return false;
    if (rev.state !== 'waiting' && rev.state !== 'done') return false;
  }

  for (const a of p.activity as AgentActivityEntry[]) {
    if (!a || typeof a !== 'object') return false;
    const entry = a as unknown as Record<string, unknown>;
    if (!isValidString(entry.id, 120)) return false;
    if (!isValidString(entry.time, 80)) return false;
    if (!isValidString(entry.topicId, 120)) return false;
    if (!isValidString(entry.topicTitle, 160)) return false;
    if (
      typeof entry.score !== 'number' ||
      !Number.isInteger(entry.score) ||
      entry.score < 0 ||
      entry.score > 5
    ) {
      return false;
    }
    if (!Array.isArray(entry.missedConcepts) || !entry.missedConcepts.every((c) => isValidString(c, 120))) {
      return false;
    }
    if (entry.suggestedDate !== null && (typeof entry.suggestedDate !== 'string' || !YMD_RE.test(entry.suggestedDate))) {
      return false;
    }
    if (!isValidString(entry.noticed, 500) || !isValidString(entry.suggestion, 500)) return false;
    if (typeof entry.choice !== 'string' || !CHOICES.has(entry.choice)) return false;
  }

  if (p.pendingSuggestion !== null) {
    const ps = p.pendingSuggestion as unknown as Record<string, unknown>;
    if (!ps || typeof ps !== 'object') return false;
    if (!isValidString(ps.topicId, 120) || !topicIds.has(ps.topicId)) return false;
    if (typeof ps.score !== 'number' || !Number.isInteger(ps.score) || ps.score < 0 || ps.score > 5) {
      return false;
    }
    if (!Array.isArray(ps.missedConcepts) || !ps.missedConcepts.every((c) => isValidString(c, 120))) {
      return false;
    }
    if (typeof ps.suggestedDate !== 'string' || !YMD_RE.test(ps.suggestedDate)) return false;
    if (!isValidString(ps.activityId, 120)) return false;
    void (ps as unknown as PendingSuggestion);
  }

  return true;
}

function normalizeDemo(value: unknown): DemoProgress {
  const base = createDefaultDemoProgress();
  if (!value || typeof value !== 'object') return base;
  const d = value as Record<string, unknown>;
  return {
    triedSample: Boolean(d.triedSample),
    madePlan: Boolean(d.madePlan),
    openedTopic: Boolean(d.openedTopic),
    finishedQuiz: Boolean(d.finishedQuiz),
    answeredAgent: Boolean(d.answeredAgent),
    dismissed: Boolean(d.dismissed),
    collapsed: Boolean(d.collapsed),
  };
}

export function parsePersistedState(raw: string | null): PersistedState {
  if (!raw || raw.length > 512_000) return createDefaultState();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createDefaultState();
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== 1) return createDefaultState();
    const plan = obj.plan && isValidPlanShape(obj.plan) ? obj.plan : null;
    const demo = normalizeDemo(obj.demo);
    return { version: 1, plan, demo };
  } catch {
    return createDefaultState();
  }
}

export function loadPersistedState(): PersistedState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createDefaultState();
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const state = parsePersistedState(raw);
    // If stored data was corrupted/tampered, clean it up so bad JSON doesn't linger
    if (raw && !state.plan) {
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (!parsed || parsed.version !== 1 || parsed.plan !== null) {
          window.localStorage.removeItem(STORAGE_KEY);
        }
      } catch {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    }
    return state;
  } catch {
    return createDefaultState();
  }
}

export function savePersistedState(state: PersistedState): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearPlanInStorage(demo: DemoProgress): PersistedState {
  const next: PersistedState = {
    version: 1,
    plan: null,
    demo: {
      ...demo,
      madePlan: false,
      openedTopic: false,
      finishedQuiz: false,
      answeredAgent: false,
    },
  };
  savePersistedState(next);
  return next;
}
