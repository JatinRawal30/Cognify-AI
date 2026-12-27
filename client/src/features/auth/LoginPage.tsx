import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router';
import { ApiError } from '../../shared/types';
import { useAuth } from './auth.context';
import { AuthLayout, Field } from './AuthLayout';
import s from './auth.module.css';

export default function LoginPage() {
  const { user, login } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/dashboard" replace />; // also handles "just logged in"

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await login(String(form.get('email')), String(form.get('password')));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Log in"
      lede="Your interviews and your notes are on your dashboard."
      note={<><h2>Ready when you are.</h2><p>Your ratings, your past interviews and what to work on next are waiting for you.</p></>}
      footer={<>No account yet? <Link to="/register" viewTransition>Create one</Link></>}
    >
      <form className={s.form} onSubmit={handleSubmit}>
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <Link className={s.forgot} to="/forgot-password" viewTransition>Forgot your password?</Link>
        {error && <p className={s.error} role="alert">{error}</p>}
        <button className={s.submit} disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
    </AuthLayout>
  );
}
