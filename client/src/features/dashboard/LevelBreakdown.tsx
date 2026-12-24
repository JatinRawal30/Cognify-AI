import { m } from 'motion/react';
import { EASE, rise, useReveal } from '../home/homeMotion';
import { LANGUAGES } from '../interview/names';
import s from './dashboard.module.css';
import { percent, type Summary } from './dashboardStats';
import { LevelPill } from './pills';

// How many rated problems of each difficulty were Pass or better. The bars grow from the left.
export function LevelBreakdown({ byDifficulty, languages }: Pick<Summary, 'byDifficulty' | 'languages'>) {
  const reveal = useReveal(0.2);

  return (
    <m.section className={s.card} aria-labelledby="lv-h" variants={rise(12, 0.06)} {...reveal}>
      <div className={s.cardHead}>
        <h2 id="lv-h">By difficulty</h2>
        <span>Passed / rated</span>
      </div>
      <ul className={s.lv}>
        {byDifficulty.map((d, i) => (
          <li key={d.difficulty} className={s.lvRow}>
            <LevelPill level={d.difficulty} />
            <div className={s.track} aria-hidden="true">
              <m.div
                className={s.fill}
                style={{ width: `${percent(d.passed, d.done)}%`, originX: 0 }}
                variants={{ hidden: { scaleX: 0 }, shown: { scaleX: 1, transition: { duration: 0.7, ease: EASE, delay: 0.2 + i * 0.06 } } }}
              />
            </div>
            <span className={s.lvCount}>{d.passed} / {d.done}</span>
          </li>
        ))}
      </ul>

      <h3 className={s.miniHead}>Languages</h3>
      <ul className={s.langRow}>
        {languages.map(([language, n]) => <li key={language} className={s.chip}>{LANGUAGES[language]}<b>{n}</b></li>)}
      </ul>
    </m.section>
  );
}
