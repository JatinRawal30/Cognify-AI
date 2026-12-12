import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { ChatMessage } from '../../shared/types';
import styles from './interview.module.css';

type Props = {
  collapsed: boolean;
  onMinimize: () => void;
  onExpand: () => void;
  messages: ChatMessage[];
  typing: boolean;
  canSend: boolean; // false before the interview starts, after it ends, and while chat is paused
  onSend: (text: string) => void;
};

const MAX_LENGTH = 2000; // the server rejects longer messages

export function InterviewerPanel({ collapsed, onMinimize, onExpand, messages, typing, canSend, onSend }: Props) {
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, typing, collapsed]);

  if (collapsed) {
    return (
      <button className={styles.rail} onClick={onExpand} aria-label="Open interviewer chat">
        <Chevron direction="left" />
        <span className={styles.railLabel}>Interviewer</span>
      </button>
    );
  }

  function send(e?: FormEvent) {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || !canSend) return;
    onSend(text);
    setDraft('');
  }

  // Enter sends, Shift+Enter adds a new line
  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) send(e);
  }

  return (
    <aside className={styles.panel} aria-label="Interviewer chat">
      <header className={styles.panelHeader}>
        <h2 className={styles.panelTitle}><span className={styles.interviewerDot} aria-hidden="true" />Interviewer</h2>
        <button className={styles.iconButton} onClick={onMinimize} aria-label="Minimize chat" title="Minimize">
          <Chevron direction="right" />
        </button>
      </header>

      <div className={styles.panelBody}>
        <div className={styles.messages} role="log" aria-live="polite">
          {messages.length === 0 && (
            <p className={styles.empty}>
              Ask about the question or talk through your approach. The interviewer will also step in if you get stuck.
            </p>
          )}
          {messages.map((m, i) => (
            <p key={i} className={`${styles.message} ${messageClass(m)}`}>{m.text}</p>
          ))}
          {typing && <p className={styles.typing} role="img" aria-label="The interviewer is typing"><span /><span /><span /></p>}
          <div ref={endRef} />
        </div>
      </div>

      <form className={styles.composer} onSubmit={send}>
        <textarea
          className={styles.input}
          rows={1}
          value={draft}
          maxLength={MAX_LENGTH}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={!canSend}
          placeholder={canSend ? 'Ask your interviewer…' : 'Chat is paused'}
          aria-label="Message the interviewer"
        />
        <button className={`${styles.button} ${styles.send}`} disabled={!canSend || !draft.trim()}>Send</button>
      </form>
    </aside>
  );
}

function messageClass(m: ChatMessage) {
  if (m.role === 'candidate') return styles.fromCandidate;
  if (m.trigger === 'GUARD') return styles.system; // a refusal, not the interviewer talking
  return m.trigger === 'PROACTIVE_GUIDANCE' ? styles.hint : styles.fromInterviewer;
}

function Chevron({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={direction === 'left' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} />
    </svg>
  );
}
