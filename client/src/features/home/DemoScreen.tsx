import NumberFlow from '@number-flow/react';
import { m, useInView, useReducedMotion } from 'motion/react';
import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { Logo } from '../../shared/Logo';
import { EASE, rise, useReveal } from './homeMotion';
import { ArrowUp, Lock, Play } from './icons';
import s from './home.module.css';

// A static, non-interactive copy of the interview screen that plays one short scene on a loop.
// No editor, sockets or real interview components here: only divs and timers.

// the scene, in ms from its start
const T = {
  candidate: 600, good: 1500, typing: 2200, run: 6900, result: 7300,
  dots: 8000, hint: 9300, dotsAgain: 10400,
  final: 11000, // the frame shown when nothing may move
  fade: 11500, end: 12000,
};
const TICK = 33;
const UNITS_PER_MS = 0.036; // typing speed: one unit is one character
const LINE_PAUSE = 4; // units spent on the pause at the end of a line
const START_SECONDS = 27 * 60 + 16;

type Tok = [kind: 'k' | 't' | 'c' | 'p', text: string]; // keyword, type/builtin, constant, plain
const CODE: { indent: number; toks: Tok[] }[] = [
  { indent: 0, toks: [['k', 'def'], ['p', ' is_anagram(s: '], ['t', 'str'], ['p', ', t: '], ['t', 'str'], ['p', ') -> '], ['t', 'bool'], ['p', ':']] },
  { indent: 1, toks: [['k', 'if'], ['p', ' '], ['t', 'len'], ['p', '(s) != '], ['t', 'len'], ['p', '(t):']] },
  { indent: 2, toks: [['k', 'return'], ['p', ' '], ['c', 'False']] },
  { indent: 1, toks: [['k', 'for'], ['p', ' ch '], ['k', 'in'], ['p', ' s:']] },
  { indent: 2, toks: [['k', 'if'], ['p', ' s.count(ch) != t.count(ch):']] },
  { indent: 3, toks: [['k', 'return'], ['p', ' '], ['c', 'False']] },
  { indent: 1, toks: [['k', 'return'], ['p', ' '], ['c', 'True']] },
];
const CODE_UNITS = CODE.reduce((n, line) => n + line.toks.reduce((a, [, text]) => a + text.length, 0) + LINE_PAUSE, 0);
const EDITOR_LINES = 9;
const TOKEN_CLASS = { k: s.tokKeyword, t: s.tokType, c: s.tokConst, p: undefined };

// the scene's clock: runs only while `playing`, and starts over at the end
function useScene(playing: boolean) {
  const [time, setTime] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setTime((t) => (t + TICK >= T.end ? 0 : t + TICK)), TICK);
    return () => clearInterval(id);
  }, [playing]);
  return time;
}

function useCountdown(playing: boolean) {
  const [seconds, setSeconds] = useState(START_SECONDS);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setSeconds((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(id);
  }, [playing]);
  return seconds;
}

