import { useState } from 'react';
import type { RunResult } from '../../shared/types';
import styles from './interview.module.css';

const FAILURE_TITLES: Record<Exclude<RunResult['status'], 'ok'>, string> = {
  compile_error: 'Compile Error',
  runtime_error: 'Runtime Error',
  timeout: 'Time Limit Exceeded',
  memory_limit: 'Memory Limit Exceeded',
  output_limit: 'Output Limit Exceeded',
};

const TIMEOUT_HELP = 'Your code took too long (10 s for Python and JavaScript, 15 s for Java, C and C++). Check for infinite loops or a slow algorithm.';

const show = (value: unknown) => JSON.stringify(value);

export function TestResultView({ result }: { result: RunResult }) {
  const [caseIndex, setCaseIndex] = useState(0);
  const visible = result.testResults.filter((t) => t.input !== null); // hidden tests reveal only pass/fail
  const hidden = result.testResults.filter((t) => t.input === null);
  const current = visible[caseIndex];

  if (result.status !== 'ok') {
    return (
      <>
        <h3 className={`${styles.verdict} ${styles.verdictBad}`}>{FAILURE_TITLES[result.status]}</h3>
        <pre className={`${styles.fieldValue} ${styles.errorText}`}>
          {result.status === 'timeout' ? TIMEOUT_HELP : result.error}
        </pre>
        <Stdout output={result.output} />
      </>
    );
  }

  const accepted = result.passed === result.total;
  return (
    <>
      <p className={styles.verdictLine}>
        <span className={`${styles.verdict} ${accepted ? styles.verdictGood : styles.verdictBad}`}>
          {accepted ? 'Accepted' : 'Wrong Answer'}
        </span>
        <span className={styles.status}>{result.passed} / {result.total} passed · {result.durationMs} ms</span>
      </p>

      <div className={styles.cases}>
        {visible.map((t, i) => (
          <button key={t.testId} className={styles.case} aria-pressed={i === caseIndex} onClick={() => setCaseIndex(i)}>
            <span className={t.passed ? styles.markGood : styles.markBad} aria-label={t.passed ? 'passed' : 'failed'}>{t.passed ? '✓' : '✕'}</span>
            Case {i + 1}
          </button>
        ))}
      </div>
      {hidden.length > 0 && (
        <p className={styles.status}>Hidden tests: {hidden.filter((t) => t.passed).length} / {hidden.length} passed</p>
      )}

      {current && (
        <>
          <Field label="Input">
            {Object.entries(current.input ?? {}).map(([k, v]) => `${k} = ${show(v)}`).join('\n')}
          </Field>
          {current.error
            ? <Field label="Error" error>{current.error}</Field>
            : <Field label="Output">{show(current.actual)}</Field>}
          <Field label="Expected">{show(current.expected)}</Field>
        </>
      )}
      <Stdout output={result.output} />
    </>
  );
}

function Field({ label, error, children }: { label: string; error?: boolean; children: string }) {
  return (
    <div className={styles.field}>
      <span className={styles.fieldLabel}>{label}</span>
      <pre className={`${styles.fieldValue} ${error ? styles.errorText : ''}`}>{children}</pre>
    </div>
  );
}

function Stdout({ output }: { output: string }) {
  return output ? <Field label="Stdout">{output}</Field> : null;
}
