import NumberFlow from '@number-flow/react';
import { m } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { rise, useReveal } from '../home/homeMotion';
import { ArrowRight } from '../home/icons';
import { LANGUAGES, LEVEL_NAMES } from '../interview/names';
import s from './dashboard.module.css';
import type { Running } from './useDashboardData';

// Only shown while an interview is running. The orb breathing is the one loop on the page (CSS, off with reduced motion).
export function ResumeCard({ running }: { running: Running }) {
  const reveal = useReveal();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const left = Math.max(0, Math.floor((running.endsAt - now) / 1000));
  if (!left) return null; // the clock ran out while this page was open

  return (
    <m.aside className={s.resume} aria-label="Interview in progress" variants={rise(12, 0.12)} {...reveal}>
      <span className={s.orb} aria-hidden="true" />
      <div>
        <p className={s.resumeTitle}>Interview in progress</p>
        <p className={s.resumeMeta}>{running.title ?? 'Between problems'}</p>
        <p className={s.resumeMeta}>
          {LEVEL_NAMES[running.level]} · {LANGUAGES[running.language]} ·{' '}
          <span className={s.resumeLeft}>
            <NumberFlow value={Math.floor(left / 60)} />:<NumberFlow value={left % 60} format={{ minimumIntegerDigits: 2 }} /> left
          </span>
        </p>
      </div>
      <Link className={`${s.btn} ${s.btnGo}`} to="/interview" viewTransition>Resume <ArrowRight /></Link>
    </m.aside>
  );
}
