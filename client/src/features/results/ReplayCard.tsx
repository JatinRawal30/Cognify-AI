import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { Language } from '../../shared/types';
import d from '../dashboard/dashboard.module.css';
import { CodeEditor } from '../interview/CodeEditor';
import { LANGUAGES } from '../interview/names';
import { formatClock, latest, ticks, type Moment, type Replay } from './replay';
import s from './results.module.css';

const KEY_STEP_MS = 30_000; // arrow keys: one snapshot
const PLAY_TICK_MS = 100;
const PLAY_TICKS = 200; // a whole problem plays in 20 seconds

// The stuck graph, the code and the conversation, all showing the same moment.
export function ReplayCard({ replay: r, language, note }: { replay: Replay; language: Language; note?: string }) {
  const [picked, setPicked] = useState<number | null>(null); // null = not touched yet, so the finished code shows
  const [playing, setPlaying] = useState(false);
  const t = picked ?? r.duration;
  const running = playing && t < r.duration;

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setPicked((prev) => Math.min(r.duration, (prev ?? 0) + r.duration / PLAY_TICKS)), PLAY_TICK_MS);
    return () => clearInterval(id);
  }, [running, r.duration]);

  function seek(to: number) {
    setPlaying(false);
    setPicked(Math.min(r.duration, Math.max(0, to)));
  }

  function togglePlay() {
    if (!running && t >= r.duration) setPicked(0);
    setPlaying(!running);
  }

  const frame = latest(r.frames, t)!; // the first frame is at 0
  const score = latest(r.points, t)?.score;
  const stuck = score !== undefined && r.threshold !== null && score >= r.threshold;
  const everStuck = r.peak && r.threshold !== null && r.peak.score >= r.threshold;

  return (
    <section className={`${d.card} ${s.replay}`} aria-labelledby="replay-h">
      <div className={s.replayHead}>
        <div>
          <h2 id="replay-h">Replay</h2>
          <p className={s.replayLede}>
            {note ?? (everStuck
              ? <>You were most stuck at {formatClock(r.peak!.at)}. <button className={s.textButton} onClick={() => seek(r.peak!.at)}>See that moment</button></>
              : 'Your stuck score never reached the hint line.')}
          </p>
        </div>
        <ul className={s.legend}>
          {r.points.length > 0 && <li><i className={s.keyLine} />Stuck score</li>}
          {r.threshold !== null && <li><i className={s.keyDash} />Hint line</li>}
          <li><i className={`${s.mark} ${s.markOk}`}>✓</i>Run passed</li>
          <li><i className={`${s.mark} ${s.markBad}`}>✕</i>Run failed</li>
          <li><i className={`${s.mark} ${s.markHint}`}>?</i>Hint</li>
        </ul>
      </div>

      <Timeline replay={r} t={t} score={score} onSeek={seek} />

      <div className={s.controls}>
        <button className={`${d.btn} ${d.btnGhost}`} onClick={togglePlay}>
          <svg className={s.playIcon} width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
            <path d={running ? 'M2 1h3v10H2zM7 1h3v10H7z' : 'M2 0.5 11 6 2 11.5z'} />
          </svg>
          {running ? 'Pause' : 'Play'}
        </button>
        <span className={s.clock}>{formatClock(t)} <small>/ {formatClock(r.duration)}</small></span>
        {score !== undefined && (
          <span className={`${s.score} ${stuck ? s.scoreStuck : ''}`}>{stuck ? 'Stuck' : 'Steady'} <b>{Math.round(score)}</b> / 100</span>
        )}
      </div>

      <div className={s.stage}>
        <div className={s.pane}>
          <div className={s.paneHead}>
            <h3>Your code</h3>
            <span>{LANGUAGES[language]} · saved at {formatClock(frame.at)}</span>
          </div>
          <div className={s.editor}><CodeEditor language={language} value={frame.code} readOnly /></div>
        </div>
        <Moments moments={r.moments} t={t} follow={picked !== null} onSeek={seek} />
      </div>
    </section>
  );
}

