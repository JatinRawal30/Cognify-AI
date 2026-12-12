import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { API_URL, LOGIN_EXPIRED, refreshLogin } from '../../shared/api';
import type { ChatMessage, InterviewInfo, InterviewStatus, Language, Level, Question, RunResult } from '../../shared/types';
import { sessionsApi } from '../results/sessions.api';
import type { TelemetryBatch } from './telemetry';

export type SessionState =
  | { status: 'starting' }
  | { status: 'active'; sessionId: string }
  | { status: 'between' } // a problem was submitted; the server is starting the next one
  | { status: 'ended'; interviewId: string; reason: InterviewStatus | null } // null: it ended while we were away
  | { status: 'none' } // nothing to resume: the page was opened without starting an interview
  | { status: 'failed'; message: string; needsLogin?: boolean };

// the problem on screen
export type Problem = {
  sessionId: string;
  question: Question;
  language: Language;
  interview: InterviewInfo;
};

type Created = { sessionId: string; question: Question; initialCode: string; timeLimit: number; interview: InterviewInfo };
type Resumed = { sessionId: string; question: Question; language: Language; currentCode: string; remainingMs: number; interview: InterviewInfo };
type InterviewerMessage = { text: string; trigger: NonNullable<ChatMessage['trigger']>; retryAfterMs?: number };
type SocketError = { event: string; error: string; code?: string };

