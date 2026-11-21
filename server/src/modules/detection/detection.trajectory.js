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
