import { useState } from 'react';
import { Group, Panel, Separator, usePanelRef } from 'react-resizable-panels';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { Avatar } from '../../shared/Avatar';
import type { ChatMessage, Language, Level } from '../../shared/types';
import { useMediaQuery } from '../../shared/useMediaQuery';
import { useAuth } from '../auth/auth.context';
import { CodeEditor } from './CodeEditor';
import { ConsolePanel, type ConsoleTab } from './ConsolePanel';
import { Countdown } from './Countdown';
import { Icon } from './icons';
import { InterviewerPanel } from './InterviewerPanel';
import { LANGUAGES, LEVEL_NAMES } from './names';
import { QuestionPanel } from './QuestionPanel';
import { SessionNotice } from './SessionNotice';
import { useInterviewSession, type Problem } from './useInterviewSession';
import { useStayOnPage } from './useStayOnPage';
import { useTelemetry, type MonacoEditor } from './useTelemetry';
import styles from './interview.module.css';
import { Logo } from '../../shared/Logo';

// /interview?level=hard&language=python starts an interview; /interview alone resumes the running one
export default function InterviewPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [code, setCode] = useState('');
  const [editor, setEditor] = useState<MonacoEditor | null>(null);

  // chat collapsed = shrunk to a slim strip (button or dragged small)
  const [chatCollapsed, setChatCollapsed] = useState(false);
  const chatRef = usePanelRef();
  const narrow = useMediaQuery('(max-width: 900px)');

  // console under the editor: collapsed = only its header shows; maximized = the editor is collapsed instead
  const [consoleCollapsed, setConsoleCollapsed] = useState(true);
  const [consoleMaximized, setConsoleMaximized] = useState(false);
  const [consoleTab, setConsoleTab] = useState<ConsoleTab>('testcase');
  const codeRef = usePanelRef();
  const consoleRef = usePanelRef();

  const level = params.get('level') as Level | null;
  const language = params.get('language') as Language | null;
  const session = useInterviewSession(level && language ? { level, language } : null, (startCode) => {
    setCode(startCode);
    setConsoleTab('testcase');
    // once started, a refresh must resume this interview, not start another one
    if (params.has('level')) navigate('/interview', { replace: true });
  });
  const active = session.state.status === 'active';
  useTelemetry(editor, active, session.sendTelemetry);
  // no leaving until the interview is over (or couldn't start); the end notice then links out
  const { status } = session.state;
  const leaveRefused = useStayOnPage(status === 'starting' || status === 'active' || status === 'between');

  const { problem } = session;
  if (session.state.status === 'none') return <Navigate to="/dashboard" replace />;
  if (!user) return null; // RequireAuth renders this page only with a user

  const notice = (
    <SessionNotice state={session.state} onLogIn={() => logout().catch(() => {}).then(() => navigate('/login'))} />
  );

  if (!problem) {
    return (
      <main className={`${styles.page} ${styles.center}`}>
        <p role="status">Starting your interview…</p>
        {notice}
      </main>
    );
  }

  const { interview, question } = problem;
  const isLast = interview.problemIndex + 1 >= interview.problemCount;

  function endInterview() {
    if (window.confirm('End the interview now? Problems you have not submitted count as unsolved.')) session.endInterview();
  }

  function showResults() {
    setConsoleTab('result');
    if (consoleCollapsed) consoleRef.current?.resize('35%');
  }

  function handleRun() {
    session.run(code);
    showResults();
  }

  function handleSubmit() {
    const ask = isLast
      ? 'Submit your solution? This runs the hidden tests too and ends the interview.'
      : `Submit problem ${interview.problemIndex + 1}? You can't come back to it, and problem ${interview.problemIndex + 2} starts right away.`;
    if (!window.confirm(ask)) return;
    session.submit(code);
    showResults();
  }

  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <div className={styles.topbarLeft}>
          <Logo className={styles.brand} height={26} />
          <span className={styles.status}>{LEVEL_NAMES[interview.level]} interview</span>
          <ProblemTabs current={interview.problemIndex} count={interview.problemCount} />
        </div>

        <div className={styles.actions}>
          <button className={`${styles.button} ${styles.run}`} onClick={handleRun} disabled={!active || !!session.running}>
            <Icon name="play" />{session.running === 'run' ? 'Running…' : 'Run'}
          </button>
          <button className={`${styles.button} ${styles.submit}`} onClick={handleSubmit} disabled={!active || !!session.running}>
            <Icon name="arrowUp" />{session.running === 'submit' ? 'Submitting…' : 'Submit'}
          </button>
        </div>

        <div className={styles.topbarRight}>
          {leaveRefused && <span className={styles.status} role="status">Finish or end the interview to leave this page.</span>}
          {session.state.status === 'between' && <span className={styles.status} role="status">Loading the next problem…</span>}
          {active && !session.connected && <span className={styles.status} role="status">Reconnecting…</span>}
          {session.endsAt && <Countdown endsAt={session.endsAt} />}
          {active && <button className={styles.button} onClick={endInterview}>End interview</button>}
          {/* not links: the only way out of an interview is to finish or end it (the notice then links back) */}
          <span className={styles.profile} title={user.name}>
            <Avatar name={user.name} />
          </span>
        </div>
      </header>

      <Group className={styles.workspace} orientation={narrow ? 'vertical' : 'horizontal'}>
        <Panel id="question" defaultSize="33%" minSize="20%">
          <QuestionPanel key={problem.sessionId} question={question} />
        </Panel>

        <Separator className={styles.separator} />

        <Panel id="editor" defaultSize="42%" minSize="25%">
          <Group orientation="vertical">
            <Panel
              id="code"
              panelRef={codeRef}
              minSize="20%"
              collapsible
              collapsedSize="0px"
              onResize={() => setConsoleMaximized(codeRef.current?.isCollapsed() ?? false)}
            >
              <section className={styles.panel} aria-label="Code editor">
                <header className={styles.panelHeader}>
                  <h2 className={styles.panelTitle}>Code</h2>
                  <span className={styles.lang} title="Chosen when the interview started">{LANGUAGES[problem.language]}</span>
                </header>
                <div className={styles.panelBody}>
                  <CodeEditor language={problem.language} value={code} onChange={setCode} onReady={setEditor} />
                </div>
              </section>
            </Panel>

            <Separator className={`${styles.separator} ${styles.separatorRow}`} />

            <Panel
              id="console"
              panelRef={consoleRef}
              defaultSize="36px" // starts collapsed: only the Testcase / Test Result header shows
              minSize="15%"
              collapsible
              collapsedSize="36px"
              onResize={() => setConsoleCollapsed(consoleRef.current?.isCollapsed() ?? false)}
            >
              <ConsolePanel
                key={problem.sessionId}
                tests={question.publicTests}
                tab={consoleTab}
                onTabChange={setConsoleTab}
                result={session.result}
                running={!!session.running}
                runError={session.runError}
                collapsed={consoleCollapsed}
                maximized={consoleMaximized}
                onToggleCollapse={() => (consoleCollapsed ? consoleRef.current?.resize('35%') : consoleRef.current?.collapse())}
                onToggleMaximize={() => {
                  if (consoleMaximized) return codeRef.current?.expand();
                  codeRef.current?.collapse();
                }}
              />
            </Panel>
          </Group>
        </Panel>

        <Separator className={styles.separator} />
        <Panel
          id="interviewer"
          panelRef={chatRef}
          defaultSize="25%"
          minSize="18%"
          maxSize="45%"
          collapsible
          collapsedSize={narrow ? '44px' : '40px'}
          onResize={() => setChatCollapsed(chatRef.current?.isCollapsed() ?? false)}
        >
          <InterviewerPanel
            collapsed={chatCollapsed}
            onMinimize={() => chatRef.current?.collapse()}
            onExpand={() => chatRef.current?.expand()}
            messages={[welcome(user.name, problem), ...session.messages]}
            typing={session.typing}
            canSend={active && !session.chatPaused}
            onSend={session.sendChat}
          />
        </Panel>
      </Group>

      {notice}
    </div>
  );
}

