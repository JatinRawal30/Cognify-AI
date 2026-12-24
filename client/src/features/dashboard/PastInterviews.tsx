import { m } from 'motion/react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { InterviewStatus } from '../../shared/types';
import { draw, rise, stagger, useReveal } from '../home/homeMotion';
import { ArrowRight } from '../home/icons';
import { LANGUAGES } from '../interview/names';
import s from './dashboard.module.css';
import { minutes, shortDate, titleOf, type PastInterview, type Problem } from './dashboardStats';
import { LevelPill, RatingBadge } from './pills';

const FIRST = 5;
// why an interview ended, when it wasn't a normal finish
const WHY: Partial<Record<InterviewStatus, string>> = { timeout: 'Time ran out', abandoned: 'Ended early', interrupted: 'Interrupted' };

// how a problem ended: [dot colour, words]
const outcomeOf = (p: Problem): [string, string] =>
  !p.finalResults ? ['', 'Not submitted'] : p.finalResults.allPassed ? [s.dotOk, 'Accepted'] : [s.dotPart, 'Some tests failed'];

// One block per interview, newest first, with its problems under it. `total` is how many finished interviews there are in all.
export function PastInterviews({ interviews, total }: { interviews: PastInterview[]; total: number }) {
  const reveal = useReveal(0.15);
  const [all, setAll] = useState(false);
  const shown = all ? interviews : interviews.slice(0, FIRST);

  return (
    <section className={s.card} id="past" aria-labelledby="past-h">
      <div className={s.cardHead}>
        <h2 id="past-h">Past interviews</h2>
        <span>Newest first</span>
      </div>

      <div className={s.table} role="table" aria-labelledby="past-h">
        <div className={`${s.tr} ${s.th}`} role="row">
          <span role="columnheader">Interview</span>
          <span role="columnheader">Level</span>
          <span role="columnheader" className={s.wide}>Language</span>
          <span role="columnheader">Date</span>
          <span role="columnheader" className={s.wide}>Hidden tests</span>
          <span role="columnheader" className={s.wide}>Time used</span>
          <span role="columnheader">Result</span>
          <span />
        </div>
        {/* interviews fade up 40ms apart; then a marker circles the newest result */}
        <m.div role="presentation" variants={stagger(0.04)} {...reveal}>
          {shown.map((i, index) => (
            // interviews added by "See all" arrive after the list has played, so they fade in on their own
            <m.div key={i.interviewId} className={s.group} role="rowgroup" variants={rise(8)} {...(index >= FIRST && { initial: 'hidden', animate: 'shown' })}>
              <div className={s.tr} role="row">
                <span role="cell" className={s.problem}>
                  {/* the link's ::after covers the block, so the interview and its problems all open the results */}
                  <Link className={s.rowLink} to={`/results/${i.interviewId}`}>Interview #{i.number}</Link>
                  <span className={s.solved}>{i.solvedCount} of {i.problemCount} solved</span>
                </span>
                <span role="cell"><LevelPill level={i.level} /></span>
                <span role="cell" className={`${s.dim} ${s.wide}`}>{LANGUAGES[i.language]}</span>
                <span role="cell" className={s.dim}>{shortDate(i.endTime ?? i.startTime)}</span>
                <span role="cell" className={`${s.mono} ${s.wide}`}>{i.hiddenTotal ? `${i.hiddenPassed} / ${i.hiddenTotal}` : '–'}</span>
                <span role="cell" className={`${s.mono} ${s.wide}`}>{i.endTime ? `${Math.min(minutes(i.endTime - i.startTime), minutes(i.timeLimit))} / ${minutes(i.timeLimit)}m` : '–'}</span>
                <span role="cell" className={s.result}>
                  {i.rating ? (
                    <RatingBadge rating={i.rating}>
                      {index === 0 && (
                        <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
                          <m.path d="M58 3 C 22 1, 3 9, 4 21 C 5 34, 34 39, 62 37 C 88 35, 98 26, 96 16 C 94 6, 74 2, 46 4" variants={draw(0.62, 0.7)} />
                        </svg>
                      )}
                    </RatingBadge>
                  ) : (
                    <span className={s.dim}>Not rated</span>
                  )}
                  {WHY[i.status] && <span className={s.why}>{WHY[i.status]}</span>}
                </span>
                <span className={s.rowArrow} aria-hidden="true"><ArrowRight size={14} /></span>
              </div>
              {i.problems.map((p, n) => {
                const [dot, words] = outcomeOf(p);
                return (
                  <div key={p.sessionId} className={`${s.tr} ${s.sub}`} role="row">
                    <span role="cell" className={s.subName}>
                      <span className={s.step} aria-hidden="true">{n + 1}</span>
                      <span>{titleOf(p)}</span>
                    </span>
                    <span role="cell" className={`${s.mono} ${s.wide}`}>{p.finalResults ? `${p.finalResults.hiddenPassed} / ${p.finalResults.hiddenTotal}` : '–'}</span>
                    <span role="cell" className={s.outcome}><i className={dot} />{words}</span>
                  </div>
                );
              })}
            </m.div>
          ))}
        </m.div>
      </div>

      <div className={s.seeAll}>
        <span>Showing {shown.length} of {total} interviews</span>
        {interviews.length > FIRST && (
          <button onClick={() => setAll(!all)} aria-expanded={all}>{all ? 'Show fewer' : 'See all interviews →'}</button>
        )}
      </div>
    </section>
  );
}
