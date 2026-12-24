export type Difficulty = 'Easy' | 'Medium' | 'Hard';

export interface ValidatedTopic {
  title: string;
  unit: string;
  difficulty: Difficulty;
}

export interface ValidatedParseSyllabusOutput {
  isSyllabus: boolean;
  topics: ValidatedTopic[];
}

export interface ValidatedKeyTerm {
  term: string;
  meaning: string;
}

export interface ValidatedNotes {
  summary: string;
  keyPoints: string[];
  keyTerms: ValidatedKeyTerm[];
  examTip: string;
}

export interface ValidatedQuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  concept: string;
}

export interface ValidatedTopicContentOutput {
  notes: ValidatedNotes;
  quiz: ValidatedQuizQuestion[];
}

export interface ValidatedRetakeQuizOutput {
  quiz: ValidatedQuizQuestion[];
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: string };

const SUBJECT_MAX = 80;
const SYLLABUS_MIN = 40;
const SYLLABUS_MAX = 8000;
const TOPIC_TITLE_MAX = 120;
const UNIT_MAX = 120;

const DIFFICULTIES = new Set<string>(['Easy', 'Medium', 'Hard']);
const BANNED_OPTION_RE = /\b(all|none)\s+of\s+the\s+above\b/i;

function isNonEmptyString(value: unknown, maxLen: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLen;
}

/**
 * Counts sentences reasonably while ignoring common abbreviations and decimals.
 */
export function countSentences(text: string): number {
  const cleaned = text
    .trim()
    .replace(/\b(e\.g|i\.e|etc|vs|Dr|Mr|Mrs|Ms|Prof|St|Fig|No)\./gi, '$1')
    .replace(/(\d)\.(\d)/g, '$1$2');
  const matches = cleaned.match(/[.!?]+(?=\s|$)/g);
  return matches ? matches.length : cleaned.length > 0 ? 1 : 0;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function validateParseSyllabusInput(
  body: unknown
): ValidationResult<{ subject: string; syllabus: string }> {
  if (!body || typeof body !== 'object') {
    return { ok: false, reason: 'Request body must be a JSON object.' };
  }
  const obj = body as Record<string, unknown>;
  const subject = typeof obj.subject === 'string' ? obj.subject.trim() : '';
  const syllabusRaw = typeof obj.syllabus === 'string' ? obj.syllabus : '';
  const syllabus = syllabusRaw.trim();

  if (!subject) return { ok: false, reason: 'Subject name is required.' };
  if (subject.length > SUBJECT_MAX) {
    return { ok: false, reason: `Subject name must be ${SUBJECT_MAX} characters or fewer.` };
  }
  if (syllabus.length < SYLLABUS_MIN) {
    return { ok: false, reason: `Syllabus must be at least ${SYLLABUS_MIN} characters.` };
  }
  if (syllabusRaw.length > SYLLABUS_MAX) {
    return { ok: false, reason: `Syllabus must be ${SYLLABUS_MAX} characters or fewer.` };
  }
  return { ok: true, data: { subject, syllabus } };
}

export function validateTopicContentInput(
  body: unknown
): ValidationResult<{ subject: string; topicTitle: string; unit: string }> {
  if (!body || typeof body !== 'object') {
    return { ok: false, reason: 'Request body must be a JSON object.' };
  }
  const obj = body as Record<string, unknown>;
  const subject = typeof obj.subject === 'string' ? obj.subject.trim() : '';
  const topicTitle = typeof obj.topicTitle === 'string' ? obj.topicTitle.trim() : '';
  const unit = typeof obj.unit === 'string' ? obj.unit.trim() : '';

  if (!subject || subject.length > SUBJECT_MAX) {
    return { ok: false, reason: 'Valid subject name is required.' };
  }
  if (!topicTitle || topicTitle.length > TOPIC_TITLE_MAX) {
    return { ok: false, reason: 'Valid topic title is required.' };
  }
  if (unit.length > UNIT_MAX) {
    return { ok: false, reason: 'Unit label is too long.' };
  }
  return { ok: true, data: { subject, topicTitle, unit } };
}

export function validateRetakeQuizInput(
  body: unknown
): ValidationResult<{
  subject: string;
  topicTitle: string;
  unit: string;
  missedConcepts: string[];
  previousQuestions: string[];
}> {
  const base = validateTopicContentInput(body);
  if (!base.ok) return base;
  const obj = body as Record<string, unknown>;

  const missedRaw = Array.isArray(obj.missedConcepts) ? obj.missedConcepts : [];
  const prevRaw = Array.isArray(obj.previousQuestions) ? obj.previousQuestions : [];

  const missedConcepts = missedRaw
    .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
    .map((c) => c.trim().slice(0, 80))
    .slice(0, 10);

  const previousQuestions = prevRaw
    .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
    .map((q) => q.trim().slice(0, 400))
    .slice(0, 10);

  return {
    ok: true,
    data: {
      ...base.data,
      missedConcepts,
      previousQuestions,
    },
  };
}

export function validateParseSyllabusOutput(
  raw: unknown
): ValidationResult<ValidatedParseSyllabusOutput> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'Output must be an object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.isSyllabus !== 'boolean') {
    return { ok: false, reason: 'isSyllabus must be a boolean.' };
  }
  if (!obj.isSyllabus) {
    return { ok: true, data: { isSyllabus: false, topics: [] } };
  }
  if (!Array.isArray(obj.topics)) {
    return { ok: false, reason: 'topics must be an array.' };
  }
  if (obj.topics.length < 5 || obj.topics.length > 20) {
    return { ok: false, reason: `topics must contain 5 to 20 items (got ${obj.topics.length}).` };
  }

  const seenTitles = new Set<string>();
  const topics: ValidatedTopic[] = [];

  for (let i = 0; i < obj.topics.length; i++) {
    const item = obj.topics[i];
    if (!item || typeof item !== 'object') {
      return { ok: false, reason: `Topic ${i + 1} must be an object.` };
    }
    const t = item as Record<string, unknown>;
    if (!isNonEmptyString(t.title, TOPIC_TITLE_MAX - 1)) {
      return {
        ok: false,
        reason: `Topic ${i + 1} title must be non-empty and under ${TOPIC_TITLE_MAX} characters.`,
      };
    }
    const title = t.title.trim();
    const normTitle = title.toLowerCase();
    if (seenTitles.has(normTitle)) {
      return { ok: false, reason: `Duplicate topic title: "${title}".` };
    }
    seenTitles.add(normTitle);

    const unit = typeof t.unit === 'string' ? t.unit.trim().slice(0, UNIT_MAX) : '';
    if (typeof t.difficulty !== 'string' || !DIFFICULTIES.has(t.difficulty)) {
      return {
        ok: false,
        reason: `Topic ${i + 1} difficulty must be Easy, Medium, or Hard.`,
      };
    }
    topics.push({
      title,
      unit,
      difficulty: t.difficulty as Difficulty,
    });
  }

  return { ok: true, data: { isSyllabus: true, topics } };
}

