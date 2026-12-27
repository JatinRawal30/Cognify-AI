// Checks the replay's timeline without a browser: npm run check:replay
import assert from 'node:assert/strict';
import { buildReplay, formatDuration, latest, ticks } from '../src/features/results/replay.ts';
import type { ChatMessage, Snapshot, Submission } from '../src/shared/types.ts';

const START = 1_000_000;
const at = (s: number) => START + s * 1000;
const run = (s: number, code: string, passed: boolean[]): Submission => ({
  code, status: 'ok', output: '', error: null, isSubmission: false, timestamp: at(s),
  testResults: passed.map((p, i) => ({ testId: `public-${i}`, passed: p, input: null, expected: null, actual: null, error: null, executionTime: 0 })),
});
const snap = (s: number, code: string, stuckIndex: number): Snapshot => ({ at: at(s), code, stuckIndex, threshold: 55 });
const chat: ChatMessage[] = [
  { role: 'candidate', text: 'q', at: new Date(at(50)).toISOString() },
  { role: 'interviewer', text: 'a', trigger: 'CANDIDATE_MESSAGE', at: new Date(at(50)).toISOString() },
  { role: 'interviewer', text: 'hint', trigger: 'PROACTIVE_GUIDANCE', at: new Date(at(130)).toISOString() }, // saved after the end
];
const session = { startTime: START, endTime: at(120), initialCode: 'start', allSubmissions: [run(45, 'run', [true, false])] };

const r = buildReplay(session, [snap(30, 'a', 10), snap(60, 'b', 70), snap(90, 'c', 20)], chat);
assert.equal(r.duration, 120_000);
assert.deepEqual([0, 29_999, 30_000, 45_000, 60_000, 120_000].map((t) => latest(r.frames, t)?.code), ['start', 'start', 'a', 'run', 'b', 'c']);
assert.deepEqual(r.peak, { at: 60_000, score: 70 });
assert.deepEqual(r.moments.map((m) => m.kind === 'run' ? m.label : m.text), ['Run: Wrong Answer', 'q', 'a', 'hint']);
assert.equal(r.moments.at(-1)?.at, 120_000, 'never past the end of the timeline');

// snapshots expired: no graph, but the runs still replay
const old = buildReplay(session, [], chat);
assert.deepEqual([old.points, old.peak, old.threshold], [[], null, null]);
assert.equal(latest(old.frames, 120_000)?.code, 'run');

assert.deepEqual(ticks(25 * 60_000).map((t) => t / 60_000), [0, 5, 10, 15, 20, 25]);
assert.deepEqual(ticks(20_000), [0]);
assert.deepEqual([0, 45_000, 60_000, 125_000].map(formatDuration), ['0 s', '45 s', '1 min', '2 min 5 s']);
console.log('replay checks passed');
