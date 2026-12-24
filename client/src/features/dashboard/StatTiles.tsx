import NumberFlow from '@number-flow/react';
import { m, useInView, useReducedMotion } from 'motion/react';
import { useRef } from 'react';
import { rise, stagger, useReveal } from '../home/homeMotion';
import s from './dashboard.module.css';
import { percent, type Summary } from './dashboardStats';

// Four numbers. The tiles fade up 40ms apart and count up from 0 once, the first time they are seen.
export function StatTiles({ summary: d }: { summary: Summary }) {
  const ref = useRef<HTMLDListElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.4 });
  const reduce = useReducedMotion();
  const reveal = useReveal(0.4);
  const count = (n: number) => (seen || reduce ? n : 0);
  const range = d.limitRange && (d.limitRange[0] === d.limitRange[1] ? d.limitRange[0] : `${d.limitRange[0]} to ${d.limitRange[1]}`);

  return (
    <m.dl ref={ref} className={`${s.row} ${s.rowStats}`} aria-label="Your numbers" variants={stagger(0.04)} {...reveal}>
      <m.div className={s.stat} variants={rise()}>
        <dt>Interviews done</dt>
        <dd className={s.statValue}><NumberFlow value={count(d.interviewsDone)} /></dd>
        <dd className={s.statSub}>{d.interviewsThisMonth ? <><b>+{d.interviewsThisMonth}</b> this month</> : 'None yet this month'}</dd>
      </m.div>
      <m.div className={s.stat} variants={rise()}>
        <dt>Pass rate</dt>
        <dd className={s.statValue}><NumberFlow value={count(percent(d.passedCount, d.ratedCount))} /><small>%</small></dd>
        <dd className={s.statSub}>{d.ratedCount ? `${d.passedCount} of ${d.ratedCount} problems rated Pass or better` : 'No rated problems yet'}</dd>
      </m.div>
      <m.div className={s.stat} variants={rise()}>
        <dt>Hidden tests passed</dt>
        <dd className={s.statValue}><NumberFlow value={count(d.hiddenPassed)} /><small> / {d.hiddenTotal}</small></dd>
        <dd className={s.statSub}>{d.hiddenTotal ? `${percent(d.hiddenPassed, d.hiddenTotal)}% across all submissions` : 'Nothing submitted yet'}</dd>
      </m.div>
      <m.div className={s.stat} variants={rise()}>
        <dt>Average time</dt>
        <dd className={s.statValue}><NumberFlow value={count(d.averageMinutes ?? 0)} /><small> min</small></dd>
        <dd className={s.statSub}>{range ? `per interview, of a ${range} min limit` : 'No finished interviews yet'}</dd>
      </m.div>
    </m.dl>
  );
}
