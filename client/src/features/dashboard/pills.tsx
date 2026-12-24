import type { ReactNode } from 'react';
import type { Level, Rating } from '../../shared/types';
import { LEVEL_NAMES } from '../interview/names';
import s from './dashboard.module.css';

const BADGE: Record<Rating, string> = { 'Strong Pass': s.bStrong, Pass: s.bPass, Borderline: s.bBorder, Fail: s.bFail };

// an interview level or a problem's difficulty (a difficulty is always one of the level names too)
export const LevelPill = ({ level }: { level: Level }) => <span className={`${s.pill} ${s[`d_${level}`]}`}>{LEVEL_NAMES[level]}</span>;

// `children`: the marker circle, on the newest one
export const RatingBadge = ({ rating, children }: { rating: Rating; children?: ReactNode }) => (
  <span className={`${s.badge} ${BADGE[rating]}`}>{rating}{children}</span>
);
