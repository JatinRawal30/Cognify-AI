import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { InterviewListItem, InterviewStatus, Language, Level } from '../../shared/types';
import { useAuth } from '../auth/auth.context';
import { LANGUAGES, LEVEL_NAMES } from '../interview/names';
import { interviewsApi } from '../results/sessions.api';
import styles from './dashboard.module.css';
import { Logo } from '../../shared/Logo';

// what each level means; the server decides the same (interviews.service.js LEVELS)
const LEVELS: { id: Level; problems: string; minutes: number }[] = [
  { id: 'easy', problems: '1 easy + 1 medium problem', minutes: 40 },
  { id: 'medium', problems: '2 medium problems', minutes: 60 },
  { id: 'hard', problems: '1 medium + 1 hard problem', minutes: 90 },
  { id: 'extreme', problems: '2 hard problems', minutes: 120 },
];

const STATUS: Record<InterviewStatus, string> = {
  active: 'In progress',
  completed: 'Completed',
  timeout: 'Time ran out',
  abandoned: 'Ended early',
  interrupted: 'Stopped by a server restart',
};

const formatMinutes = (m: number) => (m < 60 ? `${m} min` : `${m / 60} hour${m === 60 ? '' : 's'}`);

// logged-in users only (wrapped in RequireAuth)
export default function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [interviews, setInterviews] = useState<InterviewListItem[]>([]);
  const [level, setLevel] = useState<Level>('easy');
  const [language, setLanguage] = useState<Language>('python');

  useEffect(() => {
    interviewsApi.list().then((r) => setInterviews(r.items)).catch(() => setInterviews([]));
  }, []);

  async function handleLogout() {
    await logout();
    navigate('/'); // back to the public home, not the login page
  }

  function start(e: FormEvent) {
    e.preventDefault();
    navigate(`/interview?level=${level}&language=${language}`);
  }

  const running = interviews.find((i) => i.status === 'active');

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link to="/"><Logo /></Link>
        <button className={styles.quiet} onClick={handleLogout}>Log out</button>
      </header>
      <h1 className={styles.title}>Hi {user?.name}</h1>

      {running && (
        <p className={styles.running}>
          You have an interview in progress. <Link to="/interview">Go back to it</Link>
        </p>
      )}

      <form className={styles.section} onSubmit={start}>
        <h2 className={styles.heading}>Start an interview</h2>
        <fieldset className={styles.levels}>
          <legend className={styles.label}>Level</legend>
          {LEVELS.map((l) => (
            <label key={l.id} className={styles.level}>
              <input type="radio" name="level" value={l.id} checked={level === l.id} onChange={() => setLevel(l.id)} />
              <span className={styles.levelName}>{LEVEL_NAMES[l.id]}</span>
              <span className={styles.levelInfo}>{l.problems} · {formatMinutes(l.minutes)}</span>
            </label>
          ))}
        </fieldset>

        <label className={styles.label}>
          Language
          <select className={styles.select} value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
            {Object.entries(LANGUAGES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>

        <p className={styles.hint}>Problems you've solved won't come up again.</p>
        <button className={styles.start}>Start interview</button>
      </form>

      <section className={styles.section}>
        <h2 className={styles.heading}>Past interviews</h2>
        {interviews.length === 0 && <p className={styles.hint}>Your finished interviews will show up here.</p>}
        <ul className={styles.history}>
          {interviews.map((i) => (
            <li key={i.interviewId}>
              <Link to={i.status === 'active' ? '/interview' : `/results/${i.interviewId}`}>
                {LEVEL_NAMES[i.level]} interview
              </Link>
              <span className={styles.hint}>
                {STATUS[i.status]} · solved {i.solvedCount} of {i.problemCount} · {new Date(i.startTime).toLocaleDateString()}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
