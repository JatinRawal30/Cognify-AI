import { m } from 'motion/react';
import type { ReactNode } from 'react';
import { draw, rise, stagger, useReveal } from './homeMotion';
import s from './home.module.css';

const STEPS: { title: string; body: string; picture: ReactNode }[] = [
  {
    title: 'Pick a level',
    body: 'Choose easy, medium or hard. Each interview gives you a set of problems and a fixed time to solve them.',
    picture: (
      <ul className={s.levels}>
        <li className={s.levelOn}>Easy interview<span className={s.tagEasy}>2 problems · 40 min</span></li>
        <li>Medium interview<span className={s.tagMedium}>Medium</span></li>
        <li>Hard interview<span className={s.tagHard}>Hard</span></li>
      </ul>
    ),
  },
  {
    title: 'Code and think out loud',
    body: 'Write and run code in the browser. Your interviewer stays quiet until you need it, and you can ask it anything.',
    picture: (
      <div className={s.miniChat}>
        <p className={`${s.bubble} ${s.bubbleMine}`}>Am I on the right track?</p>
        <p className={s.bubble}>You are. What happens when both strings are empty?</p>
      </div>
    ),
  },
  {
    title: 'Read your evaluation',
    body: "When time's up you get a rating, what went well, what to work on, and the full transcript.",
    picture: <p className={s.miniResult}><span className={s.passPill}>Pass</span>2 / 2 problems · 36 min</p>,
  },
];

export function HowItWorks() {
  const reveal = useReveal();
  return (
    <section id="how-it-works" className={`${s.wrap} ${s.section}`}>
      <m.div className={s.sectionHead} variants={rise(12)} {...reveal}>
        <div>
          <p className={s.label}>How it works</p>
          <h2 className={s.h2}>One interview, start to finish.</h2>
        </div>
        <p className={s.sectionAside}>No setup and no scheduling. Pick a level and you're in the room.</p>
      </m.div>

      {/* the three steps happen in this order, hence the numbers */}
      <m.ol className={s.steps} variants={stagger(0.06)} {...reveal}>
        {STEPS.map((step, i) => (
          <m.li key={step.title} className={s.step} variants={rise(12)}>
            <span className={s.ring} aria-hidden="true">
              <svg viewBox="0 0 40 40"><m.circle cx="20" cy="20" r="18.75" variants={draw(0.15, 0.7)} /></svg>
              0{i + 1}
            </span>
            <h3>{step.title}</h3>
            <p>{step.body}</p>
            <div className={s.stepPicture} aria-hidden="true">{step.picture}</div>
          </m.li>
        ))}
      </m.ol>
    </section>
  );
}
