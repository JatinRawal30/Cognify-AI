import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Avatar } from '../../shared/Avatar';
import { ApiError, type ChatMessage, type Rating, type SessionDetail, type SessionStatus, type Submission } from '../../shared/types';
import { useAuth } from '../auth/auth.context';
import { sessionsApi } from './sessions.api';
import styles from './results.module.css';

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

const LANGUAGES = { python: 'Python', javascript: 'JavaScript', java: 'Java', c: 'C', cpp: 'C++' };

export default function ResultsPage() {
  const { sessionId = '' } = useParams();
  const { user } = useAuth();
  const [session, setSession] = useState<SessionDetail | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [error, setError] = useState('');
  const [gaveUp, setGaveUp] = useState(false); // the evaluation didn't arrive in time

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let polls = 0;

    // the evaluation is written in the background after the interview ends, so keep asking until it's there
    async function load() {
      try {
        const s = await sessionsApi.get(sessionId);
        if (cancelled) return;
        setSession(s);
        const waiting = !s.interviewSummary?.generatedAt && s.status !== 'interrupted' && s.status !== 'active';
        if (waiting && ++polls < MAX_POLLS) timer = setTimeout(load, POLL_MS);
        else if (waiting) setGaveUp(true);
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Could not reach the server');
      }
    }
    load();
    sessionsApi.chat(sessionId).then((m) => !cancelled && setChat(m)).catch(() => {});

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sessionId]);

  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <Link to="/dashboard" className={styles.brand}>Cognify</Link>
        {user && (
          <Link to="/dashboard" aria-label={`${user.name}, go to dashboard`} title={user.name}><Avatar name={user.name} /></Link>
        )}
      </header>

      <main className={styles.content}>
        {error ? (
          <p role="alert">{error} <Link to="/dashboard">Back to dashboard</Link></p>
        ) : !session ? (
          <p className={styles.faded}>Loading results…</p>
        ) : (
          <Results session={session} chat={chat} gaveUp={gaveUp} />
        )}
      </main>
    </div>
  );
}

function Results({ session, chat, gaveUp }: { session: SessionDetail; chat: ChatMessage[]; gaveUp: boolean }) {
  const s = session;
  const title = s.questionId?.title ?? 'Deleted question';
  const finalCode = s.allSubmissions.at(-1)?.code;

  return (
    <>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.meta}>
        <span className={`${styles.pill} ${styles[s.difficulty]}`}>{s.difficulty}</span>
        <span>{LANGUAGES[s.language]}</span>
        <span>{STATUS[s.status]}</span>
        <span>{new Date(s.startTime).toLocaleString()}</span>
        {s.endTime && <span>{formatDuration(s.endTime - s.startTime)}</span>}
      </p>

      {s.status === 'active' ? (
        <section className={styles.verdict}>
          <p>This interview is still running.</p>
          {s.questionId && <Link className={styles.button} to={`/interview/${s.questionId._id}`}>Go back to it</Link>}
        </section>
      ) : (
        <Verdict session={s} gaveUp={gaveUp} />
      )}

      {s.interviewSummary?.generatedAt && <Notes summary={s.interviewSummary} />}

      <section className={styles.section}>
        <h2 className={styles.heading}>Your final code</h2>
        {finalCode
          ? <pre className={styles.code}>{finalCode}</pre>
          : <p className={styles.faded}>You didn't run or submit any code, so there is none to show.</p>}
      </section>

      {s.allSubmissions.length > 0 && (
        <section className={styles.section}>
          <h2 className={styles.heading}>Runs</h2>
          <ol className={styles.runs}>
            {s.allSubmissions.map((run) => <RunRow key={run.timestamp} run={run} startTime={s.startTime} />)}
          </ol>
        </section>
      )}

      <section className={styles.section}>
        <h2 className={styles.heading}>Conversation</h2>
        {chat.length === 0 ? (
          <p className={styles.faded}>You and the interviewer didn't exchange any messages.</p>
        ) : (
          <div className={styles.chat}>
            {chat.map((m, i) => (
              <p key={i} className={`${styles.message} ${m.role === 'candidate' ? styles.mine : ''}`}>
                <span className={styles.speaker}>{m.role === 'candidate' ? 'You' : 'Interviewer'}</span>
                {m.text}
              </p>
            ))}
          </div>
        )}
      </section>
    </>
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
      <h2 className={styles.heading}>Interviewer's notes</h2>
      {summary.summary && <p className={styles.summary}>{summary.summary}</p>}
      <div className={styles.lists}>
        {summary.strengths.length > 0 && (
          <div>
            <h3 className={styles.subheading}>Went well</h3>
            <ul>{summary.strengths.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        )}
        {summary.weaknesses.length > 0 && (
          <div>
            <h3 className={styles.subheading}>To work on</h3>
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
