import { useEffect, useState } from 'react';
import styles from './interview.module.css';

const LOW_MS = 5 * 60_000; // turns red in the last five minutes

export function Countdown({ endsAt }: { endsAt: number }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const left = Math.max(0, endsAt - now);
  const seconds = Math.ceil(left / 1000);
  const minutes = Math.floor(seconds / 60);

  return (
    <span className={`${styles.countdown} ${left < LOW_MS ? styles.countdownLow : ''}`} role="timer"
      aria-label={`${minutes} minutes left`}>
      {minutes}:{String(seconds % 60).padStart(2, '0')}
    </span>
  );
}
