import { m, useReducedMotion } from 'motion/react';
import { Link } from 'react-router';
import c from '../../assets/languages/c.svg';
import cpp from '../../assets/languages/cplusplus.svg';
import java from '../../assets/languages/java.svg';
import javascript from '../../assets/languages/javascript.svg';
import python from '../../assets/languages/python.svg';
import { draw, rise, stagger } from './homeMotion';
import { ArrowRight } from './icons';
import s from './home.module.css';

// logos: Devicon (MIT)
const LANGUAGES = [['Python', python], ['JavaScript', javascript], ['Java', java], ['C', c], ['C++', cpp]];

export function Hero() {
  const reduce = useReducedMotion();
  return (
    <m.section className={`${s.wrap} ${s.hero}`} variants={stagger(0.08)} initial={reduce ? false : 'hidden'} animate="shown">
      <m.p className={s.pill} variants={rise(8)}><span className={s.pillDot} />Your AI technical interviewer</m.p>

      <m.h1 className={s.headline} variants={rise(12)}>
        Practice coding interviews <br className={s.wideBreak} />
        with an interviewer who's <br className={s.wideBreak} />
        <span className={s.marked}>
          actually watching.
          {/* the marker stroke draws itself once, just after the headline has risen */}
          <svg viewBox="0 0 590 22" preserveAspectRatio="none" aria-hidden="true">
            <m.path d="M6 15 C 110 7, 330 4, 584 11" variants={draw(0.5)} />
          </svg>
        </span>
      </m.h1>

      <m.p className={s.lede} variants={rise(12)}>
        Cognify sits beside you while you solve real problems. It notices when you're stuck, asks the question a
        good interviewer would ask, and writes you an honest evaluation when time's up.
      </m.p>

      <m.div className={s.heroActions} variants={rise(12)}>
        <Link to="/dashboard" viewTransition className={`${s.btn} ${s.btnPrimary}`}>Start an interview <ArrowRight /></Link>
        <a href="#how-it-works" className={`${s.btn} ${s.btnQuiet}`}>See how it works</a>
      </m.div>

      <m.div className={s.langs} variants={rise(8)}>
        <span id="solve-in">Solve in</span>
        {/* the list slides left without stopping; a second copy follows it, so the loop has no gap */}
        <div className={s.langsWindow}>
          <div className={s.langsTrack}>
            {[false, true].map((copy) => (
              <ul key={String(copy)} aria-labelledby={copy ? undefined : 'solve-in'} aria-hidden={copy || undefined}>
                {LANGUAGES.map(([name, logo]) => <li key={name}><img src={logo} alt="" width={18} height={18} />{name}</li>)}
              </ul>
            ))}
          </div>
        </div>
      </m.div>
    </m.section>
  );
}
