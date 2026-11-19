// Tier 1: stuck index S from 7 weighted signals (LLD 3). Pure functions: no I/O, no clock unless passed in.
import defaults from '../../config/defaults.js';

const cfg = defaults.detection;

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const mean = (xs) => (xs.length ? sum(xs) / xs.length : null);
const round1 = (n) => Math.round(n * 10) / 10;
const scale = (value, saturation) => Math.min(100, Math.max(0, (value / saturation) * 100));

// metrics are per interval (since the last LINE_METRICS for that line), not running totals. The frontend must send them that way.
export function extractSignals(state, now) {
    const since = now - cfg.windowMs;
    const earlierMetrics = [];
    const recentMetrics = [];
    let oscillatingLines = 0;

    for (const versions of state.lineHistory.values()) {
        let recentEdits = 0;
        for (const v of versions) {
            const recent = v.receivedAt >= since;
            if (recent) recentEdits++;
            if (v.metrics) (recent ? recentMetrics : earlierMetrics).push(v.metrics);
        }
        if (recentEdits >= cfg.oscillationMinEdits) oscillatingLines++;
    }

    const pick = (list, key) => list.map((m) => m[key]).filter((x) => typeof x === 'number');
    const flags = (list, key) => list.map((m) => m[key]).filter((x) => typeof x === 'boolean');

    // typed before but nothing in the window: they've gone quiet, which is the strongest idle signal there is
    const silent = recentMetrics.length === 0 && earlierMetrics.length > 0;

    const active = sum(pick(recentMetrics, 'activeMs'));
    const idle = sum(pick(recentMetrics, 'idleMs'));
    const idlePercent = silent ? 100 : (active + idle > 0 ? (idle / (active + idle)) * 100 : 0);

    const outliers = flags(recentMetrics, 'delayOutlier');
    const delayOutlierFreq = outliers.length ? outliers.filter(Boolean).length / outliers.length : 0;

    // baseline is their pace before the window, so a slowdown isn't diluted by the slowdown itself
    const baselineRate = mean(pick(earlierMetrics, 'keystrokeRate'));
    const recentRate = mean(pick(recentMetrics, 'keystrokeRate'));
    let keystrokeRateDrop = 0;
    if (silent) keystrokeRateDrop = 100;
    else if (baselineRate > 0 && recentRate !== null) keystrokeRateDrop = Math.max(0, 1 - recentRate / baselineRate) * 100;

    return {
        idlePercent,
        avgChurnRatio: mean(pick(recentMetrics, 'churnRatio')) ?? 0,
        failureStreak: state.failureStreak,
        delayOutlierFreq,
        undoFrequency: sum(pick(recentMetrics, 'undoCount')),
        keystrokeRateDrop,
        sameLineOscillation: oscillatingLines,
    };
}

export function computeStuckIndex(signals) {
    const { weights: w, saturation: s } = cfg;
    return round1(
        w.idle * scale(signals.idlePercent, s.idlePercent)
        + w.churn * scale(signals.avgChurnRatio, s.churnRatio)
        + w.failures * scale(signals.failureStreak, s.failureStreak)
        + w.delayOutliers * scale(signals.delayOutlierFreq, s.delayOutlierFreq)
        + w.undos * scale(signals.undoFrequency, s.undos)
        + w.keystrokeDrop * Math.min(100, signals.keystrokeRateDrop)
        + w.oscillation * scale(signals.sameLineOscillation, s.oscillatingLines),
    );
}

export function helpLevelFor(S) {
    const i = cfg.helpLevelBounds.findIndex((bound) => S < bound);
    return i === -1 ? cfg.helpLevelBounds.length : i;
}

// one 30s cycle's verdict. The snapshot loop decides what to do with it.
export function evaluateStuck(state, now = Date.now()) {
    const ageMs = now - state.startTime;
    const T = cfg.thresholds[state.difficulty] ?? cfg.thresholds.medium;
    const signals = extractSignals(state, now);

    const inGrace = ageMs < cfg.gracePeriodMs;
    const S = inGrace ? 0 : computeStuckIndex(signals); // LLD 3.3: S = 0 during the grace period

    let zone = 'calm';
    if (S >= T) zone = 'breach';
    else if (S >= T - cfg.warmZoneMargin) zone = 'warm';

    // why we're holding back even though S is high, so snapshots explain themselves
    let blockedBy = null;
    if (inGrace) blockedBy = 'grace';
    else if (state.observationUntil && now < state.observationUntil) blockedBy = 'observation';
    else if (state.lastEscalationAt && now - state.lastEscalationAt < cfg.cooldownMs) blockedBy = 'cooldown';

    return {
        S,
        T,
        zone,
        blockedBy,
        shouldCheckWithSlm: zone !== 'calm' && !blockedBy,
        helpLevel: helpLevelFor(S),
        // matches the Snapshot model's metrics fields
        metrics: {
            progressiveSeconds: Math.floor(ageMs / 1000),
            stuckIndex: S,
            threshold: T,
            avgChurnRatio: round1(signals.avgChurnRatio),
            failureStreak: signals.failureStreak,
            pasteCount: state.pasteCount,
            tabAwayCount: state.tabAwayCount,
            tabAwayTotalMs: state.tabAwayTotalMs,
            idlePercent: round1(signals.idlePercent),
            undoFrequency: signals.undoFrequency,
            keystrokeRateDrop: round1(signals.keystrokeRateDrop),
            sameLineOscillation: signals.sameLineOscillation,
            delayOutlierFreq: round1(signals.delayOutlierFreq),
        },
    };
}
