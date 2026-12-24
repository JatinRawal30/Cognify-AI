import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Avatar } from '../../shared/Avatar';
import { ApiError, type ChatMessage, type InterviewDetail, type InterviewStatus, type Rating, type SessionDetail, type SessionStatus, type Submission } from '../../shared/types';
import { useAuth } from '../auth/auth.context';
import { LANGUAGES, LEVEL_NAMES } from '../interview/names';
import { interviewsApi, sessionsApi } from './sessions.api';
import styles from './results.module.css';
import { Logo } from '../../shared/Logo';

const POLL_MS = 3_000;
const MAX_POLLS = 20; // about a minute; the evaluation usually takes 3-30 s

const STATUS: Record<SessionStatus, string> = {
  active: 'In progress',
  submitted: 'Submitted',
  timeout: 'Time ran out',
  abandoned: 'Ended early',
  interrupted: 'Stopped by a server restart',
};

const RATING_CLASS: Record<Rating, string> = {
  'Strong Pass': styles.good,
  Pass: styles.good,
  Borderline: styles.warn,
  Fail: styles.bad,
};

const VERDICT: Record<Submission['status'], string> = {
  ok: '',
  compile_error: 'Compile Error',
  runtime_error: 'Runtime Error',
  timeout: 'Time Limit Exceeded',
  memory_limit: 'Memory Limit Exceeded',
  output_limit: 'Output Limit Exceeded',
};

const INTERVIEW_STATUS: Record<InterviewStatus, string> = {
  active: 'In progress',
  completed: 'Completed',
  timeout: 'Time ran out',
  abandoned: 'Ended early',
  interrupted: 'Stopped by a server restart',
};

// an evaluation is written in the background after each problem ends; interrupted problems never get one
const awaitingEvaluation = (p: SessionDetail) => !p.interviewSummary?.generatedAt && p.status !== 'interrupted' && p.status !== 'active';

