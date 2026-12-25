import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError } from '../../shared/types';
import { authApi } from './auth.api';
import { AuthLayout, Field } from './AuthLayout';
import s from './auth.module.css';

// where the link in the reset email lands: /reset-password?token=...
export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await authApi.resetPassword(params.get('token') ?? '', String(form.get('password')));
      setDone(true);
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
      title="Choose a new password"
      lede="You'll use it the next time you log in."
      note={<><h2>One more thing.</h2><p>Changing your password logs you out on every device.</p></>}
      footer={done ? <Link to="/login" viewTransition>Log in</Link> : <>Link not working? <Link to="/forgot-password" viewTransition>Ask for a new one</Link></>}
    >
      {done ? (
        <p className={s.lede} role="status">Your password is changed. Log in with the new one.</p>
      ) : (
        <form className={s.form} onSubmit={handleSubmit}>
          <Field
            label="New password" name="password" type="password" autoComplete="new-password" required
            minLength={8} hint="At least 8 characters, with a letter and a number."
          />
          {error && <p className={s.error} role="alert">{error}</p>}
          <button className={s.submit} disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
        </form>
      )}
    </AuthLayout>
  );
}
