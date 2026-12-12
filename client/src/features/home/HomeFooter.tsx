import { Logo } from '../../shared/Logo';
import s from './home.module.css';

export function HomeFooter() {
  return (
    <footer className={s.footer}>
      <div className={`${s.wrap} ${s.footerRow}`}>
        <Logo height={24} />
        <p>AI technical interviews you can practise any time.</p>
        <p className={s.copyright}>© 2026 Cognify</p>
      </div>
    </footer>
  );
}
