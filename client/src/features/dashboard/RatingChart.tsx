import { m } from 'motion/react';
import { useState } from 'react';
import type { Rating } from '../../shared/types';
import { SPRING, draw, rise, useReveal } from '../home/homeMotion';
import s from './dashboard.module.css';
import { ratingOf, shortDate, titleOf, type Problem } from './dashboardStats';

// drawn by hand in a 680 x 230 box: four rating rows, up to 10 problems left to right
const W = 680;
const H = 230;
const LEFT = 128;
const RIGHT = 659;
const ROWS: [Rating, number, string][] = [
  ['Strong Pass', 22, 'var(--go)'],
  ['Pass', 76, 'var(--go)'],
  ['Borderline', 130, 'var(--warn)'],
  ['Fail', 184, 'var(--bad)'],
];

// `problems` are the last rated ones, oldest first. The line draws, then the dots pop in 50ms apart.
export function RatingChart({ problems }: { problems: Problem[] }) {
  const reveal = useReveal(0.2);
  const [tip, setTip] = useState<number | null>(null);

  const step = problems.length > 1 ? (RIGHT - LEFT) / (problems.length - 1) : 0;
  const points = problems.map((p, i) => {
    const [, y, colour] = ROWS.find(([r]) => r === ratingOf(p))!;
    return { key: p.sessionId, x: LEFT + i * step, y, colour, rating: ratingOf(p)!, title: titleOf(p), date: shortDate(p.endTime ?? p.startTime) };
  });
  const shown = tip === null ? null : points[tip];

  return (
    <m.section className={s.card} aria-labelledby="trend-h" variants={rise()} {...reveal}>
      <div className={s.cardHead}>
        <h2 id="trend-h">Your ratings</h2>
        <span>Last {points.length === 1 ? 'problem' : `${points.length} problems`}</span>
      </div>

      <div className={s.chartScroll}>
        <div className={s.chart}>
          {/* the table below says the same thing to screen readers; the dots are still reachable by keyboard */}
          <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Rating for each problem, oldest to newest">
            <g className={s.grid} aria-hidden="true">
              {ROWS.map(([rating, y]) => <line key={rating} x1="104" x2="672" y1={y} y2={y} />)}
            </g>
            <g className={s.yLabel} textAnchor="end" aria-hidden="true">
              {ROWS.map(([rating, y]) => <text key={rating} x="90" y={y + 4}>{rating}</text>)}
            </g>
            <m.path className={s.trend} d={`M${points.map((p) => `${p.x} ${p.y}`).join(' L')}`} variants={draw(0.12, 1)} />
            {points.map((p, i) => (
              <m.circle
                key={p.key}
                className={s.dot}
                cx={p.x}
                cy={p.y}
                r={i === points.length - 1 ? 7 : 5.5} // the newest one is bigger
                fill={p.colour}
                variants={{ hidden: { scale: 0 }, shown: { scale: 1, transition: { ...SPRING, delay: 0.7 + i * 0.05 } } }}
              />
            ))}
            <g className={s.xLabel} textAnchor="middle" aria-hidden="true">
              {points.map((p) => <text key={p.key} x={p.x} y="216">{p.date}</text>)}
            </g>
            {points.map((p, i) => (
              <circle
                key={p.key}
                className={s.hit}
                cx={p.x}
                cy={p.y}
                r="18"
                tabIndex={0}
                role="img"
                aria-label={`${p.rating}: ${p.title}, ${p.date}`}
                onMouseEnter={() => setTip(i)}
                onMouseLeave={() => setTip(null)}
                onFocus={() => setTip(i)}
                onBlur={() => setTip(null)}
              />
            ))}
          </svg>
          <div className={`${s.tip} ${shown ? s.tipOn : ''}`} style={shown ? { left: `${(shown.x / W) * 100}%`, top: `${(shown.y / H) * 100}%` } : undefined} aria-hidden="true">
            {shown && <><b>{shown.rating}</b><span>{shown.title} · {shown.date}</span></>}
          </div>
        </div>
      </div>

      <table className={s.srOnly}>
        <caption>Your ratings, oldest to newest</caption>
        <thead><tr><th>Date</th><th>Problem</th><th>Rating</th></tr></thead>
        <tbody>
          {points.map((p) => <tr key={p.key}><td>{p.date}</td><td>{p.title}</td><td>{p.rating}</td></tr>)}
        </tbody>
      </table>
    </m.section>
  );
}
