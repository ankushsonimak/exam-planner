import type {
  AgentActivityEntry,
  AgentEvaluationResult,
  DaySchedule,
  Difficulty,
  ParsedTopic,
  Plan,
  PlanFilter,
  QuizAttempt,
  QuizAttemptAnswer,
  QuizQuestion,
  RevisionItem,
  ShuffledQuizQuestion,
  Topic,
  TopicStatus,
} from '../types';
import {
  addDays,
  compareYMD,
  diffDays,
  formatDisplayDate,
  getLocalISOString,
  getLocalToday,
  getStudyDates,
  isValidYMD,
} from './dates';

export const SUBJECT_MAX_LENGTH = 80;
export const SYLLABUS_MIN_LENGTH = 40;
export const SYLLABUS_MAX_LENGTH = 8000;
export const MIN_EXAM_DAYS = 1;
export const MAX_EXAM_DAYS = 90;
export const MIN_HOURS_PER_DAY = 1;
export const MAX_HOURS_PER_DAY = 8;

export const SHORT_TIME_WARNING =
  'Your time is short for this syllabus, so each topic gets less time. Add more hours if you can.';

export const NOT_SYLLABUS_MESSAGE =
  'This does not look like a syllabus. Please paste the topics or units of one subject.';

export const RATE_LIMIT_MESSAGE =
  'The free limit is reached for now. Wait one minute and try again.';

export const SAMPLE_SUBJECT = 'Database Management Systems';

export const SAMPLE_SYLLABUS = [
  'Unit 1: Introduction to DBMS, three-level architecture, data independence, ER model',
  'Unit 2: Relational model, keys, relational algebra, SQL queries, joins',
  'Unit 3: Functional dependencies, normalization, 1NF, 2NF, 3NF, BCNF',
  'Unit 4: Transactions, ACID properties, concurrency control, deadlock',
  'Unit 5: Indexing, B+ trees, hashing, database recovery',
].join('\n');

export const SAMPLE_HOURS = 2;

export function getSampleExamDate(today: string = getLocalToday()): string {
  return addDays(today, 10);
}

export interface SetupErrors {
  subject?: string;
  syllabus?: string;
  examDate?: string;
  hoursPerDay?: string;
}

export function validateSetupForm(
  input: {
    subject: string;
    syllabus: string;
    examDate: string;
    hoursPerDay: number;
  },
  today: string = getLocalToday()
): SetupErrors {
  const errors: SetupErrors = {};
  const trimmedSubject = input.subject.trim();
  if (!trimmedSubject) {
    errors.subject = 'Enter the subject name.';
  } else if (trimmedSubject.length > SUBJECT_MAX_LENGTH) {
    errors.subject = `Subject name must be ${SUBJECT_MAX_LENGTH} characters or fewer.`;
  }

  const trimmedSyllabus = input.syllabus.trim();
  if (trimmedSyllabus.length === 0) {
    errors.syllabus = 'Paste the syllabus for one subject.';
  } else if (trimmedSyllabus.length < SYLLABUS_MIN_LENGTH) {
    errors.syllabus = `Syllabus must be at least ${SYLLABUS_MIN_LENGTH} characters (${SYLLABUS_MIN_LENGTH - trimmedSyllabus.length} more needed).`;
  } else if (input.syllabus.length > SYLLABUS_MAX_LENGTH) {
    errors.syllabus = `Syllabus must be ${SYLLABUS_MAX_LENGTH} characters or fewer.`;
  }

  if (!input.examDate || !isValidYMD(input.examDate)) {
    errors.examDate = 'Pick a valid exam date.';
  } else {
    const daysAway = diffDays(today, input.examDate);
    if (daysAway < MIN_EXAM_DAYS) {
      errors.examDate = 'Exam date must be tomorrow or later.';
    } else if (daysAway > MAX_EXAM_DAYS) {
      errors.examDate = `Exam date must be within ${MAX_EXAM_DAYS} days from today.`;
    }
  }

  if (
    !Number.isInteger(input.hoursPerDay) ||
    input.hoursPerDay < MIN_HOURS_PER_DAY ||
    input.hoursPerDay > MAX_HOURS_PER_DAY
  ) {
    errors.hoursPerDay = `Study hours must be between ${MIN_HOURS_PER_DAY} and ${MAX_HOURS_PER_DAY}.`;
  }

  return errors;
}

