// per-session countdown . Knows nothing about sockets: the caller decides what a tick or timeout does.
const SYNC_INTERVAL_MS = 10_000;
const timers = new Map(); // sessionId -> { timeout, interval }

export function remainingMs(startTime, timeLimit) {
    return Math.max(0, startTime + timeLimit - Date.now());
}

export function createTimer(sessionId, { startTime, timeLimit, onTick, onTimeout }) {
    clearTimer(sessionId);

    // computed from startTime, not counted down, so drift or a late tick can't skew it
    const interval = setInterval(() => onTick?.(remainingMs(startTime, timeLimit)), SYNC_INTERVAL_MS);
    const timeout = setTimeout(() => {
        clearTimer(sessionId);
        onTimeout();
    }, remainingMs(startTime, timeLimit));

    timers.set(sessionId, { timeout, interval });
}

export function clearTimer(sessionId) {
    const t = timers.get(sessionId);
    if (!t) return null;
    clearTimeout(t.timeout);
    clearInterval(t.interval);
    timers.delete(sessionId);
}
