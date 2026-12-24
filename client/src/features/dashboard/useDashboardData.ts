import { useEffect, useState } from 'react';
import type { Language, Level } from '../../shared/types';
import { interviewsApi, sessionsApi } from '../results/sessions.api';
import { linkProblems, ratingOf, summarize, titleOf, type Summary } from './dashboardStats';

// the interview that is running right now
export type Running = { level: Level; language: Language; endsAt: number; title: string | null };
// what the newest evaluation said to work on
export type WorkOn = { items: string[]; title: string; at: number; interviewId: string };

type State =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; summary: Summary; running: Running | null; workOn: WorkOn | null };

export function useDashboardData() {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [i, s] = await Promise.all([interviewsApi.list(), sessionsApi.list()]);
        const problems = linkProblems(s.items, i.items);

        const active = i.items.find((x) => x.status === 'active');
        const current = problems.find((p) => p.status === 'active');
        const running = active && { level: active.level, language: active.language, endsAt: active.startTime + active.timeLimit, title: current ? titleOf(current) : null };

        // The lists only carry ratings; the advice itself is in the interview's detail. Waited for here, so the
        // note is on the page from the first frame and nothing jumps sideways when it arrives.
        let workOn: WorkOn | null = null;
        const newest = problems.find((p) => ratingOf(p) && p.interviewId);
        if (newest?.interviewId) {
          const detail = await interviewsApi.get(newest.interviewId).catch(() => null); // the page is fine without the note
          const items = detail?.problems.find((p) => p.sessionId === newest.sessionId)?.interviewSummary?.weaknesses.slice(0, 2) ?? [];
          if (items.length) workOn = { items, title: titleOf(newest), at: newest.endTime ?? newest.startTime, interviewId: newest.interviewId };
        }

        if (live) setState({ status: 'ready', summary: summarize(i.items, i.total, problems, s.total, Date.now()), running: running ?? null, workOn });
      } catch {
        if (live) setState({ status: 'failed' });
      }
    })();
    return () => { live = false; };
  }, [attempt]);

  const retry = () => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  };
  return { state, retry };
}