export function getDifficultyMinutes(difficulty: Difficulty): number {
  switch (difficulty) {
    case 'Easy':
      return 30;
    case 'Medium':
      return 45;
    case 'Hard':
      return 60;
  }
}

/**
 * Revision days rule:
 * - 7 or more study days -> last 2 are revision days
 * - 3 to 6 study days -> last 1 is revision day
 * - 1 or 2 study days -> 0 revision days
 */
export function getRevisionDayCount(totalStudyDays: number): number {
  if (totalStudyDays >= 7) return 2;
  if (totalStudyDays >= 3) return 1;
  return 0;
}

export function roundToNearest5(value: number): number {
  return Math.round(value / 5) * 5;
}

export function generateStableId(prefix: string, index: number, seed: string): string {
  const cleanSeed = seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 8);
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${index + 1}-${cleanSeed || 'item'}-${rand}`;
}

/**
 * Builds the complete Plan deterministically from Gemini's parsed topics.
 */
export function buildPlan(params: {
  subject: string;
  examDate: string;
  hoursPerDay: number;
  parsedTopics: ParsedTopic[];
  today?: string;
  now?: Date;
}): Plan {
  const now = params.now ?? new Date();
  const today = params.today ?? getLocalToday(now);
  const studyDates = getStudyDates(params.examDate, today);

  if (studyDates.length === 0) {
    throw new Error('Exam date must be at least 1 day after today.');
  }

  const revisionDayCount = getRevisionDayCount(studyDates.length);
  const learningDayCount = studyDates.length - revisionDayCount;
  const learningDates = studyDates.slice(0, learningDayCount);

  const rawMinutes = params.parsedTopics.map((t) => getDifficultyMinutes(t.difficulty));
  const rawTotalMinutes = rawMinutes.reduce((sum, m) => sum + m, 0);
  const capacityMinutes = learningDayCount * params.hoursPerDay * 60;

  let timeWarning = false;
  let finalMinutes = rawMinutes;

  if (rawTotalMinutes > capacityMinutes && rawTotalMinutes > 0) {
    timeWarning = true;
    const ratio = capacityMinutes / rawTotalMinutes;
    finalMinutes = rawMinutes.map((m) => Math.max(10, roundToNearest5(m * ratio)));
  }

  const totalFinalMinutes = finalMinutes.reduce((sum, m) => sum + m, 0);

  let cumulativeEarlier = 0;
  const topics: Topic[] = params.parsedTopics.map((pt, idx) => {
    const minutes = finalMinutes[idx];
    const dayIndexRaw =
      totalFinalMinutes > 0
        ? Math.floor((cumulativeEarlier / totalFinalMinutes) * learningDayCount)
        : 0;
    const dayIndex = Math.max(0, Math.min(learningDayCount - 1, dayIndexRaw));
    cumulativeEarlier += minutes;

    return {
      id: generateStableId('topic', idx, pt.title),
      title: pt.title.trim(),
      unit: pt.unit.trim(),
      difficulty: pt.difficulty,
      minutes,
      dayDate: learningDates[dayIndex],
      status: 'Not started',
      content: null,
      lastScore: null,
      missedConcepts: [],
      lastAttempt: null,
      understoodPoints: undefined,
    };
  });

  return {
    subject: params.subject.trim(),
    examDate: params.examDate,
    hoursPerDay: params.hoursPerDay,
    topics,
    revisions: [],
    activity: [],
    pendingSuggestion: null,
    timeWarning,
    createdAt: getLocalISOString(now),
  };
}

/**
 * Computes day-by-day schedule view from a Plan (never mutating topics).
 */
export function buildDaySchedules(plan: Plan, today: string = getLocalToday()): DaySchedule[] {
  const startDate =
    plan.topics.length > 0 && compareYMD(plan.topics[0].dayDate, today) < 0
      ? plan.topics[0].dayDate
      : today;

  // Include all dates from earliest planned/revision date (or today) up to day before exam.
  let earliest = startDate;
  for (const rev of plan.revisions) {
    if (compareYMD(rev.date, earliest) < 0) earliest = rev.date;
  }

  const studyDates = getStudyDates(plan.examDate, earliest);
  const revisionDayCount = getRevisionDayCount(studyDates.length);
  const learningDayCount = studyDates.length - revisionDayCount;
  const budgetMinutes = plan.hoursPerDay * 60;

  // For revision-day reference lists: Weak and Not started first, then Okay (never Strong).
  const weakOrNotStarted = plan.topics.filter(
    (t) => t.status === 'Weak' || t.status === 'Not started'
  );
  const okayTopics = plan.topics.filter((t) => t.status === 'Okay');
  const revisionPool = [...weakOrNotStarted, ...okayTopics];

  return studyDates.map((date, idx) => {
    const isRevisionDay = idx >= learningDayCount;
    const topicsForDay = isRevisionDay
      ? []
      : plan.topics.filter((t) => t.dayDate === date);
    const agentRevisions = plan.revisions.filter((r) => r.date === date);
    const learningMinutes = topicsForDay.reduce((sum, t) => sum + t.minutes, 0);
    const agentRevisionMinutes = agentRevisions
      .filter((r) => r.state === 'waiting')
      .reduce((sum, r) => sum + r.minutes, 0);

    let type: DaySchedule['type'] = 'Learning';
    if (isRevisionDay) {
      type = 'Revision';
    } else if (topicsForDay.length === 0) {
      type = 'Light day';
    }

    const totalMinutes = learningMinutes + agentRevisionMinutes;

    return {
      date,
      type,
      topics: topicsForDay,
      revisionRefs: isRevisionDay ? revisionPool : [],
      agentRevisions,
      learningMinutes,
      agentRevisionMinutes,
      totalMinutes,
      budgetMinutes,
    };
  });
}

export function getPlannedMinutesOnDate(plan: Plan, date: string): number {
  const topicMinutes = plan.topics
    .filter((t) => t.dayDate === date)
    .reduce((sum, t) => sum + t.minutes, 0);
  const revisionMinutes = plan.revisions
    .filter((r) => r.date === date && r.state === 'waiting')
    .reduce((sum, r) => sum + r.minutes, 0);
  return topicMinutes + revisionMinutes;
}

export function getTopicProgress(plan: Plan): { done: number; total: number; percent: number } {
  const total = plan.topics.length;
  const done = plan.topics.filter((t) => t.status === 'Okay' || t.status === 'Strong').length;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return { done, total, percent };
}

export function filterTopics(
  topics: Topic[],
  filter: PlanFilter,
  query: string,
  today: string = getLocalToday()
): Topic[] {
  const q = query.trim().toLowerCase();
  return topics.filter((topic) => {
    if (filter === 'Today' && topic.dayDate !== today) return false;
    if (filter === 'Weak' && topic.status !== 'Weak') return false;
    if (filter === 'Not started' && topic.status !== 'Not started') return false;
    if (filter === 'Done' && topic.status !== 'Okay' && topic.status !== 'Strong') return false;
    if (q) {
      const hay = `${topic.title} ${topic.unit}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Shuffles quiz question options using Fisher-Yates (or injected RNG for deterministic tests)
 * while preserving the correct option's index.
 */
