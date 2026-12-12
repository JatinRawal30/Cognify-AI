// the few small icons the homepage needs; all decorative
type Props = { size?: number };
const base = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

export const ArrowRight = ({ size = 16 }: Props) => <svg {...base} width={size} height={size}><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
export const ArrowUp = ({ size = 13 }: Props) => <svg {...base} width={size} height={size}><path d="M12 19V5M6 11l6-6 6 6" /></svg>;
export const Play = ({ size = 12 }: Props) => <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true"><path d="M6 4l14 8-14 8z" /></svg>;
export const Lock = ({ size = 11 }: Props) => <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true"><path d="M7 10V8a5 5 0 0 1 10 0v2h1.5v11h-13V10zm2.5 0h5V8a2.5 2.5 0 0 0-5 0z" /></svg>;