export function DemoScreen() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.3 }); // off screen: the scene and the clock stop
  const still = useReducedMotion() ?? false; // reduced motion: the final frame, no loop
  const playing = inView && !still;
  const time = useScene(playing);
  const seconds = useCountdown(playing);
  const reveal = useReveal(0.15);

  const t = still ? T.final : time;
  const typed = Math.max(0, Math.min(CODE_UNITS, Math.floor((t - T.typing) * UNITS_PER_MS)));
  const fading = t >= T.fade; // everything the scene added fades out before it starts over

  return (
    <section className={`${s.wrap} ${s.demoSection}`}>
      <p className={s.srOnly}>
        A preview of the interview screen: the problem on the left, your code and its test results in the middle,
        and a chat with the interviewer on the right. The interviewer answers your questions and steps in with a
        question of its own when it spots something in your code.
      </p>

      <m.div ref={ref} className={s.demo} aria-hidden="true" variants={rise(24)} {...reveal}>
        <DemoTopbar seconds={seconds} pressing={t >= T.run && t < T.run + 240} playing={playing} />
        <div className={s.demoPanels}>
          <DemoDescription />
          <div className={s.demoMiddle}>
            <div className={`${s.panel} ${s.codePanel}`}>
              <div className={s.panelHead}><b>Code</b><span className={s.panelLang}>python</span></div>
              <Fade out={fading}><DemoCode typed={typed} /></Fade>
            </div>
            <div className={`${s.panel} ${s.resultPanel}`}>
              <div className={`${s.panelHead} ${s.resultTabs}`}><span>Testcase</span><b>Test Result</b></div>
              <Fade out={fading}><DemoResult shown={t >= T.result} still={still} /></Fade>
            </div>
          </div>
          <DemoChat
            still={still}
            playing={playing}
            fading={fading}
            candidate={t >= T.candidate}
            good={t >= T.good}
            hint={t >= T.hint}
            dots={(t >= T.dots && t < T.hint) || t >= T.dotsAgain}
          />
        </div>
      </m.div>
    </section>
  );
}

function Fade({ out, children }: { out: boolean; children: ReactNode }) {
  return <m.div animate={{ opacity: out ? 0 : 1 }} transition={{ duration: 0.3, ease: EASE }}>{children}</m.div>;
}

const DemoTopbar = memo(function DemoTopbar({ seconds, pressing, playing }: { seconds: number; pressing: boolean; playing: boolean }) {
  return (
    <div className={s.demoTop}>
      <div className={s.demoTopLeft}>
        <Logo height={22} />
        <span className={s.demoLevel}>Easy interview</span>
        <span className={`${s.demoTab} ${s.demoTabOn}`}>Problem 1</span>
        <span className={s.demoTab}><Lock />Problem 2</span>
      </div>
      <div className={s.demoActions}>
        <m.span className={s.demoBtn} animate={{ scale: pressing ? 0.94 : 1 }} transition={{ duration: 0.14, ease: EASE }}><Play />Run</m.span>
        <span className={`${s.demoBtn} ${s.demoSubmit}`}><ArrowUp />Submit</span>
      </div>
      <div className={s.demoTopRight}>
        <span className={s.demoClock}>
          {/* animated: false while paused, so the digits don't roll when the page is first drawn */}
          <NumberFlow value={Math.floor(seconds / 60)} animated={playing} />:
          <NumberFlow value={seconds % 60} format={{ minimumIntegerDigits: 2 }} animated={playing} />
        </span>
        <span className={`${s.demoBtn} ${s.demoEnd}`}>End interview</span>
        <span className={s.demoAvatar}>AK</span>
      </div>
    </div>
  );
});

const DemoDescription = memo(function DemoDescription() {
  return (
    <div className={`${s.panel} ${s.descPanel}`}>
      <div className={s.panelHead}><b>Description</b></div>
      <div className={s.descBody}>
        <p className={s.descTitle}>Valid Anagram</p>
        <span className={s.easyPill}>Easy</span>
        <p>Given two strings s and t, return true if t is an anagram of s, and false otherwise.</p>
        <p>An anagram uses exactly the same characters the same number of times, in any order.</p>
        <p className={s.exampleTitle}>Example 1</p>
        <pre className={s.exampleBox}><b>Input:</b> s = "anagram", t = "nagaram"{'\n'}<b>Output:</b> true</pre>
        <p className={s.exampleTitle}>Example 2</p>
        <pre className={s.exampleBox}><b>Input:</b> s = "rat", t = "car"{'\n'}<b>Output:</b> false</pre>
      </div>
    </div>
  );
});

