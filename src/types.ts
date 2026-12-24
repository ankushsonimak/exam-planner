export type Difficulty = 'Easy' | 'Medium' | 'Hard';

export type TopicStatus = 'Not started' | 'Weak' | 'Okay' | 'Strong';

export interface ParsedTopic {
  title: string;
  unit: string;
  difficulty: Difficulty;
}

export interface KeyTerm {
  term: string;
  meaning: string;
}

export interface TopicNotes {
  summary: string;
  keyPoints: string[];
  keyTerms: KeyTerm[];
  examTip: string;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  concept: string;
}

export interface TopicContent {
  notes: TopicNotes;
  quiz: QuizQuestion[];
}

export interface ShuffledQuizQuestion {
  question: string;
  options: string[];
  /** Index inside `options` that corresponds to the correct answer */
  correctIndex: number;
  explanation: string;
  concept: string;
}

export interface QuizAttemptAnswer {
  question: string;
  options: string[];
  selectedIndex: number;
  correctIndex: number;
  explanation: string;
  concept: string;
  isCorrect: boolean;
}

export interface QuizAttempt {
  score: number;
  status: TopicStatus;
  missedConcepts: string[];
  answers: QuizAttemptAnswer[];
  takenAt: string;
}

export interface Topic {
  id: string;
  title: string;
  unit: string;
  difficulty: Difficulty;
  minutes: number;
  dayDate: string; // Local YYYY-MM-DD
  status: TopicStatus;
  content: TopicContent | null;
  lastScore: number | null;
  missedConcepts: string[];
  lastAttempt?: QuizAttempt | null;
  understoodPoints?: boolean[];
}

export interface RevisionItem {
  id: string;
  topicId: string;
  date: string; // Local YYYY-MM-DD
  minutes: 30;
  source: 'agent';
  state: 'waiting' | 'done';
}

export type AgentChoice = 'Yes' | 'No' | 'none yet';

export interface AgentActivityEntry {
  id: string;
  time: string; // Local ISO-like string
  topicId: string;
  topicTitle: string;
  score: number;
  missedConcepts: string[];
  suggestedDate: string | null;
  noticed: string;
  suggestion: string;
  choice: AgentChoice;
}

export interface PendingSuggestion {
  topicId: string;
  score: number;
  missedConcepts: string[];
  suggestedDate: string; // Local YYYY-MM-DD
  activityId: string;
}

export interface Plan {
  subject: string;
  examDate: string; // Local YYYY-MM-DD
  hoursPerDay: number;
  topics: Topic[];
  revisions: RevisionItem[];
  activity: AgentActivityEntry[];
  pendingSuggestion: PendingSuggestion | null;
  timeWarning: boolean;
  createdAt: string;
}

export interface DemoProgress {
  triedSample: boolean;
  madePlan: boolean;
  openedTopic: boolean;
  finishedQuiz: boolean;
  answeredAgent: boolean;
  dismissed: boolean;
  collapsed: boolean;
}

export interface PersistedState {
  version: 1;
  plan: Plan | null;
  demo: DemoProgress;
}

export type Screen = 'setup' | 'plan' | 'topic';

export type PlanFilter = 'All' | 'Today' | 'Weak' | 'Not started' | 'Done';

export interface DaySchedule {
  date: string; // Local YYYY-MM-DD
  type: 'Learning' | 'Revision' | 'Light day';
  topics: Topic[];
  revisionRefs: Topic[]; // Ordered Weak + Not started, then Okay (never Strong)
  agentRevisions: RevisionItem[];
  learningMinutes: number;
  agentRevisionMinutes: number;
  totalMinutes: number;
  budgetMinutes: number;
}

export interface AgentEvaluationResult {
  plan: Plan;
  outcome: 'on_track' | 'revision_done' | 'suggest' | 'already_waiting';
  message: string;
  activityEntry: AgentActivityEntry;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'warning';
}

export interface ApiErrorPayload {
  error: string;
  code:
    | 'RATE_LIMIT'
    | 'MISSING_KEY'
    | 'TIMEOUT'
    | 'VALIDATION_ERROR'
    | 'INVALID_AI_OUTPUT'
    | 'UPSTREAM_ERROR'
    | 'NETWORK_ERROR';
}

export interface ParseSyllabusResponse {
  isSyllabus: boolean;
  topics: ParsedTopic[];
}

export interface TopicContentResponse {
  notes: TopicNotes;
  quiz: QuizQuestion[];
}

export interface RetakeQuizResponse {
  quiz: QuizQuestion[];
}
