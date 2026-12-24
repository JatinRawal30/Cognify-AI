import { Link } from 'react-router';
import { Avatar } from '../../shared/Avatar';
import { Logo } from '../../shared/Logo';
import s from './dashboard.module.css';

export function DashboardNav({ name, hasPast, onLogout }: { name: string; hasPast: boolean; onLogout: () => void }) {
  return (
    <div className={s.nav}>
      <div className={`${s.wrap} ${s.navRow}`}>
        <Link to="/"><Logo height={32} /></Link>
        <nav className={s.navLinks} aria-label="Dashboard">
          <a className={s.navOn} href="#top" aria-current="page">Dashboard</a>
          {hasPast && <a href="#past">Past interviews</a>}
        </nav>
        <div className={s.navRight}>
          <span className={s.who}><Avatar name={name} /><span>{name}</span></span>
          <button className={`${s.btn} ${s.btnText}`} onClick={onLogout}>Log out</button>
        </div>
      </div>
    </div>
  );
}
