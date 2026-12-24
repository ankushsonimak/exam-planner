import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  compareYMD,
  diffDays,
  formatDisplayDate,
  getStudyDates,
} from './dates';
import {
  applyQuizResultAndRunAgent,
  buildDaySchedules,
  buildPlan,
  chooseRevisionDate,
  filterTopics,
  getDifficultyMinutes,
  getRevisionDayCount,
  getStatusFromScore,
  getTopicProgress,
  resolvePendingSuggestion,
  scoreQuizAttempt,
  shuffleQuizQuestions,
  validateSetupForm,
} from './planner';
import { parsePersistedState } from './storage';
import type { ParsedTopic, QuizQuestion } from '../types';

const SAMPLE_PARSED: ParsedTopic[] = [
  { title: 'Introduction to DBMS', unit: 'Unit 1', difficulty: 'Easy' },
  { title: 'ER Model', unit: 'Unit 1', difficulty: 'Medium' },
  { title: 'Relational Algebra', unit: 'Unit 2', difficulty: 'Hard' },
  { title: 'SQL Queries and Joins', unit: 'Unit 2', difficulty: 'Medium' },
  { title: 'Normalization 1NF to BCNF', unit: 'Unit 3', difficulty: 'Hard' },
  { title: 'ACID Properties', unit: 'Unit 4', difficulty: 'Easy' },
];

const SAMPLE_QUIZ: QuizQuestion[] = [
  {
    question: 'Q1',
    options: ['A1', 'B1', 'C1', 'D1'],
    correctIndex: 1,
    explanation: 'Because B1.',
    concept: 'Primary key uniqueness',
  },
  {
    question: 'Q2',
    options: ['A2', 'B2', 'C2', 'D2'],
    correctIndex: 2,
    explanation: 'Because C2.',
    concept: 'Foreign key constraint',
  },
  {
    question: 'Q3',
    options: ['A3', 'B3', 'C3', 'D3'],
    correctIndex: 0,
    explanation: 'Because A3.',
    concept: 'Third normal form',
  },
  {
    question: 'Q4',
    options: ['A4', 'B4', 'C4', 'D4'],
    correctIndex: 3,
    explanation: 'Because D4.',
    concept: 'Transaction atomicity',
  },
  {
    question: 'Q5',
    options: ['A5', 'B5', 'C5', 'D5'],
    correctIndex: 1,
    explanation: 'Because B5.',
    concept: 'B plus tree index',
  },
];

