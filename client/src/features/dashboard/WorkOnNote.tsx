import { m, useReducedMotion } from 'motion/react';
import { Link } from 'react-router';
import { SPRING } from '../home/homeMotion';
import s from './dashboard.module.css';
import { shortDate } from './dashboardStats';
import type { WorkOn } from './useDashboardData';

const COUNT = ['', 'One thing', 'Two things'];

// A sticky note with what the newest evaluation said to work on. It lands last, about half a second in.
export function WorkOnNote({ workOn }: { workOn: WorkOn }) {
  const reduce = useReducedMotion();

  return (
    <aside className={s.noteCol} aria-labelledby="note-h">
      <m.div
        className={s.note}
        initial={reduce ? false : { opacity: 0, y: -12, rotate: -4, scale: 1.04 }}
        animate={{ opacity: 1, y: 0, rotate: -1.2, scale: 1 }}
        transition={{ ...SPRING, delay: 0.52, opacity: { duration: 0.2, delay: 0.52 } }}
      >
        <p className={s.noteKicker}>From your last evaluation</p>
        <h2 className={s.noteTitle} id="note-h">{COUNT[workOn.items.length]} to work on next time</h2>
        <ul className={s.noteList}>
          {workOn.items.map((item) => <li key={item}>{item}</li>)}
        </ul>
        <p className={s.noteFrom}>
          <span>{workOn.title} · {shortDate(workOn.at)}</span>
          <Link to={`/results/${workOn.interviewId}`}>Read it →</Link>
        </p>
      </m.div>
    </aside>
  );
}
