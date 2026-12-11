import { useEffect, useState } from 'react';
import { Group, Panel, Separator, usePanelRef } from 'react-resizable-panels';
import { Link, useParams } from 'react-router';
import { Avatar } from '../../shared/Avatar';
import { ApiError, type Language, type Question } from '../../shared/types';
import { useMediaQuery } from '../../shared/useMediaQuery';
import { useAuth } from '../auth/auth.context';
import { questionsApi } from '../questions/questions.api';
import { CodeEditor } from './CodeEditor';
import { ConsolePanel, type ConsoleTab } from './ConsolePanel';
import { Countdown } from './Countdown';
import { Icon } from './icons';
import { InterviewerPanel } from './InterviewerPanel';
import { QuestionPanel } from './QuestionPanel';
import { SessionNotice } from './SessionNotice';
import { useInterviewSession } from './useInterviewSession';
import { useTelemetry, type MonacoEditor } from './useTelemetry';
import styles from './interview.module.css';

const LANGUAGES: Record<Language, string> = { python: 'Python', javascript: 'JavaScript', java: 'Java', c: 'C', cpp: 'C++' };

// keyed by question, so moving to another interview starts from fresh state and a fresh socket
export default function InterviewRoute() {
  const { questionId = '' } = useParams();
  return <InterviewPage key={questionId} questionId={questionId} />;
}

function InterviewPage({ questionId }: { questionId: string }) {
  const { user } = useAuth();
  const [question, setQuestion] = useState<Question | null>(null);
  const [error, setError] = useState('');
  const [language, setLanguage] = useState<Language>('python');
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

  useEffect(() => {
    questionsApi.get(questionId)
      .then((q) => {
        setQuestion(q);
        setLanguage('python');
        setCode(q.canonicalSkeleton.python);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not reach the server'));
  }, [questionId]);

  // starts once the question has loaded; after a refresh it rejoins the running interview and restores its code
  const session = useInterviewSession(question ? questionId : null, language, (saved) => {
    setLanguage(saved.language);
    setCode(saved.currentCode);
  });
  const active = session.state.status === 'active';
  useTelemetry(editor, active, session.sendTelemetry);

  if (error) {
    return (
      <main className={`${styles.page} ${styles.center}`}>
        <p role="alert">{error}</p>
        <Link to="/dashboard">Back to dashboard</Link>
      </main>
    );
  }
  if (!question || !user) return <main className={`${styles.page} ${styles.center}`}>Loading question…</main>;

  function changeLanguage(next: Language) {
    if (!question) return;
    const edited = code !== question.canonicalSkeleton[language];
    if (edited && !window.confirm('Switching language replaces your code with the starter code. Continue?')) return;
    setLanguage(next);
    setCode(question.canonicalSkeleton[next]);
  }

  function endInterview() {
    if (window.confirm('End the interview now? You cannot come back to it.')) session.endInterview();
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
    if (!window.confirm('Submit your solution? This runs the hidden tests too and ends the interview.')) return;
    session.submit(code);
    showResults();
  }


  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <Link to="/dashboard" className={styles.brand}>Cognify</Link>

        <div className={styles.actions}>
          <button className={styles.button} onClick={handleRun} disabled={!active || !!session.running}>
            <Icon name="play" />{session.running === 'run' ? 'Running…' : 'Run'}
          </button>
          <button className={`${styles.button} ${styles.submit}`} onClick={handleSubmit} disabled={!active || !!session.running}>
            <Icon name="upload" />{session.running === 'submit' ? 'Submitting…' : 'Submit'}
          </button>
        </div>

        <div className={styles.topbarRight}>
          {session.state.status === 'starting' && <span className={styles.status}>Starting interview…</span>}
          {active && !session.connected && <span className={styles.status} role="status">Reconnecting…</span>}
          {active && session.endsAt && <Countdown endsAt={session.endsAt} />}
          {active && <button className={styles.button} onClick={endInterview}>End interview</button>}
          <Link to="/dashboard" className={styles.profile} aria-label={`${user.name}, go to dashboard`} title={user.name}>
            <Avatar name={user.name} />
          </Link>
        </div>
      </header>

      <Group className={styles.workspace} orientation={narrow ? 'vertical' : 'horizontal'}>
        <Panel id="question" defaultSize="33%" minSize="20%">
          <QuestionPanel question={question} />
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
                  <h2 className={styles.panelTitle}><Icon name="code" className={styles.iconCode} />Code</h2>
                  <select
                    className={styles.select}
                    value={language}
                    onChange={(e) => changeLanguage(e.target.value as Language)}
                    aria-label="Language"
                    disabled={active} // the server grades in the language the interview started with
                    title={active ? 'The language is fixed once the interview starts' : undefined}
                  >
                    {Object.entries(LANGUAGES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                  </select>
                </header>
                <div className={styles.panelBody}>
                  <CodeEditor language={language} value={code} onChange={setCode} onReady={setEditor} />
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
            messages={session.messages}
            typing={session.typing}
            canSend={active && !session.chatPaused}
            onSend={session.sendChat}
          />
        </Panel>
      </Group>

      <SessionNotice state={session.state} result={session.result} onReplaceOther={session.replaceOther} />
    </div>
  );
}
