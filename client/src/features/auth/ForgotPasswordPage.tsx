import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../../shared/types';
import { authApi } from './auth.api';
import { AuthLayout, Field } from './AuthLayout';
import s from './auth.module.css';

export default function ForgotPasswordPage() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await authApi.forgotPassword(String(form.get('email')));
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Forgot your password?"
      lede="Enter your email and we'll send you a link to choose a new one."
      note={<><h2>It happens.</h2><p>The link works once and expires after 30 minutes.</p></>}
      footer={<>Remembered it? <Link to="/login" viewTransition>Log in</Link></>}
    >
      {sent ? (
        // the same answer whether the account exists or not, like the server
        <p className={s.lede} role="status">If there is an account for that email, a reset link is on its way. Check your inbox.</p>
      ) : (
        <form className={s.form} onSubmit={handleSubmit}>
          <Field label="Email" name="email" type="email" autoComplete="email" required />
          {error && <p className={s.error} role="alert">{error}</p>}
          <button className={s.submit} disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
        </form>
      )}
    </AuthLayout>
  );
}