export function shuffleQuizQuestions(
  questions: QuizQuestion[],
  rng: () => number = Math.random
): ShuffledQuizQuestion[] {
  return questions.map((q) => {
    const indexed = q.options.map((text, originalIndex) => ({ text, originalIndex }));
    for (let i = indexed.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = indexed[i];
      indexed[i] = indexed[j];
      indexed[j] = tmp;
    }
    const newCorrectIndex = indexed.findIndex((item) => item.originalIndex === q.correctIndex);
    return {
      question: q.question,
      options: indexed.map((item) => item.text),
      correctIndex: newCorrectIndex,
      explanation: q.explanation,
      concept: q.concept,
    };
  });
}

export function getStatusFromScore(score: number): TopicStatus {
  if (score <= 2) return 'Weak';
  if (score === 3) return 'Okay';
  return 'Strong';
}

export function scoreQuizAttempt(
  shuffledQuestions: ShuffledQuizQuestion[],
  selectedIndices: number[],
  now: Date = new Date()
): QuizAttempt {
  if (shuffledQuestions.length !== 5 || selectedIndices.length !== 5) {
    throw new Error('All 5 questions must be answered before scoring.');
  }

  let score = 0;
  const missedSet = new Set<string>();
  const answers: QuizAttemptAnswer[] = shuffledQuestions.map((q, idx) => {
    const selectedIndex = selectedIndices[idx];
    const isCorrect = selectedIndex === q.correctIndex;
    if (isCorrect) {
      score += 1;
    } else if (q.concept.trim()) {
      missedSet.add(q.concept.trim());
    }
    return {
      question: q.question,
      options: q.options,
      selectedIndex,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      concept: q.concept,
      isCorrect,
    };
  });

  return {
    score,
    status: getStatusFromScore(score),
    missedConcepts: Array.from(missedSet),
    answers,
    takenAt: getLocalISOString(now),
  };
}

