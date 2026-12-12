import NumberFlow from '@number-flow/react';
import { m, useInView, useReducedMotion } from 'motion/react';
import { useRef } from 'react';
import { draw, rise, stagger, useReveal } from './homeMotion';
import s from './home.module.css';

const FEATURES = [
  ["Notices when you're stuck", 'It follows how you edit and run your code, and checks in at the moment a person would.'],
  ['Asks, never tells', "It won't write the code for you. It guides you with questions, so the solution stays yours."],
  ['Runs your real code', 'Run checks the examples as often as you like. Submit runs the hidden tests.'],
  ['Grades you fairly', 'Strong Pass, Pass, Borderline or Fail, with reasons you can act on next time.'],
];

export function WhatYouGet() {
  const reveal = useReveal();
  return (
    <section id="what-you-get" className={`${s.wrap} ${s.section} ${s.what}`}>
      <div>
        <m.div variants={rise(12)} {...reveal}>
          <p className={s.label}>What you get</p>
          <h2 className={s.h2}>An interviewer, <br />not a hint button.</h2>
        </m.div>

        <m.ul className={s.features} variants={stagger(0.04)} {...reveal}>
          {FEATURES.map(([title, body]) => (
            <m.li key={title} variants={rise(12)}>
              <h3>{title}</h3>
              <p>{body}</p>
            </m.li>
          ))}
        </m.ul>

        <m.figure className={s.quote} variants={rise(12)} {...reveal}>
          <blockquote>"Can you help me think through this?"</blockquote>
          <figcaption>You can talk to it the way you'd talk to a real interviewer.</figcaption>
        </m.figure>
      </div>

      <EvaluationCard />
    </section>
  );
}

// a sample of the evaluation you get after an interview
function EvaluationCard() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.4 });
  const reduce = useReducedMotion();
  const reveal = useReveal(0.25);
  const count = (n: number) => (seen || reduce ? n : 0); // the numbers count up when the card is first seen

  return (
    <m.div ref={ref} className={s.evalCard} variants={rise(16)} {...reveal}>
      <div className={s.evalHead}>
        <div>
          <h3>Easy interview</h3>
          <p className={s.evalMeta}>Python · 36 min · Dec 12</p>
        </div>
        {/* the badge springs in, then a marker circles it */}
        <m.span
          className={s.passBadge}
          variants={{
            hidden: { opacity: 0, scale: 0.7 },
            shown: { opacity: 1, scale: 1, transition: { type: 'spring', stiffness: 320, damping: 18, delay: 0.25 } },
          }}
        >
          Pass
          <svg viewBox="0 0 100 56" preserveAspectRatio="none" aria-hidden="true">
            <m.path d="M40 5 C 66 0, 96 8, 96 27 C 96 46, 70 53, 46 52 C 22 51, 3 44, 4 27 C 5 12, 22 5, 52 4" variants={draw(0.55, 0.7)} />
          </svg>
        </m.span>
      </div>

      <dl className={s.tiles}>
        <div><dd><NumberFlow value={count(2)} />/2</dd><dt>Problems solved</dt></div>
        <div><dd><NumberFlow value={count(9)} />/9</dd><dt>Hidden tests</dt></div>
        <div><dd><NumberFlow value={count(36)} />m</dd><dt>Time taken</dt></div>
      </dl>

      <p className={s.evalSummary}>
        Explained the plan before coding and got a correct first version quickly. After one question about repeated
        counting, switched to a single counting pass without help.
      </p>

      <h4 className={s.evalLabel}>Went well</h4>
      <ul className={`${s.evalList} ${s.evalGood}`}>
        <li>Talked through the approach before writing code</li>
        <li>Checked the empty and unequal-length cases</li>
      </ul>

      <h4 className={s.evalLabel}>To work on</h4>
      <ul className={`${s.evalList} ${s.evalTodo}`}>
        <li>Spot the repeated work before running the code</li>
        <li>State the time complexity without being asked</li>
      </ul>
    </m.div>
  );
}