test('local date math and formatting avoid UTC shifts', () => {
  assert.equal(addDays('2026-12-24', 10), '2027-01-03');
  assert.equal(diffDays('2026-12-24', '2027-01-03'), 10);
  assert.equal(compareYMD('2026-12-24', '2026-12-25'), -1);
  assert.equal(formatDisplayDate('2026-12-24'), 'Thu, 24 Dec');
  const studyDates = getStudyDates('2026-12-28', '2026-12-24');
  assert.deepEqual(studyDates, ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']);
});

test('revision day rule follows 7+/3-6/1-2 specification', () => {
  assert.equal(getRevisionDayCount(1), 0);
  assert.equal(getRevisionDayCount(2), 0);
  assert.equal(getRevisionDayCount(3), 1);
  assert.equal(getRevisionDayCount(6), 1);
  assert.equal(getRevisionDayCount(7), 2);
  assert.equal(getRevisionDayCount(15), 2);
});

test('difficulty minutes are exact (30/45/60)', () => {
  assert.equal(getDifficultyMinutes('Easy'), 30);
  assert.equal(getDifficultyMinutes('Medium'), 45);
  assert.equal(getDifficultyMinutes('Hard'), 60);
});

test('buildPlan places every topic once, in order, on learning days only, never on/after exam', () => {
  const today = '2026-12-24';
  const examDate = '2027-01-03'; // 10 study days -> 8 learning, 2 revision
  const plan = buildPlan({
    subject: 'DBMS',
    examDate,
    hoursPerDay: 2,
    parsedTopics: SAMPLE_PARSED,
    today,
  });

  assert.equal(plan.timeWarning, false);
  assert.equal(plan.topics.length, SAMPLE_PARSED.length);

  // Check unique IDs & syllabus order
  const ids = new Set(plan.topics.map((t) => t.id));
  assert.equal(ids.size, SAMPLE_PARSED.length);
  for (let i = 0; i < plan.topics.length; i++) {
    assert.equal(plan.topics[i].title, SAMPLE_PARSED[i].title);
    assert.equal(compareYMD(plan.topics[i].dayDate, examDate) < 0, true);
    if (i > 0) {
      assert.equal(compareYMD(plan.topics[i - 1].dayDate, plan.topics[i].dayDate) <= 0, true);
    }
  }

  // Last 2 days are revision days with no new topics
  const schedules = buildDaySchedules(plan, today);
  assert.equal(schedules.length, 10);
  assert.equal(schedules[8].type, 'Revision');
  assert.equal(schedules[9].type, 'Revision');
  assert.equal(schedules[8].topics.length, 0);
  assert.equal(schedules[9].topics.length, 0);
});

test('short-time scaling rounds to nearest 5, never drops below 10, sets timeWarning', () => {
  const today = '2026-12-24';
  const examDate = '2026-12-26'; // 2 study days -> 2 learning, 0 revision
  const manyHard: ParsedTopic[] = Array.from({ length: 15 }, (_, i) => ({
    title: `Hard Topic ${i + 1}`,
    unit: 'Unit 1',
    difficulty: 'Hard',
  }));
  const plan = buildPlan({
    subject: 'Hard Subject',
    examDate,
    hoursPerDay: 1, // 2 * 60 = 120 min total capacity vs 900 min needed -> 8 min raw -> floored to 10
    parsedTopics: manyHard,
    today,
  });

  assert.equal(plan.timeWarning, true);
  for (const t of plan.topics) {
    assert.equal(t.minutes >= 10, true);
    assert.equal(t.minutes % 5, 0);
  }
});

test('setup validation enforces bounds without clearing data', () => {
  const today = '2026-12-24';
  const bad = validateSetupForm(
    {
      subject: '   ',
      syllabus: 'Too short',
      examDate: today,
      hoursPerDay: 9,
    },
    today
  );
  assert.ok(bad.subject);
  assert.ok(bad.syllabus);
  assert.ok(bad.examDate);
  assert.ok(bad.hoursPerDay);

  const ok = validateSetupForm(
    {
      subject: 'Operating Systems',
      syllabus: 'Unit 1: Processes, threads, scheduling, deadlocks, memory management.',
      examDate: addDays(today, 10),
      hoursPerDay: 2,
    },
    today
  );
  assert.deepEqual(ok, {});
});

test('quiz shuffling preserves correct answer and scoring sets exact status', () => {
  const shuffled = shuffleQuizQuestions(SAMPLE_QUIZ, () => 0.3);
  assert.equal(shuffled.length, 5);
  for (let i = 0; i < 5; i++) {
    const origCorrect = SAMPLE_QUIZ[i].options[SAMPLE_QUIZ[i].correctIndex];
    assert.equal(shuffled[i].options[shuffled[i].correctIndex], origCorrect);
  }

  // Score 2 -> Weak, collects 3 missed concepts
  const selected2 = shuffled.map((q, idx) =>
    idx < 2 ? q.correctIndex : (q.correctIndex + 1) % 4
  );
  const attempt2 = scoreQuizAttempt(shuffled, selected2);
  assert.equal(attempt2.score, 2);
  assert.equal(attempt2.status, 'Weak');
  assert.equal(attempt2.missedConcepts.length, 3);

  // Score 3 -> Okay
  assert.equal(getStatusFromScore(3), 'Okay');
  // Score 4 & 5 -> Strong
  assert.equal(getStatusFromScore(4), 'Strong');
  assert.equal(getStatusFromScore(5), 'Strong');
});

test('agent picks least-loaded day among next 3 dates before exam (ties -> earlier)', () => {
  const today = '2026-12-24';
  const plan = buildPlan({
    subject: 'DBMS',
    examDate: '2026-12-30',
    hoursPerDay: 2,
    parsedTopics: SAMPLE_PARSED.slice(0, 5),
    today,
  });

  // Override dates to test exact load comparison
  plan.topics[0].dayDate = '2026-12-25';
  plan.topics[0].minutes = 60;
  plan.topics[1].dayDate = '2026-12-26';
  plan.topics[1].minutes = 30;
  plan.topics[2].dayDate = '2026-12-27';
  plan.topics[2].minutes = 30;
  plan.topics[3].dayDate = '2026-12-24';
  plan.topics[4].dayDate = '2026-12-24';

  // Tie between Dec 26 (30 min) and Dec 27 (30 min) -> picks Dec 26
  assert.equal(chooseRevisionDate(plan, today), '2026-12-26');
});

test('agent workflow: score <= 2 suggests, Yes adds once (double-click safe), retake fails again creates no duplicate, score >= 3 marks done', () => {
  const today = '2026-12-24';
  const basePlan = buildPlan({
    subject: 'DBMS',
    examDate: '2027-01-03',
    hoursPerDay: 2,
    parsedTopics: SAMPLE_PARSED,
    today,
  });
  const topicId = basePlan.topics[0].id;
  const shuffled = shuffleQuizQuestions(SAMPLE_QUIZ, () => 0.1);

  // First low score (2/5)
  const lowSelected = shuffled.map((q, i) => (i < 2 ? q.correctIndex : (q.correctIndex + 1) % 4));
  const lowAttempt = scoreQuizAttempt(shuffled, lowSelected);
  const res1 = applyQuizResultAndRunAgent(basePlan, topicId, lowAttempt, { today });

  assert.equal(res1.outcome, 'suggest');
  assert.ok(res1.plan.pendingSuggestion);
  assert.equal(res1.plan.revisions.length, 0);

  // Approve Yes
  const yes1 = resolvePendingSuggestion(
    res1.plan,
    'Yes',
    res1.plan.pendingSuggestion.activityId
  );
  assert.equal(yes1.changed, true);
  assert.equal(yes1.plan.revisions.length, 1);
  assert.equal(yes1.plan.revisions[0].minutes, 30);
  assert.equal(yes1.plan.revisions[0].source, 'agent');
  assert.equal(yes1.plan.revisions[0].state, 'waiting');
  assert.equal(yes1.plan.pendingSuggestion, null);

  // Simulate double-click Yes -> no duplicate revision added
  const yes2 = resolvePendingSuggestion(
    yes1.plan,
    'Yes',
    res1.plan.pendingSuggestion.activityId
  );
  assert.equal(yes2.changed, false);
  assert.equal(yes2.plan.revisions.length, 1);

  // Retake fails again (score 1/5) while revision is waiting -> NO duplicate suggestion
  const lowSelected2 = shuffled.map((q, i) => (i < 1 ? q.correctIndex : (q.correctIndex + 1) % 4));
  const lowAttempt2 = scoreQuizAttempt(shuffled, lowSelected2);
  const res2 = applyQuizResultAndRunAgent(yes1.plan, topicId, lowAttempt2, { today });
  assert.equal(res2.outcome, 'already_waiting');
  assert.equal(res2.plan.pendingSuggestion, null);
  assert.equal(res2.plan.revisions.length, 1);

  // Retake passes (score 4/5) -> marks waiting revision done, sets Strong
  const highSelected = shuffled.map((q, i) => (i < 4 ? q.correctIndex : (q.correctIndex + 1) % 4));
  const highAttempt = scoreQuizAttempt(shuffled, highSelected);
  const res3 = applyQuizResultAndRunAgent(res2.plan, topicId, highAttempt, { today });
  assert.equal(res3.outcome, 'revision_done');
  assert.equal(res3.plan.revisions[0].state, 'done');
  assert.equal(res3.plan.topics.find((t) => t.id === topicId)?.status, 'Strong');

  // Progress counts Okay + Strong as done
  const progress = getTopicProgress(res3.plan);
  assert.equal(progress.done, 1);
  assert.equal(progress.total, SAMPLE_PARSED.length);

  // Filter Done matches only that topic
  const doneList = filterTopics(res3.plan.topics, 'Done', '', today);
  assert.equal(doneList.length, 1);
  assert.equal(doneList[0].id, topicId);
});

test('corrupted or tampered localStorage falls back cleanly to default state', () => {
  const corrupt = parsePersistedState('{not valid json');
  assert.equal(corrupt.plan, null);
  assert.equal(corrupt.version, 1);

  const wrongVersion = parsePersistedState(JSON.stringify({ version: 99, plan: {} }));
  assert.equal(wrongVersion.plan, null);

  // Tampered dangling revision topicId
  const tamperedRevision = parsePersistedState(
    JSON.stringify({
      version: 1,
      plan: {
        subject: 'DBMS',
        examDate: '2027-01-03',
        hoursPerDay: 2,
        timeWarning: false,
        createdAt: '2026-12-24T10:00:00+05:30',
        topics: [
          {
            id: 't1',
            title: 'ER Model',
            unit: 'Unit 1',
            difficulty: 'Easy',
            minutes: 30,
            dayDate: '2026-12-24',
            status: 'Not started',
            content: null,
            lastScore: null,
            missedConcepts: [],
          },
        ],
        revisions: [
          { id: 'r1', topicId: 'does-not-exist', date: '2026-12-25', minutes: 30, source: 'agent', state: 'waiting' },
        ],
        activity: [],
        pendingSuggestion: null,
      },
      demo: {},
    })
  );
  assert.equal(tamperedRevision.plan, null);

  // Tampered out-of-range score
  const tamperedScore = parsePersistedState(
    JSON.stringify({
      version: 1,
      plan: {
        subject: 'DBMS',
        examDate: '2027-01-03',
        hoursPerDay: 2,
        timeWarning: false,
        createdAt: '2026-12-24T10:00:00+05:30',
        topics: [
          {
            id: 't1',
            title: 'ER Model',
            unit: 'Unit 1',
            difficulty: 'Easy',
            minutes: 30,
            dayDate: '2026-12-24',
            status: 'Strong',
            content: null,
            lastScore: 99,
            missedConcepts: [],
          },
        ],
        revisions: [],
        activity: [],
        pendingSuggestion: null,
      },
      demo: {},
    })
  );
  assert.equal(tamperedScore.plan, null);
});
