import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { InterviewStatus } from '../../shared/types';
import type { SessionState } from './useInterviewSession';
import styles from './interview.module.css';

const ENDED: Record<Exclude<InterviewStatus, 'active'> | 'unknown', [title: string, body: string]> = {
  completed: ['Interview complete', 'You submitted every problem. Your results are being written now.'],
  timeout: ["Time's up", 'The interview ended when the clock reached zero.'],
  abandoned: ['Interview ended', 'You ended this interview.'],
  interrupted: ['Interview stopped', "The interview was stopped because the server restarted. It doesn't count against you."],
  unknown: ['Interview ended', 'This interview ended while you were away.'],
};

type Props = { state: SessionState; onLogIn: () => void };

// blocks the page once the interview can't continue: it ended or failed to start
export function SessionNotice({ state, onLogIn }: Props) {
  if (state.status === 'ended') {
    const reason = state.reason === null || state.reason === 'active' ? 'unknown' : state.reason;
    const [title, body] = ENDED[reason];
    return (
      <Notice title={title} body={body}>
        <Link className={styles.button} to="/dashboard">Back to dashboard</Link>
        {state.interviewId && (
          <Link className={`${styles.button} ${styles.send}`} to={`/results/${state.interviewId}`}>See your results</Link>
        )}
      </Notice>
    );
  }
  if (state.status === 'failed') {
    return (
      <Notice title="Could not start the interview" body={state.message}>
        <Link className={styles.button} to="/dashboard">Back to dashboard</Link>
        {state.needsLogin && <button className={`${styles.button} ${styles.send}`} onClick={onLogIn}>Log in again</button>}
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
