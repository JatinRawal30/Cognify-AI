import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { QuestionListItem } from '../../shared/types';
import { useAuth } from '../auth/auth.context';
import { questionsApi } from '../questions/questions.api';

// logged-in users only (wrapped in RequireAuth). Past interviews go here next.
export default function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [questions, setQuestions] = useState<QuestionListItem[]>([]);

  useEffect(() => {
    questionsApi.list().then(setQuestions).catch(() => setQuestions([]));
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
    </main>
  );
}
