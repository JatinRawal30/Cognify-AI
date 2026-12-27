import { useEffect, useMemo, useState } from 'react';
import type { ChatMessage, Rating, SessionDetail, Snapshot } from '../../shared/types';
import d from '../dashboard/dashboard.module.css';
import { buildReplay } from './replay';
import { ReplayCard } from './ReplayCard';
import s from './results.module.css';
import { sessionsApi } from './sessions.api';

const RATING_CLASS: Record<Rating, string> = { 'Strong Pass': s.good, Pass: s.good, Borderline: s.warn, Fail: s.bad };

type Extras = { chat: ChatMessage[] | null; snapshots: Snapshot[] | null }; // null = it couldn't be loaded

// one finished problem: how it went, what to work on, and the replay
export function ProblemResults({ session, gaveUp }: { session: SessionDetail; gaveUp: boolean }) {
  const { sessionId } = session;
  const [extras, setExtras] = useState<Extras | null>(null);

  useEffect(() => {
    let cancelled = false;
    // one failing must not take the other down with it
    Promise.all([sessionsApi.chat(sessionId).catch(() => null), sessionsApi.replay(sessionId).catch(() => null)])
      .then(([chat, snapshots]) => !cancelled && setExtras({ chat, snapshots }));
    return () => { cancelled = true; };
  }, [sessionId]);

  const replay = useMemo(() => extras && buildReplay(session, extras.snapshots ?? [], extras.chat ?? []), [session, extras]);

  let note;
  if (extras && !extras.snapshots) note = "The stuck timeline couldn't be loaded. Refresh the page to try again.";
  else if (extras && !extras.chat) note = "The conversation couldn't be loaded. Refresh the page to try again.";
  else if (extras && !extras.snapshots?.length) {
    note = `No stuck timeline here: it is kept for 30 days, and very short problems have none.${session.allSubmissions.length ? ' You can still step through your runs.' : ''}`;
  }

  const weaknesses = session.interviewSummary?.weaknesses ?? [];

  return (
    <>
      <div className={`${d.row} ${weaknesses.length ? d.rowStart : ''}`}>
        <Evaluation session={session} gaveUp={gaveUp} />
        {weaknesses.length > 0 && (
          <aside className={d.noteCol} aria-labelledby="work-on-h">
            <div className={`${d.note} ${s.note}`}>
              <h2 className={d.noteTitle} id="work-on-h">To work on next time</h2>
              <ul className={`${d.noteList} ${s.noteList}`}>{weaknesses.map((w) => <li key={w}>{w}</li>)}</ul>
            </div>
          </aside>
        )}
      </div>

      {replay
        ? <ReplayCard replay={replay} language={session.language} note={note} />
        : <div className={`${d.placeholder} ${d.phBlock}`} role="status" aria-label="Loading the replay" />}
    </>
  );
}

function Evaluation({ session, gaveUp }: { session: SessionDetail; gaveUp: boolean }) {
  const summary = session.interviewSummary;
  const f = session.finalResults;
  const written = !!summary?.generatedAt;

  let rating;
  if (summary?.rating) rating = <h2 className={`${s.rating} ${RATING_CLASS[summary.rating]}`}>{summary.rating}</h2>;
  else if (session.status === 'interrupted') rating = <h2 className={s.rating}>Not evaluated</h2>;
  else if (gaveUp) rating = <h2 className={s.rating}>Evaluation not available</h2>;
  else rating = <h2 className={`${s.rating} ${s.faded}`} role="status">Writing your evaluation…</h2>;

  return (
    <section className={d.card}>
      <p className={d.kicker}>Interviewer's notes</p>
      {rating}
      <p className={s.tests}>
        {f
          ? `Passed ${f.publicPassed + f.hiddenPassed} of ${f.publicTotal + f.hiddenTotal} tests: ${f.publicPassed} of ${f.publicTotal} visible and ${f.hiddenPassed} of ${f.hiddenTotal} hidden.`
          : 'No solution was graded, so the hidden tests never ran.'}
      </p>
      {session.status === 'interrupted' && (
        <p className={s.faded}>A server problem stopped this interview, so it wasn't evaluated. This doesn't count against you.</p>
      )}
      {written && summary.summary && <p className={s.summary}>{summary.summary}</p>}
      {written && summary.strengths.length > 0 && (
        <>
          <h3 className={d.miniHead}>Went well</h3>
          <ul className={s.strengths}>{summary.strengths.map((x) => <li key={x}>{x}</li>)}</ul>
        </>
      )}
      {summary?.fallbackUsed && (
        <p className={s.faded}>The AI interviewer was unavailable, so these notes are based on your test results only.</p>
      )}
    </section>
  );
}
