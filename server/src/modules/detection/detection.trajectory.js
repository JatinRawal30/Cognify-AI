import { Snapshot } from './detection.model.js';

// stuck index over the interview, highest per minute: [{ minute, stuckIndex }]
export async function getStuckTrajectory(sessionId, startTime) {
    const snapshots = await Snapshot.find({ sessionId }).select('metrics.stuckIndex createdAt').sort({ createdAt: 1 }).lean();
    const perMinute = new Map();
    for (const s of snapshots) {
        const minute = Math.floor((s.createdAt.getTime() - startTime) / 60_000);
        perMinute.set(minute, Math.max(perMinute.get(minute) ?? 0, s.metrics?.stuckIndex ?? 0));
    }
    return [...perMinute].map(([minute, stuckIndex]) => ({ minute, stuckIndex }));
}

// the results page's replay: the code and stuck index of every cycle, oldest first. Empty once the snapshots expire (30 days).
// The fields are picked one by one, so the LLM prompts stored next to them never leave the server.
export async function getReplay(sessionId) {
    const snapshots = await Snapshot.find({ sessionId })
        .select('code metrics.stuckIndex metrics.threshold createdAt')
        .sort({ createdAt: 1 })
        .lean();
    return snapshots.map((s) => ({
        at: s.createdAt.getTime(),
        code: s.code ?? '',
        stuckIndex: s.metrics?.stuckIndex ?? 0,
        threshold: s.metrics?.threshold ?? null,
    }));
}