/**
 * Chooses the best date for an agent-suggested revision session:
 * - Look at the next 3 dates after today that are strictly before examDate.
 * - Pick the date with the fewest total planned minutes (learning + waiting agent revisions).
 * - Ties go to the earlier date.
 * - If no such date exists, choose today.
 */
export function chooseRevisionDate(plan: Plan, today: string = getLocalToday()): string {
  const candidates: string[] = [];
  for (let offset = 1; offset <= 3; offset++) {
    const d = addDays(today, offset);
    if (compareYMD(d, plan.examDate) < 0) {
      candidates.push(d);
    }
  }
  if (candidates.length === 0) return today;

  let bestDate = candidates[0];
  let bestMinutes = getPlannedMinutesOnDate(plan, bestDate);

  for (let i = 1; i < candidates.length; i++) {
    const d = candidates[i];
    const mins = getPlannedMinutesOnDate(plan, d);
    if (mins < bestMinutes) {
      bestDate = d;
      bestMinutes = mins;
    }
  }
  return bestDate;
}

/**
 * Runs the deterministic, permission-first agent rules after a quiz or retake is submitted.
 */
export function applyQuizResultAndRunAgent(
  currentPlan: Plan,
  topicId: string,
  attempt: QuizAttempt,
  options?: { today?: string; now?: Date }
): AgentEvaluationResult {
  const now = options?.now ?? new Date();
  const today = options?.today ?? getLocalToday(now);
  const topic = currentPlan.topics.find((t) => t.id === topicId);
  if (!topic) {
    throw new Error('Topic not found in plan.');
  }

  const updatedTopics = currentPlan.topics.map((t) =>
    t.id === topicId
      ? {
          ...t,
          status: attempt.status,
          lastScore: attempt.score,
          missedConcepts: attempt.missedConcepts,
          lastAttempt: attempt,
        }
      : t
  );

  const waitingRevision = currentPlan.revisions.find(
    (r) => r.topicId === topicId && r.state === 'waiting'
  );
  const time = getLocalISOString(now);
  const activityId = generateStableId('act', currentPlan.activity.length, topic.title);

  // Case 1: Score >= 3 (Okay or Strong)
  if (attempt.score >= 3) {
    const updatedRevisions: RevisionItem[] = waitingRevision
      ? currentPlan.revisions.map((r) =>
          r.id === waitingRevision.id ? { ...r, state: 'done' as const } : r
        )
      : currentPlan.revisions;

    const message = waitingRevision
      ? 'Good. This topic is on track. Your waiting revision session is now marked done.'
      : 'Good. This topic is on track.';

    const entry: AgentActivityEntry = {
      id: activityId,
      time,
      topicId: topic.id,
      topicTitle: topic.title,
      score: attempt.score,
      missedConcepts: attempt.missedConcepts,
      suggestedDate: null,
      noticed: `You scored ${attempt.score} out of 5 in ${topic.title}.`,
      suggestion: waitingRevision
        ? 'No new revision needed. Marked your waiting revision as done.'
        : 'No plan change needed.',
      choice: 'none yet',
    };

    const pendingSuggestion =
      currentPlan.pendingSuggestion?.topicId === topicId
        ? null
        : currentPlan.pendingSuggestion;

    return {
      plan: {
        ...currentPlan,
        topics: updatedTopics,
        revisions: updatedRevisions,
        pendingSuggestion,
        activity: [entry, ...currentPlan.activity],
      },
      outcome: waitingRevision ? 'revision_done' : 'on_track',
      message,
      activityEntry: entry,
    };
  }

  // Case 2: Score <= 2 AND a revision for this topic is already waiting (no duplicate!)
  if (waitingRevision) {
    const formattedWaitDate = formatDisplayDate(waitingRevision.date);
    const missedText =
      attempt.missedConcepts.length > 0 ? attempt.missedConcepts.join(', ') : 'key concepts';
    const message = `A revision for this topic is already in your plan on ${formattedWaitDate}. Finish that retake to update your status.`;

    const entry: AgentActivityEntry = {
      id: activityId,
      time,
      topicId: topic.id,
      topicTitle: topic.title,
      score: attempt.score,
      missedConcepts: attempt.missedConcepts,
      suggestedDate: waitingRevision.date,
      noticed: `You scored ${attempt.score} out of 5 in ${topic.title}. You missed: ${missedText}.`,
      suggestion: `Kept existing revision on ${formattedWaitDate} (no duplicate added).`,
      choice: 'none yet',
    };

    const pendingSuggestion =
      currentPlan.pendingSuggestion?.topicId === topicId
        ? null
        : currentPlan.pendingSuggestion;

    return {
      plan: {
        ...currentPlan,
        topics: updatedTopics,
        pendingSuggestion,
        activity: [entry, ...currentPlan.activity],
      },
      outcome: 'already_waiting',
      message,
      activityEntry: entry,
    };
  }

  // Case 3: Score <= 2 AND no waiting revision -> create one pending suggestion
  const suggestedDate = chooseRevisionDate(
    { ...currentPlan, topics: updatedTopics },
    today
  );
  const formattedSuggested = formatDisplayDate(suggestedDate);
  const missedText =
    attempt.missedConcepts.length > 0 ? attempt.missedConcepts.join(', ') : 'core concepts';

  const entry: AgentActivityEntry = {
    id: activityId,
    time,
    topicId: topic.id,
    topicTitle: topic.title,
    score: attempt.score,
    missedConcepts: attempt.missedConcepts,
    suggestedDate,
    noticed: `You scored ${attempt.score} out of 5 in ${topic.title}. You missed: ${missedText}.`,
    suggestion: `Add a 30-minute revision of ${topic.title} on ${formattedSuggested}.`,
    choice: 'none yet',
  };

  return {
    plan: {
      ...currentPlan,
      topics: updatedTopics,
      pendingSuggestion: {
        topicId: topic.id,
        score: attempt.score,
        missedConcepts: attempt.missedConcepts,
        suggestedDate,
        activityId,
      },
      activity: [entry, ...currentPlan.activity],
    },
    outcome: 'suggest',
    message: entry.suggestion,
    activityEntry: entry,
  };
}

