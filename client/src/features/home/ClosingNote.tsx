import { m } from 'motion/react';
import { Link } from 'react-router';
import { useReveal } from './homeMotion';
import { ArrowRight } from './icons';
import s from './home.module.css';

// the page's last word: a big sticky note that settles onto the wall as it scrolls in
export function ClosingNote() {
  const reveal = useReveal(0.4);
  return (
    <section className={`${s.wrap} ${s.closing}`}>
      <m.div
        className={s.note}
        variants={{
          hidden: { opacity: 0, rotate: -3, y: 16 },
          shown: { opacity: 1, rotate: -1, y: 0, transition: { type: 'spring', stiffness: 160, damping: 16, opacity: { duration: 0.25 } } },
        }}
        {...reveal}
      >
        <div>
          <h2>Make your next interview a practice run.</h2>
          <p>Make an account, pick a level, and start in under a minute.</p>
        </div>
        <Link to="/dashboard" viewTransition className={`${s.btn} ${s.btnInk}`}>Start an interview <ArrowRight /></Link>
      </m.div>
    </section>
  );
}
