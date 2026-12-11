import { Link } from 'react-router';
import { useAuth } from '../auth/auth.context';

// public: anyone can see it. The interview link goes to /dashboard, which asks for login if needed.
export default function HomePage() {
  const { user } = useAuth();
  return (
    <main>
      <nav>
        {user ? <Link to="/dashboard">Dashboard</Link> : <><Link to="/login">Log in</Link> <Link to="/register">Register</Link></>}
      </nav>
      <h1>Cognify</h1>
      <p>Practice coding interviews with an AI interviewer.</p>
      <Link to="/dashboard">Start an interview</Link>
    </main>
  );
}
