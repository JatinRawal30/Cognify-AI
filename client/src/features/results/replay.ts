import type { ChatMessage, SessionDetail, Snapshot, Submission } from '../../shared/types';

// Everything below counts in ms since the problem started.
export type Moment = { key: string; at: number } & (
  | { kind: 'run'; ok: boolean; label: string; tests: string }
  | { kind: 'message'; mine: boolean; hint: boolean; text: string }
);

export type Replay = {
  duration: number;
  frames: { at: number; code: string }[]; // never empty
  points: { at: number; score: number }[]; // empty when there are no snapshots
  threshold: number | null; // the stuck score that makes the interviewer consider a hint
  peak: { at: number; score: number } | null;
  moments: Moment[];
};

const VERDICT: Record<Submission['status'], string> = {
  ok: '',
  compile_error: 'Compile Error',
  runtime_error: 'Runtime Error',
  timeout: 'Time Limit Exceeded',
  memory_limit: 'Memory Limit Exceeded',
  output_limit: 'Output Limit Exceeded',
};

// One timeline out of the three things the server stores: snapshots, runs and the conversation.
// The runs carry code too, so a replay still has something to show after the snapshots expire.
export function buildReplay(s: Pick<SessionDetail, 'startTime' | 'endTime' | 'initialCode' | 'allSubmissions'>, snapshots: Snapshot[], chat: ChatMessage[]): Replay {
  const last = Math.max(s.startTime, ...snapshots.map((x) => x.at), ...s.allSubmissions.map((r) => r.timestamp));
  const duration = Math.max(1000, (s.endTime ?? last) - s.startTime);
  // a reply or a snapshot can be saved just after the end
  const offset = (at: number) => Math.min(duration, Math.max(0, at - s.startTime));

  const frames = [...snapshots, ...s.allSubmissions.map((r) => ({ at: r.timestamp, code: r.code }))]
    .map((f) => ({ at: offset(f.at), code: f.code }))
    .sort((a, b) => a.at - b.at);
  const points = snapshots.map((x) => ({ at: offset(x.at), score: x.stuckIndex }));

  const runs = s.allSubmissions.map((r, i): Moment => {
    const passed = r.testResults.filter((t) => t.passed).length;
    const ok = r.status === 'ok' && passed === r.testResults.length;
    const verdict = r.status !== 'ok' ? VERDICT[r.status] : ok ? 'Accepted' : 'Wrong Answer';
    return {
      key: `run-${i}`, at: offset(r.timestamp), kind: 'run', ok,
      label: `${r.isSubmission ? 'Submit' : 'Run'}: ${verdict}`,
      tests: r.status === 'ok' ? `${passed} / ${r.testResults.length} tests` : '',
    };
  });
  const messages = chat.map((m, i): Moment => ({
    key: `msg-${i}`, at: offset(Date.parse(m.at)), kind: 'message',
    mine: m.role === 'candidate', hint: m.trigger === 'PROACTIVE_GUIDANCE', text: m.text,
  }));

  return {
    duration,
    frames: [{ at: 0, code: s.initialCode ?? '' }, ...frames],
    points: points.length ? [{ at: 0, score: 0 }, ...points] : [],
    threshold: snapshots.find((x) => x.threshold !== null)?.threshold ?? null,
    peak: points.length ? points.reduce((a, b) => (b.score > a.score ? b : a)) : null,
    moments: [...runs, ...messages].sort((a, b) => a.at - b.at), // stable: a question stays before its reply
  };
}

// the newest entry at or before `t`
export const latest = <T extends { at: number }>(list: T[], t: number) => list.findLast((x) => x.at <= t);

// where the time labels go: round minutes, six at most
export function ticks(duration: number) {
  const minutes = duration / 60_000;
  const step = [1, 2, 5, 10, 15, 20, 30].find((n) => minutes / n <= 6) ?? 60;
  return Array.from({ length: Math.floor(minutes / step) + 1 }, (_, i) => i * step * 60_000);
}

// 12:05 into the problem
export function formatClock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// 23 min 5 s
export function formatDuration(ms: number) {
  const s = Math.round(ms / 1000);
  const parts = [s >= 60 && `${Math.floor(s / 60)} min`, (s % 60 > 0 || s === 0) && `${s % 60} s`];
  return parts.filter(Boolean).join(' ');
}
