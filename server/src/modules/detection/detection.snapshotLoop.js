// every 30s, for every active session: heuristics → maybe SLM → save a Snapshot → maybe emit intervention.needed
import defaults from '../../config/defaults.js';
import { bus, EVENTS } from '../../shared/events/bus.js';
import { getActiveSessions } from '../sessions/index.js';
import { Snapshot } from './detection.model.js';
import { evaluateStuck } from './detection.heuristics.js';
import { evaluateWithSlm } from './detection.slm.js';

// an SLM call can take ~20s (two models x 10s timeout), so a session can still be busy when the next tick comes
const inFlight = new Set();

export async function analyseSession(state, now = Date.now()) {
    const verdict = evaluateStuck(state, now);
    state.snapshotCount++;
    state.struggleScore = verdict.S;
    state.helpLevel = verdict.helpLevel;

    const slm = verdict.shouldCheckWithSlm ? await evaluateWithSlm(state, verdict, now) : null;

    // the SLM call took a while: the session may have ended or the interviewer may have stepped in meanwhile
    const stillOpen = state.status === 'active' && !(state.observationUntil && Date.now() < state.observationUntil);
    const escalate = Boolean(slm?.shouldCallLlm) && stillOpen;

    if (escalate) {
        state.lastEscalationAt = Date.now();
        bus.emit(EVENTS.INTERVENTION_NEEDED, {
            sessionId: state.sessionId,
            helpLevel: verdict.helpLevel,
            stuckIndex: verdict.S,
            reasoning: slm.reasoning,
            fallbackUsed: slm.fallbackUsed,
        });
    }

    try {
        await Snapshot.create({
            sessionId: state.sessionId,
            code: state.currentCode,
            metrics: verdict.metrics,
            zone: verdict.zone,
            blockedBy: verdict.blockedBy ?? undefined,
            helpLevel: verdict.helpLevel,
            ...(slm && {
                prompt: slm.prompt,
                systemPrompt: slm.systemPrompt,
                response: slm.response,
                shouldCallLlm: slm.shouldCallLlm,
                reasoning: slm.reasoning,
                fallbackUsed: slm.fallbackUsed,
            }),
        });
    } catch (err) {
        console.error(`could not save snapshot for session ${state.sessionId}:`, err.message);
    }

    return { verdict, slm, escalated: escalate };
}

export function runSnapshotCycle() {
    for (const state of getActiveSessions()) {
        if (inFlight.has(state.sessionId)) continue;
        inFlight.add(state.sessionId);
        analyseSession(state)
            .catch((err) => console.error(`snapshot failed for session ${state.sessionId}:`, err))
            .finally(() => inFlight.delete(state.sessionId));
    }
}

export function startSnapshotLoop() {
    return setInterval(runSnapshotCycle, defaults.detection.snapshotIntervalMs);
}
