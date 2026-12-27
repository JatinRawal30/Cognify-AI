export type User = {
  id: string;
  name: string;
  email: string;
  role: 'candidate' | 'admin';
};

export type Language = 'python' | 'javascript' | 'java' | 'c' | 'cpp';
export type Difficulty = 'easy' | 'medium' | 'hard';

export type QuestionListItem = {
  _id: string;
  title: string;
  shortDescription: string;
  difficulty: { label: Difficulty; numeric: number };
  concepts: string[];
};

export type Question = QuestionListItem & {
  fullQuestion: string; // plain text with \n line breaks
  canonicalSkeleton: Record<Language, string>;
  functionName: Record<Language, string>;
  publicTests: { input: Record<string, unknown>; output: unknown; explanation?: string }[];
  constraints: { timeMs: number; memoryMb: number };
  edgeCases: string[];
  orderInsensitive: boolean;
};

// run-result / submit-result over the socket. Hidden tests come back with input, expected, actual and error as null.
export type TestResult = {
  testId: string; // 'public-0', 'hidden-2', ...
  passed: boolean;
  input: Record<string, unknown> | null;
  expected: unknown;
  actual: unknown;
  error: string | null;
  executionTime: number;
};

export type RunResult = {
  status: 'ok' | 'compile_error' | 'runtime_error' | 'timeout' | 'memory_limit' | 'output_limit';
  error: string | null;
  output: string; // the candidate's own prints
  testResults: TestResult[];
  passed: number;
  total: number;
  durationMs: number;
  finalResults?: FinalResults; // submit only
};

export type FinalResults = { publicPassed: number; publicTotal: number; hiddenPassed: number; hiddenTotal: number; allPassed: boolean };

// ---- results: GET /api/sessions and /api/sessions/:sessionId ----
export type SessionStatus = 'active' | 'submitted' | 'timeout' | 'abandoned' | 'interrupted';
export type Rating = 'Strong Pass' | 'Pass' | 'Borderline' | 'Fail';

export type SessionListItem = {
  sessionId: string;
  questionId: { _id: string; title: string } | null; // null if the question was deleted since
  language: Language;
  difficulty: Difficulty;
  status: SessionStatus;
  startTime: number;
  endTime?: number;
  timeLimit: number; // ms
  finalResults?: FinalResults;
  interviewSummary?: { rating?: Rating };
};

// ---- interviews: 2 problems on one clock, picked by level ----
export type Level = 'easy' | 'medium' | 'hard' | 'extreme';
export type InterviewStatus = 'active' | 'completed' | 'timeout' | 'abandoned' | 'interrupted';

// sent with every problem over the socket
export type InterviewInfo = { interviewId: string; level: Level; problemIndex: number; problemCount: number; timeLimit: number };

export type InterviewListItem = {
  interviewId: string;
  level: Level;
  language: Language;
  status: InterviewStatus;
  startTime: number;
  endTime?: number;
  timeLimit: number;
  solvedCount: number;
  problemCount: number;
};

export type InterviewDetail = InterviewListItem & { problems: SessionDetail[] }; // one session per problem started

// one Run, or the final Submit
export type Submission = Pick<RunResult, 'status' | 'output' | 'error' | 'testResults'> & {
  code: string;
  isSubmission: boolean;
  timestamp: number;
};

export type InterviewSummary = {
  summary?: string;
  strengths: string[];
  weaknesses: string[];
  rating?: Rating;
  generatedAt?: string; // present once the evaluation is written
  fallbackUsed?: boolean; // the LLM was unavailable; built from the numbers only
};

export type SessionDetail = Omit<SessionListItem, 'questionId' | 'interviewSummary'> & {
  problemIndex: number;
  questionId: { _id: string; title: string } | null;
  initialCode?: string;
  allSubmissions: Submission[]; // oldest first
  interviewSummary?: InterviewSummary;
};

export type ChatMessage = {
  role: 'candidate' | 'interviewer';
  text: string;
  trigger?: 'CANDIDATE_MESSAGE' | 'CODE_RUN' | 'PROACTIVE_GUIDANCE' | 'PASTE_DETECTED' | 'GUARD'; // interviewer messages only
  at: string; // ISO date
};

// GET /api/replay/:sessionId: one every 30 s while the problem was open, oldest first. Empty after 30 days.
export type Snapshot = { at: number; code: string; stuckIndex: number; threshold: number | null };

// the server's error body: { error, code?, details? }
export class ApiError extends Error {
  status: number;
  code?: string;
  details?: { field: string; message: string }[];

  constructor(status: number, body: { error?: string; code?: string; details?: { field: string; message: string }[] }) {
    super(body.error ?? 'Request failed');
    this.status = status;
    this.code = body.code;
    this.details = body.details;
  }
}
