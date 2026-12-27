import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Avatar } from '../../shared/Avatar';
import { Logo } from '../../shared/Logo';
import { ApiError, type InterviewDetail, type InterviewStatus, type SessionDetail, type SessionStatus } from '../../shared/types';
import { useAuth } from '../auth/auth.context';
import d from '../dashboard/dashboard.module.css';
import { LevelPill, RatingBadge } from '../dashboard/pills';
import { HomeFooter } from '../home/HomeFooter';
import { LANGUAGES, LEVEL_NAMES } from '../interview/names';
import { ProblemResults } from './ProblemResults';
import { formatDuration } from './replay';
import s from './results.module.css';
import { interviewsApi } from './sessions.api';

const POLL_MS = 3_000;
const MAX_POLLS = 20; // about a minute; the evaluation usually takes 3-30 s

const STATUS: Record<SessionStatus | InterviewStatus, string> = {
  active: 'In progress',
  submitted: 'Submitted',
  completed: 'Completed',
  timeout: 'Time ran out',
  abandoned: 'Ended early',
  interrupted: 'Stopped by a server problem',
};

// an evaluation is written in the background after each problem ends; interrupted problems never get one
const awaitingEvaluation = (p: SessionDetail) => !p.interviewSummary?.generatedAt && p.status !== 'interrupted' && p.status !== 'active';

export default function ResultsPage() {
  const { interviewId = '' } = useParams();
  const { user } = useAuth();
  const [interview, setInterview] = useState<InterviewDetail | null>(null);
  const [error, setError] = useState('');
  const [gaveUp, setGaveUp] = useState(false); // an evaluation didn't arrive in time

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let polls = 0;

    // keep asking until every problem's evaluation is there
    async function load() {
      try {
        const detail = await interviewsApi.get(interviewId);
        if (cancelled) return;
        setInterview(detail);
        const waiting = detail.problems.some(awaitingEvaluation);
        if (waiting && ++polls < MAX_POLLS) timer = setTimeout(load, POLL_MS);
        else if (waiting) setGaveUp(true);
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Could not reach the server');
      }
    }
    load();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [interviewId]);

  return (
    <div className={`${d.page} ${s.page}`} data-theme="room">
      <div className={d.nav}>
        <div className={`${d.wrap} ${d.navRow}`}>
          <Link to="/dashboard" aria-label="Cognify, go to dashboard"><Logo height={32} /></Link>
          <div className={d.navRight}>
            <Link to="/dashboard" className={`${d.btn} ${d.btnText}`}>← Dashboard</Link>
            {user && <span className={d.who}><Avatar name={user.name} /><span>{user.name}</span></span>}
          </div>
        </div>
      </div>

      <main className={d.wrap}>
        {error ? (
          <div className={`${d.card} ${d.message} ${s.alone}`} role="alert">
            <p>{error}</p>
            <Link to="/dashboard" className={`${d.btn} ${d.btnGhost}`}>Back to dashboard</Link>
          </div>
        ) : !interview ? (
          <div className={`${d.placeholder} ${d.phBlock} ${s.alone}`} role="status" aria-label="Loading results" />
        ) : (
          <InterviewResults key={interview.interviewId} interview={interview} gaveUp={gaveUp} />
        )}
      </main>

      <HomeFooter />
    </div>
  );
}

function InterviewResults({ interview: i, gaveUp }: { interview: InterviewDetail; gaveUp: boolean }) {
  const [selected, setSelected] = useState(0);
  const notReached = Array.from({ length: i.problemCount - i.problems.length }, (_, k) => i.problems.length + k);
  const problem = i.problems[selected];

  return (
    <>
      <header className={s.head}>
        <p className={d.kicker}>{LEVEL_NAMES[i.level]} interview · {LANGUAGES[i.language]} · {new Date(i.startTime).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</p>
        {i.status === 'active' ? (
          <h1 className={d.hello}>Interview in progress</h1>
        ) : (
          <h1 className={d.hello}>
            You solved{' '}
            <span className={d.stroke}>
              {i.solvedCount} of {i.problemCount}.
              <svg viewBox="0 0 200 18" preserveAspectRatio="none" aria-hidden="true"><path d="M4 12 C 50 5, 100 4, 140 8 S 185 13, 196 7" /></svg>
            </span>
          </h1>
        )}
        <p className={d.lede}>
          {STATUS[i.status]}.{i.endTime && ` You used ${formatDuration(i.endTime - i.startTime)} of ${formatDuration(i.timeLimit)}.`}
        </p>
        {i.status === 'active' && <Link className={`${d.btn} ${d.btnGo} ${s.resume}`} to="/interview">Go back to it</Link>}
      </header>

      <ul className={s.problems} aria-label="Problems in this interview">
        {i.problems.map((p, n) => (
          <li key={p.sessionId}>
            <button className={s.problem} aria-pressed={n === selected} onClick={() => setSelected(n)}>
              <span className={s.problemTop}>
                <span className={d.kicker}>Problem {n + 1}</span>
                <LevelPill level={p.difficulty} />
                {p.interviewSummary?.rating && <span className={s.problemRating}><RatingBadge rating={p.interviewSummary.rating} /></span>}
              </span>
              <span className={s.problemTitle}>{p.questionId?.title ?? 'Deleted question'}</span>
              <span className={s.problemMeta}>
                {STATUS[p.status]}
                {p.endTime && ` · ${formatDuration(p.endTime - p.startTime)}`}
                {p.finalResults && ` · ${p.finalResults.publicPassed + p.finalResults.hiddenPassed} / ${p.finalResults.publicTotal + p.finalResults.hiddenTotal} tests`}
              </span>
            </button>
          </li>
        ))}
        {notReached.map((n) => (
          <li key={n} className={`${s.problem} ${s.notReached}`}>
            <span className={s.problemTop}><span className={d.kicker}>Problem {n + 1}</span></span>
            <span className={s.problemTitle}>Not reached</span>
            <span className={s.problemMeta}>The interview ended before this one started.</span>
          </li>
        ))}
      </ul>

      {problem && (problem.status === 'active'
        ? <div className={`${d.card} ${d.message}`}><p>The evaluation and replay will be here once you finish this problem.</p></div>
        : <ProblemResults key={problem.sessionId} session={problem} gaveUp={gaveUp} />)}
    </>
  );
}