export function validateQuizArray(
  rawQuiz: unknown,
  options?: { previousQuestions?: string[] }
): ValidationResult<ValidatedQuizQuestion[]> {
  if (!Array.isArray(rawQuiz)) {
    return { ok: false, reason: 'quiz must be an array.' };
  }
  if (rawQuiz.length !== 5) {
    return { ok: false, reason: `quiz must contain exactly 5 questions (got ${rawQuiz.length}).` };
  }

  const prevSet = new Set(
    (options?.previousQuestions ?? []).map((q) => q.trim().toLowerCase())
  );
  const seenQuestions = new Set<string>();
  const quiz: ValidatedQuizQuestion[] = [];

  for (let i = 0; i < rawQuiz.length; i++) {
    const item = rawQuiz[i];
    if (!item || typeof item !== 'object') {
      return { ok: false, reason: `Question ${i + 1} must be an object.` };
    }
    const q = item as Record<string, unknown>;
    if (!isNonEmptyString(q.question, 360)) {
      return { ok: false, reason: `Question ${i + 1} text is empty or too long.` };
    }
    const question = q.question.trim();
    const qNorm = question.toLowerCase();
    if (seenQuestions.has(qNorm)) {
      return { ok: false, reason: `Duplicate quiz question at index ${i + 1}.` };
    }
    if (prevSet.has(qNorm)) {
      return { ok: false, reason: `Question ${i + 1} repeats a previous question.` };
    }
    seenQuestions.add(qNorm);

    if (!Array.isArray(q.options) || q.options.length !== 4) {
      return { ok: false, reason: `Question ${i + 1} must have exactly 4 options.` };
    }

    const seenOpts = new Set<string>();
    const opts: string[] = [];
    for (let j = 0; j < 4; j++) {
      const optRaw = q.options[j];
      if (!isNonEmptyString(optRaw, 240)) {
        return { ok: false, reason: `Question ${i + 1} option ${j + 1} is empty or too long.` };
      }
      const opt = optRaw.trim();
      if (BANNED_OPTION_RE.test(opt)) {
        return {
          ok: false,
          reason: `Question ${i + 1} must not use "all of the above" or "none of the above".`,
        };
      }
      const optNorm = opt.toLowerCase();
      if (seenOpts.has(optNorm)) {
        return { ok: false, reason: `Question ${i + 1} has duplicate options.` };
      }
      seenOpts.add(optNorm);
      opts.push(opt);
    }

    if (
      typeof q.correctIndex !== 'number' ||
      !Number.isInteger(q.correctIndex) ||
      q.correctIndex < 0 ||
      q.correctIndex > 3
    ) {
      return { ok: false, reason: `Question ${i + 1} correctIndex must be 0, 1, 2, or 3.` };
    }

    if (!isNonEmptyString(q.explanation, 380)) {
      return { ok: false, reason: `Question ${i + 1} explanation is empty or too long.` };
    }

    if (!isNonEmptyString(q.concept, 70)) {
      return { ok: false, reason: `Question ${i + 1} concept is empty or too long.` };
    }
    const concept = q.concept.trim();
    const conceptWords = countWords(concept);
    if (conceptWords < 2 || conceptWords > 5) {
      return {
        ok: false,
        reason: `Question ${i + 1} concept must be 2 to 5 words (got ${conceptWords}: "${concept}").`,
      };
    }

    quiz.push({
      question,
      options: opts,
      correctIndex: q.correctIndex,
      explanation: q.explanation.trim(),
      concept,
    });
  }

  return { ok: true, data: quiz };
}

