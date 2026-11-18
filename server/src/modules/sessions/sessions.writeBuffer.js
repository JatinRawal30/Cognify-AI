// per-session write buffer, flushed to MongoDB every 5s with one batched $push per session (HLD 2.3)
import { Session } from './sessions.model.js';

const FLUSH_INTERVAL_MS = 5_000;
const buffers = new Map(); // sessionId -> { events, lineVersions, tabEvents }

export function bufferTelemetry(sessionId, { events = [], lineVersions = [], tabEvents = [] }) {
    let buf = buffers.get(sessionId);
    if (!buf) {
        buf = { events: [], lineVersions: [], tabEvents: [] };
        buffers.set(sessionId, buf);
    }
    buf.events.push(...events);
    buf.lineVersions.push(...lineVersions);
    buf.tabEvents.push(...tabEvents);
}

export async function flushSession(sessionId) {
    const buf = buffers.get(sessionId);
    if (!buf) return;
    // detach first so telemetry arriving during the write goes into a fresh buffer
    buffers.delete(sessionId);

    const push = {};
    if (buf.events.length) push.events = { $each: buf.events };
    if (buf.tabEvents.length) push.tabEvents = { $each: buf.tabEvents };
    for (const { line, ...version } of buf.lineVersions) {
        (push[`lineHistory.${line}`] ??= { $each: [] }).$each.push(version);
    }
    if (!Object.keys(push).length) return;

    try {
        await Session.updateOne({ sessionId }, { $push: push });
    } catch (err) {
        // put it back in front of anything newer so the next flush retries in order
        console.error(`flush failed for session ${sessionId}:`, err.message);
        const newer = buffers.get(sessionId);
        buffers.set(sessionId, newer ? {
            events: [...buf.events, ...newer.events],
            lineVersions: [...buf.lineVersions, ...newer.lineVersions],
            tabEvents: [...buf.tabEvents, ...newer.tabEvents],
        } : buf);
    }
}

export function startWriteBufferFlusher() {
    return setInterval(() => {
        for (const sessionId of buffers.keys()) flushSession(sessionId);
    }, FLUSH_INTERVAL_MS);
}
