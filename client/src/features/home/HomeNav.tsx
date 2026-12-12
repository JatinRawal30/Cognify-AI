import { Link } from 'react-router';
import { Logo } from '../../shared/Logo';
import s from './home.module.css';

export function HomeNav({ loggedIn }: { loggedIn: boolean }) {
  return (
    <header className={`${s.wrap} ${s.nav}`}>
      <Link to="/" className={s.navLogo}><Logo height={34} /></Link>
      <nav className={s.navLinks} aria-label="On this page">
        <a href="#how-it-works">How it works</a>
        <a href="#what-you-get">What you get</a>
      </nav>
      <div className={s.navAuth}>
        {loggedIn ? (
          <Link to="/dashboard" className={s.navButton}>Dashboard</Link>
        ) : (
          <>
            <Link to="/login" className={s.navLogin}>Log in</Link>
            <Link to="/register" className={s.navButton}>Register</Link>
          </>
        )}
      </div>
    </header>
  );
}
