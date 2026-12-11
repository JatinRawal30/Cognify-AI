import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { QuestionListItem, SessionListItem } from '../../shared/types';
import { useAuth } from '../auth/auth.context';
import { questionsApi } from '../questions/questions.api';
import { sessionsApi } from '../results/sessions.api';

// logged-in users only (wrapped in RequireAuth)
export default function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [questions, setQuestions] = useState<QuestionListItem[]>([]);
  const [sessions, setSessions] = useState<SessionListItem[]>([]);

  useEffect(() => {
    questionsApi.list().then(setQuestions).catch(() => setQuestions([]));
    sessionsApi.list().then((r) => setSessions(r.items)).catch(() => setSessions([]));
  }, []);

  async function handleLogout() {
    await logout();
    navigate('/'); // back to the public home, not the login page
  }

  return (
    <main style={{ padding: 24, maxWidth: '70ch' }}>
      <h1>Hi {user?.name}</h1>
      <button onClick={handleLogout}>Log out</button>

      <h2>Start an interview</h2>
      <ul>
        {questions.map((q) => (
          <li key={q._id}>
            <Link to={`/interview/${q._id}`}>{q.title}</Link> ({q.difficulty.label})
          </li>
        ))}
      </ul>

      <h2>Past interviews</h2>
      {sessions.length === 0 && <p>Your finished interviews will show up here.</p>}
      <ul>
        {sessions.map((s) => (
          <li key={s.sessionId}>
            {s.status === 'active' && s.questionId
              ? <Link to={`/interview/${s.questionId._id}`}>{s.questionId.title}</Link>
              : <Link to={`/results/${s.sessionId}`}>{s.questionId?.title ?? 'Deleted question'}</Link>}
            {' '}({s.status === 'active' ? 'in progress' : s.interviewSummary?.rating ?? s.status}, {new Date(s.startTime).toLocaleDateString()})
          </li>
        ))}
      </ul>
    </main>
  );
}
