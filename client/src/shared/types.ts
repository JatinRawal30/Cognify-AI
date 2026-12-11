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
  finalResults?: { publicPassed: number; publicTotal: number; hiddenPassed: number; hiddenTotal: number; allPassed: boolean }; // submit only
};

export type ChatMessage = {
  role: 'candidate' | 'interviewer';
  text: string;
  trigger?: 'CANDIDATE_MESSAGE' | 'CODE_RUN' | 'PROACTIVE_GUIDANCE' | 'GUARD'; // interviewer messages only
  at: string; // ISO date
};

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
