import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { API_URL } from '../../shared/api';
import type { ChatMessage, Language, RunResult } from '../../shared/types';
import type { TelemetryBatch } from './telemetry';

export type EndReason = 'submitted' | 'timeout' | 'abandoned' | 'interrupted';

export type SessionState =
  | { status: 'starting' }
  | { status: 'active'; sessionId: string }
  | { status: 'elsewhere'; sessionId: string; questionId: string } // an interview for another question is running
  | { status: 'ended'; sessionId: string; reason: EndReason | null } // null: it ended while we were disconnected
  | { status: 'failed'; message: string };

type Restored = { language: Language; currentCode: string };
type Resumed = Restored & { sessionId: string; questionId: string; remainingMs: number };
type InterviewerMessage = { text: string; trigger: NonNullable<ChatMessage['trigger']>; retryAfterMs?: number };
type SocketError = { event: string; error: string; code?: string; details?: { sessionId?: string } };

const AUTH_ERRORS = ['NO_TOKEN', 'TOKEN_EXPIRED', 'TOKEN_INVALID'];

// One socket per interview page. Starts the session (or rejoins the one already running after a refresh),
// rejoins after a dropped connection, and keeps the countdown in step with the server.
// questionId is null until the question has loaded, so a session never starts for a page that failed.
export function useInterviewSession(questionId: string | null, language: Language, onRestore: (r: Restored) => void) {
  const [state, setState] = useState<SessionState>({ status: 'starting' });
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
  const restartAfterEnd = useRef(false);

  // the socket handlers are attached once; they read the latest values from here
  const latest = useRef({ language, onRestore });
  useEffect(() => {
    latest.current = { language, onRestore };
  });

  useEffect(() => {
    if (!questionId) return;
    const socket = io(API_URL, { withCredentials: true, transports: ['websocket'] });
    socketRef.current = socket;
    let disposed = false;
    let joined = false; // the first join restores the saved code; a later rejoin keeps what is in the editor

    const start = () => socket.emit('start-session', { questionId, language: latest.current.language });
    const rejoin = (sessionId: string) => socket.emit('rejoin-session', { sessionId });
    const activate = (sessionId: string, remainingMs: number) => {
      joined = true;
      sessionIdRef.current = sessionId;
      setEndsAt(Date.now() + remainingMs);
      setState({ status: 'active', sessionId });
    };
    const end = (reason: EndReason | null) => {
      const sessionId = sessionIdRef.current ?? '';
      sessionIdRef.current = null;
      setEndsAt(null);
      setState({ status: 'ended', sessionId, reason });
    };

    socket.on('connect', () => {
      setConnected(true);
      if (sessionIdRef.current) rejoin(sessionIdRef.current);
      else start();
    });
    socket.on('disconnect', () => {
      setConnected(false);
      setRunning(null); // a result is sent only to the socket that asked, so it is lost with the connection
    });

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

    socket.on('connect_error', async (err) => {
      if (!AUTH_ERRORS.includes(err.message)) return; // network or server down: socket.io keeps retrying
      if (err.message === 'TOKEN_EXPIRED') {
        const refreshed = await fetch(`${API_URL}/api/auth/refresh`, { method: 'POST', credentials: 'include' });
        if (disposed) return;
        if (refreshed.ok) return void socket.connect(); // socket.io does not retry after an auth rejection
      }
      setState({ status: 'failed', message: 'Your login has expired. Log in again to continue.' });
    });

    socket.on('session-created', (s: { sessionId: string; timeLimit: number }) => activate(s.sessionId, s.timeLimit));

    socket.on('session-resumed', (s: Resumed) => {
      if (s.questionId !== questionId) return setState({ status: 'elsewhere', sessionId: s.sessionId, questionId: s.questionId });
      if (!joined) latest.current.onRestore({ language: s.language, currentCode: s.currentCode });
      activate(s.sessionId, s.remainingMs);
    });

    socket.on('timer-sync', ({ remainingMs }: { remainingMs: number }) => setEndsAt(Date.now() + remainingMs));

    socket.on('session-ended', ({ sessionId, status }: { sessionId: string; status: EndReason }) => {
      if (restartAfterEnd.current) {
        restartAfterEnd.current = false;
        return start();
      }
      if (sessionId === sessionIdRef.current) end(status);
    });

    socket.on('event-error', (e: SocketError) => {
      if (e.event === 'start-session' && e.code === 'SESSION_ALREADY_ACTIVE' && e.details?.sessionId) {
        return rejoin(e.details.sessionId);
      }
      if (e.event === 'rejoin-session' && e.code === 'SESSION_NOT_FOUND') {
        return joined ? end(null) : start(); // never joined: the old one just ended, so start fresh
      }
      if (e.event === 'start-session' || e.event === 'rejoin-session') setState({ status: 'failed', message: e.error });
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
      socket.disconnect(); // leaving the page does not end the interview: coming back rejoins it
      socketRef.current = null;
      sessionIdRef.current = null;
    };
  }, [questionId]);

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

  function endInterview() {
    if (sessionIdRef.current) socketRef.current?.emit('end-session', { sessionId: sessionIdRef.current });
  }

  // end the interview running for another question, then start this one
  function replaceOther() {
    if (state.status !== 'elsewhere') return;
    restartAfterEnd.current = true;
    socketRef.current?.emit('end-session', { sessionId: state.sessionId });
  }

  return {
    state, endsAt, connected, endInterview, replaceOther,
    running, result, runError,
    messages, typing, chatPaused, sendChat,
    sendTelemetry,
    run: (code: string) => execute('run', code),
    submit: (code: string) => execute('submit', code),
  };
}
