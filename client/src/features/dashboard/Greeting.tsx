import { m } from 'motion/react';
import { draw, rise, useReveal } from '../home/homeMotion';
import s from './dashboard.module.css';

// "Saturday, Dec 12"
const today = () => new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

// fades up, then the marker line draws under the first name (the same stroke as the homepage headline)
export function Greeting({ name, lede }: { name: string; lede: string | null }) {
  const reveal = useReveal();
  const first = name.trim().split(/\s+/)[0];

  return (
    <m.div variants={rise()} {...reveal}>
      <p className={s.kicker}>{today()}</p>
      <h1 className={s.hello}>
        Welcome back,{' '}
        <span className={s.stroke}>
          {first}.
          <svg viewBox="0 0 200 18" preserveAspectRatio="none" aria-hidden="true">
            <m.path d="M4 12 C 50 5, 100 4, 140 8 S 185 13, 196 7" variants={draw(0.38)} />
          </svg>
        </span>
      </h1>
      <p className={s.lede}>{lede}</p>
    </m.div>
  );
}
