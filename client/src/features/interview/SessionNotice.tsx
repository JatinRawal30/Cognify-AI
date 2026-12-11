import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { RunResult } from '../../shared/types';
import type { EndReason, SessionState } from './useInterviewSession';
import styles from './interview.module.css';

const ENDED: Record<EndReason | 'unknown', [title: string, body: string]> = {
  submitted: ['Interview submitted', 'Your solution was submitted and the interview is over.'],
  timeout: ["Time's up", 'The interview ended when the clock reached zero.'],
  abandoned: ['Interview ended', 'You ended this interview.'],
  interrupted: ['Interview stopped', 'The interview was stopped because the server restarted. You can start a new one.'],
  unknown: ['Interview ended', 'This interview ended while you were away.'],
};

type Props = { state: SessionState; result: RunResult | null; onReplaceOther: () => void };

// blocks the page once the interview can't continue: it ended, failed to start, or another one is running
export function SessionNotice({ state, result, onReplaceOther }: Props) {
  if (state.status === 'ended') {
    const [title, body] = ENDED[state.reason ?? 'unknown'];
    const score = state.reason === 'submitted' && result?.finalResults ? describeScore(result) : null;
    return (
      <Notice title={title} body={score ?? body}>
        {score && (
          <button className={styles.button} onClick={(e) => e.currentTarget.closest('dialog')?.close()}>See test results</button>
        )}
        <Link className={styles.button} to="/dashboard">Back to dashboard</Link>
        <button className={`${styles.button} ${styles.send}`} onClick={() => window.location.reload()}>Start a new interview</button>
      </Notice>
    );
  }
  if (state.status === 'elsewhere') {
    return (
      <Notice title="Another interview is in progress" body="You can only take one interview at a time.">
        <Link className={styles.button} to={`/interview/${state.questionId}`}>Go to that interview</Link>
        <button className={`${styles.button} ${styles.send}`} onClick={onReplaceOther}>End it and start this one</button>
      </Notice>
    );
  }
  if (state.status === 'failed') {
    return (
      <Notice title="Could not start the interview" body={state.message}>
        <Link className={styles.button} to="/dashboard">Back to dashboard</Link>
      </Notice>
    );
  }
  return null;
}

function Notice({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal(); // modal: traps focus and makes the page behind it inert
  }, []);

  return (
    <dialog ref={ref} className={styles.notice} aria-labelledby="notice-title" onCancel={(e) => e.preventDefault()}>
      <h2 id="notice-title" className={styles.noticeTitle}>{title}</h2>
      <p className={styles.noticeBody}>{body}</p>
      <div className={styles.noticeActions}>{children}</div>
    </dialog>
  );
}

function describeScore({ status, finalResults: f }: RunResult) {
  if (!f) return null;
  const passed = f.publicPassed + f.hiddenPassed;
  const total = f.publicTotal + f.hiddenTotal;
  if (status !== 'ok') return `Your code did not finish running, so 0 of ${total} tests passed.`;
  return `You passed ${passed} of ${total} tests: ${f.publicPassed} of ${f.publicTotal} visible and ${f.hiddenPassed} of ${f.hiddenTotal} hidden.`;
}
