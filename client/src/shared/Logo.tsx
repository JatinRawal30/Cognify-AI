import raw from '../assets/cognify.svg?raw';
import styles from './Logo.module.css';

// inlined (not <img>) so the wordmark takes the text colour: dark on light pages, light on the dark interview pages.
// The SVG carries its own role="img" and aria-label="Cognify".
const svg = raw
  .replace(/<metadata[\s\S]*?<\/metadata>/, '') // content-credentials manifest: not needed on the page
  .replace('fill="#1b2a3a"', 'fill="currentColor"');

export function Logo({ height = 28, className }: { height?: number; className?: string }) {
  return <span className={`${styles.logo} ${className ?? ''}`} style={{ height }} dangerouslySetInnerHTML={{ __html: svg }} />;
}
