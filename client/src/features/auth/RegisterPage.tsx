import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router';
import { ApiError } from '../../shared/types';
import { useAuth } from './auth.context';
import { Logo } from '../../shared/Logo';

export default function RegisterPage() {
  const { user, register } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/dashboard" replace />;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await register(String(form.get('name')), String(form.get('email')), String(form.get('password')));
    } catch (err) {
      // validation errors list each broken rule in details
      if (err instanceof ApiError) setError(err.details?.map((d) => d.message).join('. ') ?? err.message);
      else setError('Could not reach the server');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <Link to="/"><Logo height={36} /></Link>
      <h1>Register</h1>
      <input name="name" placeholder="Name" aria-label="Name" required />
      <input name="email" type="email" placeholder="Email" aria-label="Email" required />
      <input name="password" type="password" placeholder="Password" aria-label="Password" required />
      {error && <p role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Registering…' : 'Register'}</button>
      <p>Already have an account? <Link to="/login">Log in</Link></p>
    </form>
  );
}