// The interviewer's opening message for each problem. Built here rather than by the server, so it is always
// the same and comes back after a refresh; it is not part of the saved conversation.
function welcome(name: string, { question, interview }: Problem): ChatMessage {
  const minutes = Math.round(interview.timeLimit / 60_000);
  const text = interview.problemIndex === 0
    ? [
      `Hi ${name.split(/\s+/)[0]}, I'll be your interviewer today. This is a ${LEVEL_NAMES[interview.level].toLowerCase()} interview: ${interview.problemCount} problems in ${minutes} minutes, one after the other. We start with ${question.title}.`,
      '',
      'How this works:',
      '• Talk me through your thinking. I care about how you get there, not just the final code.',
      "• I won't write the code for you, but you can ask me to clarify the problem or check an idea.",
      '• Run tests your code against the examples, as often as you like.',
      "• Submit runs the hidden tests and moves you to the next problem. You can't go back, so submit when you're done.",
      "• If you seem stuck, I'll check in with a nudge.",
      '',
      'When you are ready, tell me how you would approach the problem.',
    ]
    : [
      `That's problem ${interview.problemIndex} done. Next up: ${question.title}. The clock keeps running, so use the time that's left.`,
      '',
      'Same as before: walk me through your approach first.',
    ];
  return { role: 'interviewer', at: '', text: text.join('\n') };
}

// one tab per problem: submitted ones are ticked, the current one is highlighted, later ones stay locked
// until the one before is submitted. There is no going back, so the tabs show progress and aren't clickable.
function ProblemTabs({ current, count }: { current: number; count: number }) {
  return (
    <ol className={styles.steps} aria-label="Problems">
      {Array.from({ length: count }, (_, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'locked';
        return (
          <li
            key={i}
            className={`${styles.step} ${state === 'done' ? styles.stepDone : ''} ${state === 'locked' ? styles.stepLocked : ''}`}
            aria-current={state === 'current' ? 'step' : undefined}
            title={state === 'locked' ? `Submit problem ${i} to unlock` : state === 'done' ? 'Submitted' : undefined}
          >
            {state === 'done' && <Icon name="check" />}
            {state === 'locked' && <Icon name="lock" />}
            Problem {i + 1}
            {state !== 'current' && <span className={styles.srOnly}>{state === 'done' ? ' (submitted)' : ' (locked)'}</span>}
          </li>
        );
      })}
    </ol>
  );
}
