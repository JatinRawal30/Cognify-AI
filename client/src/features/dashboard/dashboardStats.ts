// Every number on the dashboard, worked out from what the API returns. No React and no imports that run,
// so `npm run check:dashboard` can test it in plain Node.
import type { Difficulty, InterviewListItem, Language, Level, Rating, SessionListItem } from '../../shared/types';

// one problem of an interview, with the interview it belongs to when that could be worked out
export type Problem = SessionListItem & { interviewId?: string; level?: Level };
// a finished interview as the "Past interviews" table shows it
export type PastInterview = InterviewListItem & {
  number: number; // 1 = your first interview
  problems: Problem[]; // the ones that were started, in the order they were given
  rating?: Rating; // the lowest of its problems' ratings: an interview is as strong as its weakest problem
  hiddenPassed: number;
  hiddenTotal: number;
};

const RANK: Record<Rating, number> = { Fail: 0, Borderline: 1, Pass: 2, 'Strong Pass': 3 };
const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];

export const ratingOf = (p: Problem) => p.interviewSummary?.rating;
export const titleOf = (p: Problem) => p.questionId?.title ?? 'Deleted problem';
export const passed = (r?: Rating) => r === 'Pass' || r === 'Strong Pass';
export const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
export const minutes = (ms: number) => Math.round(ms / 60_000);
export const shortDate = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); // Dec 12

// The sessions list doesn't say which interview a problem belongs to. You can only run one interview at a
// time, so a problem belongs to the interview that was running when the problem started.
// shortcut: wrong for an admin, whose lists hold everyone's work; have the server send interviewId if that matters.
export function linkProblems(sessions: SessionListItem[], interviews: InterviewListItem[]): Problem[] {
  return sessions.map((s) => {
    const i = interviews.find((i) => i.startTime <= s.startTime && s.startTime <= (i.endTime ?? Infinity));
    return i ? { ...s, interviewId: i.interviewId, level: i.level } : s;
  });
}

// `interviews` and `problems` are newest first, as the API sends them. `interviewTotal` is the server's count,
// which can be more than the 50 it returns.
export function summarize(interviews: InterviewListItem[], interviewTotal: number, problems: Problem[], problemTotal: number, now: number) {
  const done = interviews.filter((i) => i.status !== 'active');
  const past = problems.filter((p) => p.status !== 'active');
  const rated = past.filter(ratingOf);
  const timed = done.filter((i) => i.endTime);
  const limits = timed.map((i) => minutes(i.timeLimit));
  const today = new Date(now);
  const thisMonth = (t: number) => new Date(t).getMonth() === today.getMonth() && new Date(t).getFullYear() === today.getFullYear();

  let hiddenPassed = 0;
  let hiddenTotal = 0;
  for (const p of past) {
    hiddenPassed += p.finalResults?.hiddenPassed ?? 0;
    hiddenTotal += p.finalResults?.hiddenTotal ?? 0;
  }

  const languages = new Map<Language, number>();
  for (const p of past) languages.set(p.language, (languages.get(p.language) ?? 0) + 1);

  const best: Partial<Record<Level, Rating>> = {};
  for (const p of rated) {
    const r = ratingOf(p)!;
    if (p.level && (!best[p.level] || RANK[r] > RANK[best[p.level]!])) best[p.level] = r;
  }

  // shortcut: the server returns at most 50 problems, so older interviews whose problems did not come back are left
  // out of the table, and the oldest one shown can be missing its first problem; have the interviews list carry
  // its problems if that matters.
  const pastInterviews: PastInterview[] = interviews.flatMap((i, index) => {
    const own = problems.filter((p) => p.interviewId === i.interviewId).reverse();
    if (i.status === 'active' || (!own.length && problemTotal > problems.length)) return [];
    const ratings = own.map(ratingOf).filter((r): r is Rating => !!r).sort((a, b) => RANK[a] - RANK[b]);
    return [{
      ...i,
      number: interviewTotal - index, // the lists are newest first
      problems: own,
      rating: ratings[0],
      hiddenPassed: own.reduce((sum, p) => sum + (p.finalResults?.hiddenPassed ?? 0), 0),
      hiddenTotal: own.reduce((sum, p) => sum + (p.finalResults?.hiddenTotal ?? 0), 0),
    }];
  });

  return {
    interviewsDone: interviewTotal - (interviews.length - done.length),
    interviewsThisMonth: done.filter((i) => thisMonth(i.startTime)).length,
    ratedCount: rated.length,
    passedCount: rated.filter((p) => passed(ratingOf(p))).length,
    hiddenPassed,
    hiddenTotal,
    averageMinutes: timed.length ? Math.round(timed.reduce((sum, i) => sum + minutes(i.endTime! - i.startTime), 0) / timed.length) : null,
    limitRange: limits.length ? ([Math.min(...limits), Math.max(...limits)] as const) : null,
    latestRating: rated[0] && ratingOf(rated[0]),
    lastThreePassed: rated.length >= 3 && rated.slice(0, 3).every((p) => passed(ratingOf(p))),
    chart: rated.slice(0, 10).reverse(), // oldest to newest
    byDifficulty: DIFFICULTIES.map((difficulty) => {
      const of = rated.filter((p) => p.difficulty === difficulty);
      return { difficulty, done: of.length, passed: of.filter((p) => passed(ratingOf(p))).length };
    }),
    languages: [...languages].sort((a, b) => b[1] - a[1]),
    best,
    past,
    pastInterviews,
  };
}

export type Summary = ReturnType<typeof summarize>;

// the sentence under the greeting
export function ledeFor(s: Summary) {
  if (!s.interviewsDone) return 'Pick a level below to start your first interview.';
  const count = `${s.interviewsDone} interview${s.interviewsDone === 1 ? '' : 's'} done.`;
  if (s.lastThreePassed) return `${count} Your last three were all Pass or better.`;
  return s.latestRating ? `${count} Your latest rating was ${s.latestRating}.` : count;
}
