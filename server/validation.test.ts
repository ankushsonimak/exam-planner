import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countSentences,
  validateParseSyllabusInput,
  validateParseSyllabusOutput,
  validateRetakeQuizOutput,
  validateTopicContentOutput,
} from './validation';

const VALID_QUIZ = [
  {
    question: 'What does a primary key guarantee in a table?',
    options: ['Unique non-null rows', 'Sorted disk storage', 'Encrypted columns', 'Duplicate keys'],
    correctIndex: 0,
    explanation: 'A primary key uniquely identifies each row and cannot be null.',
    concept: 'Primary key uniqueness',
  },
  {
    question: 'Which normal form removes partial dependencies?',
    options: ['1NF', '2NF', '3NF', 'BCNF'],
    correctIndex: 1,
    explanation: 'Second normal form eliminates partial dependencies on composite keys.',
    concept: 'Second normal form',
  },
  {
    question: 'What ensures all steps of a transaction finish or roll back?',
    options: ['Atomicity', 'Isolation', 'Durability', 'Indexing'],
    correctIndex: 0,
    explanation: 'Atomicity keeps a transaction all-or-nothing.',
    concept: 'Transaction atomicity',
  },
  {
    question: 'Which key links a child table to a parent table?',
    options: ['Candidate key', 'Super key', 'Foreign key', 'Alternate key'],
    correctIndex: 2,
    explanation: 'A foreign key enforces referential integrity between tables.',
    concept: 'Foreign key integrity',
  },
  {
    question: 'Which structure speeds up range queries in databases?',
    options: ['Stack', 'Queue', 'Hash table', 'B+ tree'],
    correctIndex: 3,
    explanation: 'B+ trees keep sorted leaf nodes linked for fast range scans.',
    concept: 'B+ tree range queries',
  },
];

test('validateParseSyllabusInput enforces length bounds', () => {
  assert.equal(validateParseSyllabusInput({ subject: 'DBMS', syllabus: 'too short' }).ok, false);
  assert.equal(
    validateParseSyllabusInput({
      subject: 'DBMS',
      syllabus: 'Unit 1: Introduction to DBMS, ER model, relational algebra, SQL queries.',
    }).ok,
    true
  );
  assert.equal(
    validateParseSyllabusInput({
      subject: 'A'.repeat(81),
      syllabus: 'Unit 1: Introduction to DBMS, ER model, relational algebra, SQL queries.',
    }).ok,
    false
  );
});

test('validateParseSyllabusOutput enforces 5-20 unique topics and allows isSyllabus=false', () => {
  assert.deepEqual(validateParseSyllabusOutput({ isSyllabus: false, topics: [] }), {
    ok: true,
    data: { isSyllabus: false, topics: [] },
  });

  // Fewer than 5 topics rejected
  assert.equal(
    validateParseSyllabusOutput({
      isSyllabus: true,
      topics: [{ title: 'One', unit: 'U1', difficulty: 'Easy' }],
    }).ok,
    false
  );

  // Duplicate titles rejected
  const dup = Array.from({ length: 5 }, (_, i) => ({
    title: i < 2 ? 'ER Model' : `Topic ${i}`,
    unit: 'U1',
    difficulty: 'Easy',
  }));
  assert.equal(validateParseSyllabusOutput({ isSyllabus: true, topics: dup }).ok, false);

  // Valid 5 topics accepted
  const valid = Array.from({ length: 5 }, (_, i) => ({
    title: `Topic ${i + 1}`,
    unit: 'Unit 1',
    difficulty: i % 2 === 0 ? 'Easy' : 'Hard',
  }));
  assert.equal(validateParseSyllabusOutput({ isSyllabus: true, topics: valid }).ok, true);
});

test('countSentences ignores abbreviations and counts two sentences properly', () => {
  assert.equal(
    countSentences(
      'Normalization reduces redundancy, e.g. repeating data. It organizes tables into clear forms.'
    ),
    2
  );
});

test('validateTopicContentOutput rejects banned options and wrong counts', () => {
  const validPayload = {
    notes: {
      summary: 'A relational database stores data in tables. Keys connect tables reliably.',
      keyPoints: ['Point 1.', 'Point 2.', 'Point 3.', 'Point 4.', 'Point 5.'],
      keyTerms: [
        { term: 'Primary Key', meaning: 'Uniquely identifies each row.' },
        { term: 'Foreign Key', meaning: 'References another table primary key.' },
        { term: 'Tuple', meaning: 'A single row in a relation.' },
      ],
      examTip: 'Always state that a primary key cannot contain NULL values.',
    },
    quiz: VALID_QUIZ,
  };
  assert.equal(validateTopicContentOutput(validPayload).ok, true);

  // Banned option phrase
  const banned = structuredClone(validPayload);
  banned.quiz[0].options[3] = 'All of the above';
  assert.equal(validateTopicContentOutput(banned).ok, false);

  // Wrong summary sentence count
  const wrongSummary = structuredClone(validPayload);
  wrongSummary.notes.summary = 'Only one sentence here.';
  assert.equal(validateTopicContentOutput(wrongSummary).ok, false);

  // Wrong keyPoints count
  const wrongPoints = structuredClone(validPayload);
  wrongPoints.notes.keyPoints = ['Only one'];
  assert.equal(validateTopicContentOutput(wrongPoints).ok, false);
});

test('validateRetakeQuizOutput rejects repeated previous questions', () => {
  const res = validateRetakeQuizOutput(
    { quiz: VALID_QUIZ },
    ['What does a primary key guarantee in a table?']
  );
  assert.equal(res.ok, false);

  const ok = validateRetakeQuizOutput(
    { quiz: VALID_QUIZ },
    ['An older unrelated question?']
  );
  assert.equal(ok.ok, true);
});
