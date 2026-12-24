import { m } from 'motion/react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Language, Level, Rating } from '../../shared/types';
import { SPRING, rise, stagger, useReveal } from '../home/homeMotion';
import { ArrowRight } from '../home/icons';
import { LANGUAGES, LEVEL_NAMES } from '../interview/names';
import s from './dashboard.module.css';
import { LevelPill } from './pills';

// minutes for each level; every level is 2 problems. The server decides the same (interviews.service.js LEVELS).
const LEVELS: [Level, number][] = [['easy', 40], ['medium', 60], ['hard', 90], ['extreme', 120]];

type Props = {
  best: Partial<Record<Level, Rating>>; // your best rating so far in each level
  running: boolean; // an interview is in progress, so a new one can't start
};

export function StartInterview({ best, running }: Props) {
  const reveal = useReveal(0.15);
  const [level, setLevel] = useState<Level>('easy');
  const [language, setLanguage] = useState<Language>('python');

  return (
    <m.section className={`${s.card} ${s.start}`} aria-labelledby="start-h" variants={rise()} {...reveal}>
      <p className={s.kicker}>New interview</p>
      <h2 className={s.startTitle} id="start-h">Pick a level and start.</h2>

      <m.div className={s.levels} role="group" aria-label="Level" variants={stagger(0.06, 0.08)}>
        {LEVELS.map(([id, mins]) => {
          const on = level === id;
          return (
            <m.div key={id} variants={rise()}>
              <button className={s.level} aria-pressed={on} onClick={() => setLevel(id)}>
                {/* picking a level springs the yellow ring and the tick in */}
                <m.span className={s.ring} initial={false} animate={{ opacity: on ? 1 : 0, scale: on ? 1 : 1.04 }} transition={{ ...SPRING, opacity: { duration: 0.14 } }} />
                <span className={s.levelName}>
                  <LevelPill level={id} />
                  <m.span className={s.tick} aria-hidden="true" initial={false} animate={{ scale: on ? 1 : 0 }} transition={SPRING}>✓</m.span>
                </span>
                <span className={s.levelSpec}>2 problems · {mins} min</span>
                <span className={s.levelBest}>{best[id] ? `Best: ${best[id]}` : 'Not tried yet'}</span>
              </button>
            </m.div>
          );
        })}
      </m.div>

      <div className={s.startFoot}>
        <div className={s.langs} role="group" aria-label="Language">
          <span className={s.langsLabel}>Solve in</span>
          {(Object.keys(LANGUAGES) as Language[]).map((id) => (
            <button key={id} className={s.chip} aria-pressed={language === id} onClick={() => setLanguage(id)}>{LANGUAGES[id]}</button>
          ))}
        </div>
        {running ? (
          <Link className={`${s.btn} ${s.btnPrimary}`} to="/interview" viewTransition>Resume your interview <ArrowRight /></Link>
        ) : (
          <Link className={`${s.btn} ${s.btnPrimary}`} to={`/interview?level=${level}&language=${language}`} viewTransition>
            Start {LEVEL_NAMES[level].toLowerCase()} interview <ArrowRight />
          </Link>
        )}
      </div>
      <p className={s.startHint}>
        {running ? 'Finish the interview in progress before starting a new one.' : "Problems you've solved won't come up again."}
      </p>
    </m.section>
  );
}
