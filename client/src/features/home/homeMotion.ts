import { useReducedMotion, type Variants } from 'motion/react';

export const EASE = [0.22, 1, 0.36, 1] as const; // same curve as --ease-out
export const SPRING = { type: 'spring', stiffness: 320, damping: 18 } as const; // things that pop or land

// fade in while rising `y` px, `delay` seconds after its turn
export const rise = (y = 12, delay = 0): Variants => ({
  hidden: { opacity: 0, y },
  shown: { opacity: 1, y: 0, transition: { duration: 0.48, ease: EASE, delay } },
});

// a parent that reveals its children `gap` seconds apart
export const stagger = (gap: number, delay = 0): Variants => ({
  hidden: {},
  shown: { transition: { staggerChildren: gap, delayChildren: delay } },
});

// An SVG stroke that draws itself.
// pathSpacing is set because the library's default gap makes the dash pattern exactly as long as the path,
// so a second dash starts at the very end and its round cap shows as a stray dot while drawing.
export const draw = (delay = 0, duration = 0.6): Variants => ({
  hidden: { pathLength: 0, pathSpacing: 2, opacity: 0 },
  shown: { pathLength: 1, pathSpacing: 2, opacity: 1, transition: { delay, duration, ease: EASE, opacity: { delay, duration: 0.01 } } },
});

// Props for something that animates once, the first time it scrolls into view.
// With reduced motion it starts in its final state instead.
export function useReveal(amount = 0.3) {
  const reduce = useReducedMotion();
  return { initial: reduce ? false : 'hidden', whileInView: 'shown', viewport: { once: true, amount } } as const;
}