export function validateTopicContentOutput(
  raw: unknown
): ValidationResult<ValidatedTopicContentOutput> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'Output must be an object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (!obj.notes || typeof obj.notes !== 'object') {
    return { ok: false, reason: 'notes object is required.' };
  }
  const notesObj = obj.notes as Record<string, unknown>;

  if (!isNonEmptyString(notesObj.summary, 600)) {
    return { ok: false, reason: 'notes.summary must be a non-empty string.' };
  }
  const summary = notesObj.summary.trim();
  const sentenceCount = countSentences(summary);
  if (sentenceCount !== 2) {
    return {
      ok: false,
      reason: `notes.summary must be exactly 2 sentences (got ${sentenceCount}).`,
    };
  }

  if (!Array.isArray(notesObj.keyPoints) || notesObj.keyPoints.length !== 5) {
    return { ok: false, reason: 'notes.keyPoints must contain exactly 5 items.' };
  }
  const keyPoints: string[] = [];
  for (let i = 0; i < 5; i++) {
    if (!isNonEmptyString(notesObj.keyPoints[i], 320)) {
      return { ok: false, reason: `notes.keyPoints[${i}] is empty or too long.` };
    }
    keyPoints.push((notesObj.keyPoints[i] as string).trim());
  }

  if (
    !Array.isArray(notesObj.keyTerms) ||
    notesObj.keyTerms.length < 3 ||
    notesObj.keyTerms.length > 5
  ) {
    return { ok: false, reason: 'notes.keyTerms must contain 3 to 5 items.' };
  }
  const seenTerms = new Set<string>();
  const keyTerms: ValidatedKeyTerm[] = [];
  for (let i = 0; i < notesObj.keyTerms.length; i++) {
    const item = notesObj.keyTerms[i];
    if (!item || typeof item !== 'object') {
      return { ok: false, reason: `notes.keyTerms[${i}] must be an object.` };
    }
    const kt = item as Record<string, unknown>;
    if (!isNonEmptyString(kt.term, 80) || !isNonEmptyString(kt.meaning, 280)) {
      return { ok: false, reason: `notes.keyTerms[${i}] requires non-empty term and meaning.` };
    }
    const term = kt.term.trim();
    const norm = term.toLowerCase();
    if (seenTerms.has(norm)) {
      return { ok: false, reason: `Duplicate key term: "${term}".` };
    }
    seenTerms.add(norm);
    keyTerms.push({ term, meaning: kt.meaning.trim() });
  }

  if (!isNonEmptyString(notesObj.examTip, 420)) {
    return { ok: false, reason: 'notes.examTip must be a non-empty string.' };
  }

  const quizRes = validateQuizArray(obj.quiz);
  if (!quizRes.ok) return quizRes;

  return {
    ok: true,
    data: {
      notes: {
        summary,
        keyPoints,
        keyTerms,
        examTip: notesObj.examTip.trim(),
      },
      quiz: quizRes.data,
    },
  };
}

export function validateRetakeQuizOutput(
  raw: unknown,
  previousQuestions: string[]
): ValidationResult<ValidatedRetakeQuizOutput> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'Output must be an object.' };
  }
  const obj = raw as Record<string, unknown>;
  const quizRes = validateQuizArray(obj.quiz, { previousQuestions });
  if (!quizRes.ok) return quizRes;
  return { ok: true, data: { quiz: quizRes.data } };
}
