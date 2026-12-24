import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router';
import { ApiError } from '../../shared/types';
import { useAuth } from './auth.context';
import { AuthLayout, Field } from './AuthLayout';
import s from './auth.module.css';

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
      else setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      lede="Practice with an interviewer who is actually watching."
      note={
        <>
          <h2>How an interview goes</h2>
          <ol>
            <li>Pick a level and a language.</li>
            <li>Solve two problems on one clock.</li>
            <li>Read my notes and your rating at the end.</li>
          </ol>
        </>
      }
      footer={<>Already have an account? <Link to="/login" viewTransition>Log in</Link></>}
    >
      <form className={s.form} onSubmit={handleSubmit}>
        <Field label="Name" name="name" autoComplete="name" maxLength={100} required />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        {/* the same rules the server checks, so most mistakes are caught before sending */}
        <Field
          label="Password" name="password" type="password" autoComplete="new-password" required
          minLength={8} hint="At least 8 characters, with a letter and a number."
        />
        {error && <p className={s.error} role="alert">{error}</p>}
        <button className={s.submit} disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>
    </AuthLayout>
  );
}