// What is on screen after `typed` units: each started line's text, and the line the caret is on
// (the end of the line being written).
function writeCode(typed: number) {
  const lines: ReactNode[] = [];
  let budget = typed;
  for (const [i, line] of CODE.entries()) {
    if (i > 0 && budget <= 0) break; // not reached yet
    const spans: ReactNode[] = [];
    for (const [j, [kind, text]] of line.toks.entries()) {
      const shown = text.slice(0, Math.max(0, budget));
      budget -= text.length;
      if (shown) spans.push(<span key={j} className={TOKEN_CLASS[kind]}>{shown}</span>);
    }
    budget -= LINE_PAUSE;
    lines.push(<>{'    '.repeat(line.indent)}{spans}</>);
  }
  return { lines, caretLine: lines.length - 1 };
}

const DemoCode = memo(function DemoCode({ typed }: { typed: number }) {
  const { lines, caretLine } = writeCode(typed);
  return (
    <pre className={s.code}>
      {Array.from({ length: EDITOR_LINES }, (_, i) => (
        <div key={i} className={s.codeLine}>
          <span className={s.lineNo}>{i + 1}</span>
          <span>{lines[i]}{i === caretLine && <span className={s.caret} />}</span>
        </div>
      ))}
    </pre>
  );
});

const DemoResult = memo(function DemoResult({ shown, still }: { shown: boolean; still: boolean }) {
  if (!shown) return <div className={s.resultBody}><p className={s.resultEmpty}>Run your code to see the result.</p></div>;
  const pop = (delay: number) => ({
    initial: still ? false : { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0 },
    transition: { delay, duration: 0.3, ease: EASE },
  });
  return (
    <div className={s.resultBody}>
      <m.p className={s.verdict} {...pop(0)}><b>Accepted</b>2 / 2 examples passed</m.p>
      <div className={s.cases}>
        <m.span {...pop(0.12)}><i>✓</i>Case 1</m.span>
        <m.span {...pop(0.2)}><i>✓</i>Case 2</m.span>
      </div>
    </div>
  );
});

type ChatProps = { still: boolean; playing: boolean; fading: boolean; candidate: boolean; good: boolean; hint: boolean; dots: boolean };

const DemoChat = memo(function DemoChat({ still, playing, fading, candidate, good, hint, dots }: ChatProps) {
  // bubbles spring up from 8px below
  const bubble = {
    initial: still ? false : { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    transition: { type: 'spring', stiffness: 380, damping: 26 },
  } as const;

  return (
    <div className={`${s.panel} ${s.chatPanel}`}>
      <div className={s.panelHead}>
        <b className={s.chatTitle}>
          {/* the only thing on the page that moves on its own: the interviewer breathes */}
          <m.span
            className={s.orb}
            animate={playing ? { scale: [1, 1.04, 1] } : { scale: 1 }}
            transition={playing ? { duration: 4, ease: 'easeInOut', repeat: Infinity } : { duration: 0.2 }}
          />
          Interviewer
        </b>
      </div>

      <div className={s.chatBody}>
        <p className={s.bubble}>Hi, I'll be your interviewer today. This is an easy interview: 2 problems in 40 minutes. We start with Valid Anagram.</p>
        <Fade out={fading}>
          <div className={s.chatScene}>
            {candidate && <m.p className={`${s.bubble} ${s.bubbleMine}`} {...bubble}>I'll check the lengths, then compare how often each letter appears in both strings.</m.p>}
            {good && <m.p className={s.bubble} {...bubble}>Good plan. Go ahead.</m.p>}
            {hint && (
              // a hint lands like a sticky note pressed onto the board
              <m.p
                className={s.hintNote}
                initial={still ? false : { opacity: 0, rotate: -4, scale: 1.04, y: -12 }}
                animate={{ opacity: 1, rotate: -0.8, scale: 1, y: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 18, opacity: { duration: 0.15 } }}
              >
                Both examples pass. How many times does s.count() walk the string? Could you count each letter only once?
              </m.p>
            )}
            {dots && <m.span className={s.dots} initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}><i /><i /><i /></m.span>}
          </div>
        </Fade>
      </div>

      <div className={s.composer}><span>Ask your interviewer…</span><b>Send</b></div>
    </div>
  );
});