export default function ResultsPage() {
  const { interviewId = '' } = useParams();
  const { user } = useAuth();
  const [interview, setInterview] = useState<InterviewDetail | null>(null);
  const [chats, setChats] = useState<Record<string, ChatMessage[]>>({}); // sessionId -> conversation
  const [error, setError] = useState('');
  const [gaveUp, setGaveUp] = useState(false); // an evaluation didn't arrive in time

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let polls = 0;
    const chatsAsked = new Set<string>();

    // keep asking until every problem's evaluation is there
    async function load() {
      try {
        const detail = await interviewsApi.get(interviewId);
        if (cancelled) return;
        setInterview(detail);
        for (const p of detail.problems) {
          if (chatsAsked.has(p.sessionId)) continue;
          chatsAsked.add(p.sessionId);
          sessionsApi.chat(p.sessionId)
            .then((m) => !cancelled && setChats((prev) => ({ ...prev, [p.sessionId]: m })))
            .catch(() => {});
        }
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
    <div className={styles.page}>
      <header className={styles.topbar}>
        <Link to="/dashboard" className={styles.brand}><Logo height={26} /></Link>
        <div className={styles.topRight}>
          <Link className={styles.button} to="/dashboard">← Dashboard</Link>
          {user && (
            <Link to="/dashboard" aria-label={`${user.name}, go to dashboard`} title={user.name}><Avatar name={user.name} /></Link>
          )}
        </div>
      </header>

      <main className={styles.content}>
        {error ? (
          <p role="alert">{error} <Link to="/dashboard">Back to dashboard</Link></p>
        ) : !interview ? (
          <p className={styles.faded}>Loading results…</p>
        ) : (
          <InterviewResults interview={interview} chats={chats} gaveUp={gaveUp} />
        )}
      </main>
    </div>
  );
}

function InterviewResults({ interview: i, chats, gaveUp }: { interview: InterviewDetail; chats: Record<string, ChatMessage[]>; gaveUp: boolean }) {
  const notReached = Array.from({ length: i.problemCount - i.problems.length }, (_, k) => i.problems.length + k);
  return (
    <>
      <h1 className={styles.title}>{LEVEL_NAMES[i.level]} interview</h1>
      <p className={styles.meta}>
        <span>{LANGUAGES[i.language]}</span>
        <span>{INTERVIEW_STATUS[i.status]}</span>
        <span>{new Date(i.startTime).toLocaleString()}</span>
        {i.endTime && <span>{formatDuration(i.endTime - i.startTime)} of {formatDuration(i.timeLimit)}</span>}
      </p>
      <p className={styles.solved}>Solved {i.solvedCount} of {i.problemCount} problems</p>

      {i.status === 'active' && (
        <section className={styles.verdict}>
          <p>This interview is still running.</p>
          <Link className={styles.button} to="/interview">Go back to it</Link>
        </section>
      )}

      {i.problems.map((p) => (
        <ProblemResults key={p.sessionId} session={p} chat={chats[p.sessionId] ?? []} gaveUp={gaveUp} />
      ))}
      {notReached.map((n) => (
        <article key={n} className={styles.problem}>
          <h2 className={styles.problemTitle}>Problem {n + 1}</h2>
          <p className={styles.faded}>Not reached: the interview ended before this problem started.</p>
        </article>
      ))}

      {/* the way out once you've read to the end */}
      <p className={styles.back}><Link className={styles.button} to="/dashboard">← Back to dashboard</Link></p>
    </>
  );
}

function ProblemResults({ session: s, chat, gaveUp }: { session: SessionDetail; chat: ChatMessage[]; gaveUp: boolean }) {
  const finalCode = s.allSubmissions.at(-1)?.code;

  return (
    <article className={styles.problem}>
      <h2 className={styles.problemTitle}>Problem {s.problemIndex + 1}: {s.questionId?.title ?? 'Deleted question'}</h2>
      <p className={styles.meta}>
        <span className={`${styles.pill} ${styles[s.difficulty]}`}>{s.difficulty}</span>
        <span>{STATUS[s.status]}</span>
        {s.endTime && <span>{formatDuration(s.endTime - s.startTime)}</span>}
      </p>

      {s.status !== 'active' && <Verdict session={s} gaveUp={gaveUp} />}

      {s.interviewSummary?.generatedAt && <Notes summary={s.interviewSummary} />}

      <section className={styles.section}>
        <h3 className={styles.heading}>Your final code</h3>
        {finalCode
          ? <pre className={styles.code}>{finalCode}</pre>
          : <p className={styles.faded}>You didn't run or submit any code, so there is none to show.</p>}
      </section>

      {s.allSubmissions.length > 0 && (
        <section className={styles.section}>
          <h3 className={styles.heading}>Runs</h3>
          <ol className={styles.runs}>
            {s.allSubmissions.map((run) => <RunRow key={run.timestamp} run={run} startTime={s.startTime} />)}
          </ol>
        </section>
      )}

      <section className={styles.section}>
        <h3 className={styles.heading}>Conversation</h3>
        {chat.length === 0 ? (
          <p className={styles.faded}>You and the interviewer didn't exchange any messages.</p>
        ) : (
          <div className={styles.chat}>
            {chat.map((m, k) => (
              <p key={k} className={`${styles.message} ${m.role === 'candidate' ? styles.mine : ''}`}>
                <span className={styles.speaker}>{m.role === 'candidate' ? 'You' : 'Interviewer'}</span>
                {m.text}
              </p>
            ))}
          </div>
        )}
      </section>
    </article>
  );
}

function Verdict({ session: s, gaveUp }: { session: SessionDetail; gaveUp: boolean }) {
  const summary = s.interviewSummary;
  const f = s.finalResults;

  let rating;
  if (summary?.rating) rating = <span className={`${styles.rating} ${RATING_CLASS[summary.rating]}`}>{summary.rating}</span>;
  else if (s.status === 'interrupted') rating = <span className={styles.rating}>Not evaluated</span>;
  else if (gaveUp) rating = <span className={styles.rating}>Evaluation not available</span>;
  else rating = <span className={`${styles.rating} ${styles.faded}`} role="status">Writing your evaluation…</span>;

  return (
    <section className={styles.verdict}>
      {rating}
      <p className={styles.tests}>
        {f
          ? `Passed ${f.publicPassed + f.hiddenPassed} of ${f.publicTotal + f.hiddenTotal} tests: ${f.publicPassed} of ${f.publicTotal} visible and ${f.hiddenPassed} of ${f.hiddenTotal} hidden.`
          : 'No solution was submitted, so the hidden tests never ran.'}
      </p>
      {s.status === 'interrupted' && (
        <p className={styles.faded}>The server restarted during this interview, so it wasn't evaluated. This doesn't count against you.</p>
      )}
    </section>
  );
}

function Notes({ summary }: { summary: NonNullable<SessionDetail['interviewSummary']> }) {
  return (
    <section className={styles.section}>
      <h3 className={styles.heading}>Interviewer's notes</h3>
      {summary.summary && <p className={styles.summary}>{summary.summary}</p>}
      <div className={styles.lists}>
        {summary.strengths.length > 0 && (
          <div>
            <h4 className={styles.subheading}>Went well</h4>
            <ul>{summary.strengths.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        )}
        {summary.weaknesses.length > 0 && (
          <div>
            <h4 className={styles.subheading}>To work on</h4>
            <ul>{summary.weaknesses.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        )}
      </div>
      {summary.fallbackUsed && (
        <p className={styles.faded}>The AI interviewer was unavailable, so these notes are based on your test results only.</p>
      )}
    </section>
  );
}

function RunRow({ run, startTime }: { run: Submission; startTime: number }) {
  const passed = run.testResults.filter((t) => t.passed).length;
  const total = run.testResults.length;
  const ok = run.status === 'ok' && passed === total;
  const verdict = run.status !== 'ok' ? VERDICT[run.status] : ok ? 'Accepted' : 'Wrong Answer';

  return (
    <li className={styles.run}>
      <span className={styles.runTime}>{formatClock(run.timestamp - startTime)}</span>
      <span>{run.isSubmission ? 'Submit' : 'Run'}</span>
      <span className={ok ? styles.good : styles.bad}>{verdict}</span>
      {run.status === 'ok' && <span className={styles.faded}>{passed} / {total} tests</span>}
    </li>
  );
}

// 23 min 5 s
function formatDuration(ms: number) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

// 12:05 into the interview
function formatClock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
