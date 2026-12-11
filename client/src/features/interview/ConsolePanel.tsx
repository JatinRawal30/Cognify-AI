import { useState } from 'react';
import type { Question, RunResult } from '../../shared/types';
import { Icon } from './icons';
import { TestResultView } from './TestResultView';
import styles from './interview.module.css';

export type ConsoleTab = 'testcase' | 'result';

type Props = {
  tests: Question['publicTests'];
  tab: ConsoleTab; // the page switches to the result tab when you press Run
  onTabChange: (tab: ConsoleTab) => void;
  result: (RunResult & { runId: number }) | null;
  running: boolean;
  runError: string;
  collapsed: boolean;
  maximized: boolean;
  onToggleCollapse: () => void;
  onToggleMaximize: () => void;
};

// the console under the editor: the visible test cases, and the result of the last run
export function ConsolePanel(props: Props) {
  const { tests, tab, onTabChange, result, running, runError, collapsed, maximized, onToggleCollapse, onToggleMaximize } = props;
  const [caseIndex, setCaseIndex] = useState(0);
  const current = tests[caseIndex];

  function openTab(next: ConsoleTab) {
    onTabChange(next);
    if (collapsed) onToggleCollapse();
  }

  return (
    <section className={styles.panel} aria-label="Console">
      <header className={styles.panelHeader}>
        <div className={styles.tabs} role="tablist">
          <button role="tab" aria-selected={tab === 'testcase'} className={styles.tab} onClick={() => openTab('testcase')}>
            <Icon name="check" className={styles.iconCode} />Testcase
          </button>
          <span className={styles.tabDivider} aria-hidden="true" />
          <button role="tab" aria-selected={tab === 'result'} className={styles.tab} onClick={() => openTab('result')}>
            <Icon name="terminal" className={styles.iconCode} />Test Result
          </button>
        </div>
        <div className={styles.controls}>
          <button className={styles.iconButton} onClick={onToggleMaximize}
            aria-label={maximized ? 'Restore console' : 'Maximize console'} title={maximized ? 'Restore' : 'Maximize'}>
            <Icon name={maximized ? 'shrink' : 'expand'} />
          </button>
          <button className={styles.iconButton} onClick={onToggleCollapse}
            aria-label={collapsed ? 'Open console' : 'Collapse console'} title={collapsed ? 'Open' : 'Collapse'}>
            <Icon name={collapsed ? 'chevronUp' : 'chevronDown'} />
          </button>
        </div>
      </header>

      {!collapsed && (
        <div className={`${styles.panelBody} ${styles.console}`} role="tabpanel">
          {tab === 'result' && (
            running ? <p className={styles.consoleEmpty} role="status">Running your code…</p>
            : runError ? <p className={`${styles.consoleEmpty} ${styles.errorText}`} role="alert">{runError}</p>
            : result ? <TestResultView key={result.runId} result={result} />
            : <p className={styles.consoleEmpty}>You must run your code first</p>
          )}

          {tab === 'testcase' && current && (
            <>
              <div className={styles.cases}>
                {tests.map((_, i) => (
                  <button key={i} className={styles.case} aria-pressed={i === caseIndex} onClick={() => setCaseIndex(i)}>
                    Case {i + 1}
                  </button>
                ))}
              </div>
              {Object.entries(current.input).map(([name, value]) => (
                <div key={name} className={styles.field}>
                  <span className={styles.fieldLabel}>{name} =</span>
                  <code className={styles.fieldValue}>{JSON.stringify(value)}</code>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </section>
  );
}