/**
 * Resolves the active pending suggestion with Yes or No.
 * Double-click safe: if there is no pendingSuggestion or it doesn't match, returns plan unchanged.
 */
export function resolvePendingSuggestion(
  currentPlan: Plan,
  choice: 'Yes' | 'No',
  expectedActivityId?: string
): { plan: Plan; changed: boolean; revisionAdded: RevisionItem | null } {
  const pending = currentPlan.pendingSuggestion;
  if (!pending) {
    return { plan: currentPlan, changed: false, revisionAdded: null };
  }
  if (expectedActivityId && pending.activityId !== expectedActivityId) {
    return { plan: currentPlan, changed: false, revisionAdded: null };
  }

  const updatedActivity = currentPlan.activity.map((entry) =>
    entry.id === pending.activityId ? { ...entry, choice } : entry
  );

  if (choice === 'No') {
    return {
      plan: {
        ...currentPlan,
        pendingSuggestion: null,
        activity: updatedActivity,
      },
      changed: true,
      revisionAdded: null,
    };
  }

  // Yes: guard against duplicate waiting revision for the same topic
  const alreadyWaiting = currentPlan.revisions.find(
    (r) => r.topicId === pending.topicId && r.state === 'waiting'
  );
  if (alreadyWaiting) {
    return {
      plan: {
        ...currentPlan,
        pendingSuggestion: null,
        activity: updatedActivity,
      },
      changed: true,
      revisionAdded: null,
    };
  }

  const newRevision: RevisionItem = {
    id: generateStableId('rev', currentPlan.revisions.length, pending.topicId),
    topicId: pending.topicId,
    date: pending.suggestedDate,
    minutes: 30,
    source: 'agent',
    state: 'waiting',
  };

  return {
    plan: {
      ...currentPlan,
      revisions: [...currentPlan.revisions, newRevision],
      pendingSuggestion: null,
      activity: updatedActivity,
    },
    changed: true,
    revisionAdded: newRevision,
  };
}

export function getWaitingRevisionForTopic(plan: Plan, topicId: string): RevisionItem | null {
  return plan.revisions.find((r) => r.topicId === topicId && r.state === 'waiting') ?? null;
}
