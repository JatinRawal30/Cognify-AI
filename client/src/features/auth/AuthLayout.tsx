import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Logo } from '../../shared/Logo';
import s from './auth.module.css';

type Props = {
  title: string;
  lede: string;
  note: ReactNode; // what the interviewer's sticky note says
  footer: ReactNode; // the way to the other page
  children: ReactNode; // the form
};

// The frame both the login and the register page sit in: the dark room, the form card, and a note from the interviewer.
export function AuthLayout({ title, lede, note, footer, children }: Props) {
  return (
    <div className={s.page} data-theme="room">
      <header className={s.top}>
        <Link to="/" viewTransition><Logo height={30} /></Link>
      </header>

      <main className={s.main}>
        <section className={s.card}>
          <h1 className={s.title}>
            <span className={s.marked}>
              {title}
              {/* the same marker stroke as the homepage headline; it draws itself once (CSS) */}
              <svg viewBox="0 0 590 22" preserveAspectRatio="none" aria-hidden="true">
                <path d="M6 15 C 110 7, 330 4, 584 11" pathLength={1} />
              </svg>
            </span>
          </h1>
          <p className={s.lede}>{lede}</p>
          {children}
          <p className={s.switch}>{footer}</p>
        </section>

        <aside className={s.note}>
          <p className={s.noteKicker}>From your interviewer</p>
          {note}
        </aside>
      </main>
    </div>
  );
}

// A labelled input. The hint, when there is one, is read out with the field.
export function Field({ label, hint, ...input }: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className={s.field}>
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint && <p id={`${id}-hint`} className={s.hint}>{hint}</p>}
    </div>
  );
}
