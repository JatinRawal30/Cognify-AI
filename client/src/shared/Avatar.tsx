import styles from './Avatar.module.css';

// users have no profile picture on the server yet, so show their initials
export function Avatar({ name }: { name: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return <span className={styles.avatar} aria-hidden="true">{initials}</span>;
}
