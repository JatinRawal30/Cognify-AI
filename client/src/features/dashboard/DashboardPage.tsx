import { LazyMotion, domAnimation } from 'motion/react';
import { useNavigate } from 'react-router';
import { useAuth } from '../auth/auth.context';
import { HomeFooter } from '../home/HomeFooter';
import s from './dashboard.module.css';
import { DashboardNav } from './DashboardNav';
import { ledeFor } from './dashboardStats';
import { Greeting } from './Greeting';
import { LevelBreakdown } from './LevelBreakdown';
import { PastInterviews } from './PastInterviews';
import { RatingChart } from './RatingChart';
import { ResumeCard } from './ResumeCard';
import { StartInterview } from './StartInterview';
import { StatTiles } from './StatTiles';
import { useDashboardData } from './useDashboardData';
import { WorkOnNote } from './WorkOnNote';

// logged-in users only (wrapped in RequireAuth)
export default function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { state, retry } = useDashboardData();
  const ready = state.status === 'ready' ? state : null;
  const summary = ready?.summary;
  const name = user?.name ?? '';

  async function handleLogout() {
    await logout();
    navigate('/'); // back to the public home, not the login page
  }

  return (
    <LazyMotion features={domAnimation} strict>
      <div className={s.page} data-theme="room" id="top">
        <DashboardNav name={name} hasPast={!!summary?.past.length} onLogout={handleLogout} />

        <header className={`${s.wrap} ${s.head}`}>
          <Greeting name={name} lede={summary ? ledeFor(summary) : null} />
          {ready?.running && <ResumeCard running={ready.running} />}
        </header>

        <main className={s.wrap}>
          {/* the note's column is kept while loading, so the start card doesn't change width when the note arrives */}
          <div className={`${s.row} ${state.status === 'loading' || ready?.workOn ? s.rowStart : ''}`}>
            <StartInterview best={summary?.best ?? {}} running={!!ready?.running} />
            {ready?.workOn && <WorkOnNote workOn={ready.workOn} />}
          </div>

          {state.status === 'loading' && (
            <div role="status" aria-label="Loading your interviews">
              <div className={`${s.row} ${s.rowStats}`}>
                {[0, 1, 2, 3].map((i) => <div key={i} className={`${s.placeholder} ${s.phStat}`} />)}
              </div>
              <div className={`${s.placeholder} ${s.phBlock}`} />
            </div>
          )}

          {state.status === 'failed' && (
            <div className={`${s.card} ${s.message}`} role="alert">
              <p>We couldn't load your interviews. Check your connection and try again.</p>
              <button className={`${s.btn} ${s.btnGhost}`} onClick={retry}>Try again</button>
            </div>
          )}

          {summary && !summary.past.length && (
            <div className={`${s.card} ${s.message}`}>
              <p>Your interviews will show up here after your first one.</p>
            </div>
          )}

          {summary && summary.past.length > 0 && (
            <>
              <StatTiles summary={summary} />
              <div className={`${s.row} ${s.rowChart}`}>
                {summary.chart.length ? (
                  <RatingChart problems={summary.chart} />
                ) : (
                  <div className={`${s.card} ${s.message}`}><p>Your ratings will show up here once a problem has been evaluated.</p></div>
                )}
                <LevelBreakdown byDifficulty={summary.byDifficulty} languages={summary.languages} />
              </div>
              <PastInterviews interviews={summary.pastInterviews} total={summary.interviewsDone} />
            </>
          )}
        </main>

        <HomeFooter />
      </div>
    </LazyMotion>
  );
}
