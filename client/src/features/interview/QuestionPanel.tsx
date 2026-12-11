import type { Question } from '../../shared/types';
import { Icon } from './icons';
import styles from './interview.module.css';

const DIFFICULTY = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

export function QuestionPanel({ question }: { question: Question }) {
  const level = question.difficulty.label;
  const { statement, constraints } = splitQuestion(question.fullQuestion);
  return (
    <section className={styles.panel} aria-labelledby="question-title">
      <header className={styles.panelHeader}>
        <h2 className={styles.panelTitle}><Icon name="description" className={styles.iconDescription} />Description</h2>
      </header>
      <div className={`${styles.panelBody} ${styles.question}`}>
        <h1 id="question-title" className={styles.questionTitle}>{question.title}</h1>
        <p className={styles.meta}>
          <span className={`${styles.difficulty} ${styles[level]}`}>{DIFFICULTY[level]}</span>
        </p>
        <p className={styles.statement}>{statement}</p>

        {question.publicTests.map((t, i) => (
          <div key={i} className={styles.example}>
            <h3 className={styles.exampleTitle}>Example {i + 1}</h3>
            <pre className={styles.exampleBody}>
              <b>Input:</b> {Object.entries(t.input).map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join(', ')}{'\n'}
              <b>Output:</b> {JSON.stringify(t.output)}
              {t.explanation && <>{'\n'}<b>Explanation:</b> {t.explanation}</>}
            </pre>
          </div>
        ))}

        {constraints.length > 0 && (
          <>
            <h3 className={styles.exampleTitle}>Constraints</h3>
            <ul className={styles.constraints}>
              {constraints.map((c) => <li key={c}><code>{c}</code></li>)}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

// fullQuestion is "statement, Example N: lines, Constraints: list"; the examples are shown as boxes instead
function splitQuestion(text: string) {
  const [body, constraintText = ''] = text.split(/^Constraints:\s*$/m);
  const statement = body.split(/^Example \d+:/m)[0].trim();
  const constraints = constraintText.split('\n').map((l) => l.replace(/^-\s*/, '').trim()).filter(Boolean);
  return { statement, constraints };
}