// The graph is also the slider: an invisible range input lies over it, so clicking, dragging, touch and the keyboard all work.
function Timeline({ replay: r, t, score, onSeek }: { replay: Replay; t: number; score?: number; onSeek: (t: number) => void }) {
  const clipId = useId();
  const left = (at: number) => `${(at / r.duration) * 100}%`;
  const line = r.points.map((p) => `${(p.at / r.duration) * 100} ${100 - p.score}`).join(' L');
  const hasGraph = r.points.length > 0;

  function handleKey(e: KeyboardEvent) {
    const step = { ArrowLeft: -KEY_STEP_MS, ArrowDown: -KEY_STEP_MS, ArrowRight: KEY_STEP_MS, ArrowUp: KEY_STEP_MS }[e.key];
    if (!step) return;
    e.preventDefault();
    onSeek(t + step);
  }

  return (
    <div className={s.timeline}>
      {hasGraph && (
        <div className={s.plot} aria-hidden="true">
          {/* stretched to the card's width; the strokes keep their thickness (vector-effect) */}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            {[0, 50, 100].map((y) => <path key={y} className={s.gridLine} d={`M0 ${y} H100`} />)}
            {r.threshold !== null && (
              <>
                <clipPath id={clipId}><rect width="100" height={100 - r.threshold} /></clipPath>
                <path className={s.stuckArea} clipPath={`url(#${clipId})`} d={`M0 100 L${line} V100 Z`} />
                <path className={s.hintLine} d={`M0 ${100 - r.threshold} H100`} />
              </>
            )}
            <path className={s.stuckLine} d={`M${line}`} />
          </svg>
          {[0, 50, 100].map((y) => <span key={y} className={s.yLabel} style={{ bottom: `${y}%` }}>{y}</span>)}
        </div>
      )}

      <div className={s.lane} aria-hidden="true">
        {r.moments.map((m) => m.kind === 'run'
          ? <i key={m.key} className={`${s.mark} ${m.ok ? s.markOk : s.markBad}`} style={{ left: left(m.at) }}>{m.ok ? '✓' : '✕'}</i>
          : m.hint && <i key={m.key} className={`${s.mark} ${s.markHint}`} style={{ left: left(m.at) }}>?</i>)}
      </div>

      <input
        className={s.range}
        type="range"
        min={0}
        max={r.duration}
        step="any"
        value={t}
        onChange={(e) => onSeek(e.target.valueAsNumber)}
        onKeyDown={handleKey}
        aria-label="Replay time"
        aria-valuetext={`${formatClock(t)} of ${formatClock(r.duration)}${score === undefined ? '' : `, stuck score ${Math.round(score)} of 100`}`}
      />
      <div className={s.playhead} style={{ left: left(t) }} aria-hidden="true" />

      <div className={s.xAxis} aria-hidden="true">
        {ticks(r.duration).map((at) => <span key={at} style={{ left: left(at) }}>{formatClock(at)}</span>)}
      </div>
    </div>
  );
}

// every run and message in order. What hasn't happened yet at `t` is dimmed.
function Moments({ moments, t, follow, onSeek }: { moments: Moment[]; t: number; follow: boolean; onSeek: (t: number) => void }) {
  const listRef = useRef<HTMLOListElement>(null);
  const now = latest(moments, t)?.key;

  // keep the current one in view, by scrolling the list only (scrollIntoView would move the page too)
  useEffect(() => {
    const list = listRef.current;
    if (!follow || !list) return;
    const el = list.querySelector<HTMLElement>('[data-now]');
    list.scrollTop = el ? el.offsetTop - list.clientHeight / 3 : 0;
  }, [now, follow]);

  return (
    <div className={s.pane}>
      <div className={s.paneHead}><h3>What happened</h3><span>Runs and conversation</span></div>
      {moments.length === 0 ? (
        <p className={s.paneEmpty}>You didn't run any code or talk to the interviewer on this problem.</p>
      ) : (
        <ol className={s.moments} ref={listRef} tabIndex={0} aria-label="Runs and conversation, oldest first">
          {moments.map((m) => (
            <li key={m.key} className={`${s.moment} ${m.at > t ? s.later : ''}`} data-now={m.key === now || undefined}>
              <button className={s.jump} onClick={() => onSeek(m.at)} aria-label={`Go to ${formatClock(m.at)}`}>{formatClock(m.at)}</button>
              {m.kind === 'run' ? (
                <p className={s.run}>
                  <i className={`${s.mark} ${m.ok ? s.markOk : s.markBad}`} aria-hidden="true">{m.ok ? '✓' : '✕'}</i>
                  <b>{m.label}</b> <span>{m.tests}</span>
                </p>
              ) : (
                <div className={`${s.message} ${m.mine ? s.mine : ''} ${m.hint ? s.hint : ''}`}>
                  <span className={s.speaker}>{m.mine ? 'You' : m.hint ? 'Interviewer, hint' : 'Interviewer'}</span>
                  <p>{m.text}</p>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
