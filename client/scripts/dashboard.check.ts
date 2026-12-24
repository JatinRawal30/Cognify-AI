// Checks the dashboard's numbers without a browser: npm run check:dashboard
import assert from 'node:assert/strict';
import { ledeFor, linkProblems, summarize } from '../src/features/dashboard/dashboardStats.ts';
import type { InterviewListItem, Rating, SessionListItem } from '../src/shared/types.ts';

const MIN = 60_000;
const now = new Date(2026, 11, 12, 12).getTime(); // Dec 12 2026
const day = (n: number) => now - n * 24 * 60 * MIN;

const interview = (id: string, start: number, took: number | null, level: InterviewListItem['level'], limit: number): InterviewListItem => ({
  interviewId: id, level, language: 'python', status: took === null ? 'active' : 'completed', startTime: start,
  endTime: took === null ? undefined : start + took * MIN, timeLimit: limit * MIN, solvedCount: 0, problemCount: 2,
});
const problem = (id: string, start: number, difficulty: SessionListItem['difficulty'], rating?: Rating, hidden?: [number, number]): SessionListItem => ({
  sessionId: id, questionId: { _id: id, title: id }, language: id === 'c1' ? 'java' : 'python', difficulty,
  status: rating ? 'submitted' : 'active', startTime: start, endTime: start + 10 * MIN, timeLimit: 40 * MIN,
  finalResults: hidden && { publicPassed: 0, publicTotal: 0, hiddenPassed: hidden[0], hiddenTotal: hidden[1], allPassed: hidden[0] === hidden[1] },
  interviewSummary: { rating },
});

// newest first, like the API: one running interview, two finished ones (one last month)
const interviews = [interview('A', now - 5 * MIN, null, 'hard', 90), interview('B', day(2), 30, 'easy', 40), interview('C', day(40), 50, 'medium', 60)];
const sessions = [
  problem('a1', now - 4 * MIN, 'medium'), // still being solved
  problem('b2', day(2) + 15 * MIN, 'medium', 'Strong Pass', [10, 10]),
  problem('b1', day(2) + 1 * MIN, 'easy', 'Pass', [9, 9]),
  problem('c2', day(40) + 30 * MIN, 'medium', 'Fail', [3, 10]),
  problem('c1', day(40) + 1 * MIN, 'medium', 'Pass', [8, 11]),
  problem('old', day(90), 'hard', 'Borderline'), // from before interviews existed: belongs to none
];

const problems = linkProblems(sessions, interviews);
assert.deepEqual(problems.map((p) => p.interviewId), ['A', 'B', 'B', 'C', 'C', undefined]);
assert.equal(problems[1].level, 'easy');

const s = summarize(interviews, 3, problems, 6, now);
assert.equal(s.interviewsDone, 2, 'the running interview is not done');
assert.equal(s.interviewsThisMonth, 1);
assert.deepEqual([s.passedCount, s.ratedCount], [3, 5]);
assert.deepEqual([s.hiddenPassed, s.hiddenTotal], [30, 40]);
assert.equal(s.averageMinutes, 40);
assert.deepEqual(s.limitRange, [40, 60]);
assert.equal(s.latestRating, 'Strong Pass');
assert.equal(s.lastThreePassed, false, 'the third newest is a Fail');
assert.deepEqual(s.chart.map((p) => p.sessionId), ['old', 'c1', 'c2', 'b1', 'b2'], 'oldest to newest');
assert.deepEqual(s.byDifficulty, [
  { difficulty: 'easy', done: 1, passed: 1 },
  { difficulty: 'medium', done: 3, passed: 2 },
  { difficulty: 'hard', done: 1, passed: 0 },
]);
assert.deepEqual(s.languages, [['python', 4], ['java', 1]]);
assert.deepEqual(s.best, { easy: 'Strong Pass', medium: 'Pass' });
assert.equal(s.past.length, 5);
// the table: finished interviews only, numbered from the first one, problems in the order given
assert.deepEqual(s.pastInterviews.map((i) => [i.interviewId, i.number, i.problems.map((p) => p.sessionId).join()]), [['B', 2, 'b1,b2'], ['C', 1, 'c1,c2']]);
assert.deepEqual(s.pastInterviews.map((i) => [i.rating, i.hiddenPassed, i.hiddenTotal]), [['Pass', 19, 19], ['Fail', 11, 21]], 'rated by the weakest problem');
// only the 3 newest problems came back: interview C's are missing, so C is left out instead of shown empty
assert.deepEqual(summarize(interviews, 3, problems.slice(0, 3), 6, now).pastInterviews.map((i) => i.interviewId), ['B']);
assert.equal(ledeFor(s), '2 interviews done. Your latest rating was Strong Pass.');

const fresh = summarize([], 0, [], 0, now);
assert.deepEqual([fresh.interviewsDone, fresh.averageMinutes, fresh.limitRange, fresh.chart.length], [0, null, null, 0]);
assert.equal(ledeFor(fresh), 'Pick a level below to start your first interview.');

console.log('dashboard numbers: ok');