// One socket per interview page. `start` (level + language) starts a new interview; without it, or after a
// refresh, it resumes the one already running. Problems follow one another on the same socket: the server
// starts the next one when a problem is submitted. onProblem gets the code to put in the editor.
export function useInterviewSession(start: { level: Level; language: Language } | null, onProblem: (code: string) => void) {
  const [state, setState] = useState<SessionState>({ status: 'starting' });
  const [problem, setProblem] = useState<Problem | null>(null);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [connected, setConnected] = useState(false);
  const [running, setRunning] = useState<'run' | 'submit' | null>(null);
  const [result, setResult] = useState<(RunResult & { runId: number }) | null>(null); // runId: a new one per result
  const [runError, setRunError] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typing, setTyping] = useState(false); // waiting for the interviewer's reply
  const [chatPaused, setChatPaused] = useState(false); // after a GUARD refusal, until retryAfterMs passes
  const socketRef = useRef<Socket | null>(null);
  const sessionIdRef = useRef<string | null>(null);

  // read once: the page drops level/language from the URL after starting, and that must not restart anything
  const startRef = useRef(start);
  const onProblemRef = useRef(onProblem);
  useEffect(() => {
    onProblemRef.current = onProblem;
  });

  useEffect(() => {
    const socket = io(API_URL, { withCredentials: true, transports: ['websocket'] });
    socketRef.current = socket;
    let disposed = false;
    let begun = false; // a problem has been shown: from now on, reconnecting always resumes
    let triedRefresh = false; // one refresh per connection attempt, so a broken login can't loop
    let interviewId = '';
    let current: Problem | null = null;

    const resume = () => socket.emit('resume-interview', {});

    // a new problem on screen: fresh editor, chat and results
    const show = (next: Problem, code: string, remainingMs: number) => {
      begun = true;
      interviewId = next.interview.interviewId;
      const isNew = next.sessionId !== current?.sessionId;
      current = next;
      sessionIdRef.current = next.sessionId;
      setEndsAt(Date.now() + remainingMs);
      setState({ status: 'active', sessionId: next.sessionId });
      if (!isNew) return; // a reconnect to the same problem keeps what is on screen
      setProblem(next);
      onProblemRef.current(code);
      setMessages([]);
      setResult(null);
      setRunError('');
      setTyping(false);
    };

    const end = (reason: InterviewStatus | null) => {
      sessionIdRef.current = null;
      setEndsAt(null);
      setRunning(null);
      setState({ status: 'ended', interviewId, reason });
    };

    socket.on('connect', () => {
      triedRefresh = false;
      setConnected(true);
      const s = startRef.current;
      if (!begun && s) socket.emit('start-interview', s);
      else resume();
    });
    socket.on('disconnect', () => {
      setConnected(false);
      setRunning(null); // a result is sent only to the socket that asked, so it is lost with the connection
    });

    socket.on('connect_error', async (err) => {
      if (!LOGIN_EXPIRED.includes(err.message) && err.message !== 'TOKEN_INVALID') return; // network or server down: socket.io keeps retrying
      if (LOGIN_EXPIRED.includes(err.message) && !triedRefresh) {
        triedRefresh = true;
        const refreshed = await refreshLogin();
        if (disposed) return;
        if (refreshed) return void socket.connect(); // socket.io does not retry after an auth rejection
      }
      setState({ status: 'failed', message: 'Your login has expired. Log in again to continue.', needsLogin: true });
    });

    socket.on('session-created', (s: Created) => {
      const language = startRef.current?.language ?? current?.language ?? 'python'; // fixed for the whole interview
      show({ sessionId: s.sessionId, question: s.question, language, interview: s.interview }, s.initialCode, s.timeLimit);
    });

    socket.on('session-resumed', (s: Resumed) => {
      const isNew = s.sessionId !== current?.sessionId;
      show({ sessionId: s.sessionId, question: s.question, language: s.language, interview: s.interview }, s.currentCode, s.remainingMs);
      if (isNew) restoreChat(s.sessionId);
    });

    // after a refresh the chat is gone from memory; the server keeps it, so load it back.
    // A message that arrived over the socket while this loads can also be in the history: keep it once.
    const restoreChat = (sessionId: string) => {
      sessionsApi.chat(sessionId)
        .then((history) => {
          if (disposed) return;
          const seen = new Set(history.map((m) => `${m.role}:${m.text}`));
          setMessages((live) => [...history, ...live.filter((m) => !seen.has(`${m.role}:${m.text}`))]);
        })
        .catch(() => {}); // the interview works without it; only the old messages are missing
    };

    socket.on('timer-sync', ({ remainingMs }: { remainingMs: number }) => setEndsAt(Date.now() + remainingMs));

    // one problem ended. Submitted with more to go: the next one is on its way. Anything else ends the interview.
    socket.on('session-ended', ({ sessionId, status }: { sessionId: string; status: string }) => {
      if (sessionId !== current?.sessionId) return;
      sessionIdRef.current = null;
      const last = current.interview.problemIndex + 1 >= current.interview.problemCount;
      if (status === 'submitted' && !last) return setState({ status: 'between' });
      end(status === 'submitted' ? 'completed' : (status as InterviewStatus));
    });

    // the final word on how the interview ended (e.g. 'timeout' when no time was left for the next problem)
    socket.on('interview-ended', ({ status }: { status: InterviewStatus }) => end(status));

    let runId = 0;
    const showResult = (r: RunResult) => {
      setResult({ ...r, runId: ++runId });
      setRunning(null);
    };
    socket.on('run-result', showResult);
    socket.on('submit-result', showResult);

    let pauseTimer: ReturnType<typeof setTimeout> | undefined;
    socket.on('interviewer-message', (m: InterviewerMessage) => {
      setMessages((prev) => [...prev, { role: 'interviewer', text: m.text, trigger: m.trigger, at: new Date().toISOString() }]);
      if (m.trigger === 'CANDIDATE_MESSAGE' || m.trigger === 'GUARD') setTyping(false);
      if (m.trigger === 'GUARD' && m.retryAfterMs) {
        clearTimeout(pauseTimer);
        setChatPaused(true);
        pauseTimer = setTimeout(() => setChatPaused(false), m.retryAfterMs);
      }
    });

    socket.on('event-error', (e: SocketError) => {
      if (e.event === 'start-interview') {
        if (e.code === 'INTERVIEW_ALREADY_ACTIVE') return resume(); // e.g. a refresh before the URL was cleaned up
        return setState({ status: 'failed', message: e.error });
      }
      if (e.event === 'resume-interview') {
        if (e.code !== 'NO_ACTIVE_INTERVIEW') return setState({ status: 'failed', message: e.error });
        return begun ? end(null) : setState({ status: 'none' });
      }
      if (e.event === 'chat-message') {
        setTyping(false);
        setMessages((prev) => [...prev, { role: 'interviewer', text: e.error, trigger: 'GUARD', at: new Date().toISOString() }]);
      }
      if (e.event === 'run-code' || e.event === 'submit-code') {
        setRunError(e.error);
        setRunning(null);
      }
    });

    return () => {
      disposed = true;
      clearTimeout(pauseTimer);
      socket.disconnect(); // leaving the page does not end the interview: coming back resumes it
      socketRef.current = null;
      sessionIdRef.current = null;
    };
  }, []);

  function execute(kind: 'run' | 'submit', code: string) {
    if (!sessionIdRef.current || running) return;
    setRunning(kind);
    setRunError('');
    socketRef.current?.emit(kind === 'run' ? 'run-code' : 'submit-code', { sessionId: sessionIdRef.current, code });
  }

  // the server doesn't echo the candidate's message, so it is added here
  function sendChat(text: string) {
    if (!sessionIdRef.current) return;
    setMessages((prev) => [...prev, { role: 'candidate', text, at: new Date().toISOString() }]);
    setTyping(true);
    socketRef.current?.emit('chat-message', { sessionId: sessionIdRef.current, text });
  }

  // build is only called when the batch can actually go out, so nothing is lost while disconnected
  function sendTelemetry(build: () => TelemetryBatch | null) {
    const socket = socketRef.current;
    if (!sessionIdRef.current || !socket?.connected) return false;
    const batch = build();
    if (batch) socket.emit('telemetry', { sessionId: sessionIdRef.current, ...batch });
    return true;
  }

  // ends the current problem as abandoned, which ends the whole interview
  function endInterview() {
    if (sessionIdRef.current) socketRef.current?.emit('end-session', { sessionId: sessionIdRef.current });
  }

  return {
    state, problem, endsAt, connected, endInterview,
    running, result, runError,
    messages, typing, chatPaused, sendChat,
    sendTelemetry,
    run: (code: string) => execute('run', code),
    submit: (code: string) => execute('submit', code),
  };
}
