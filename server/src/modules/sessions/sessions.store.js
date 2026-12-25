// in-memory session state, source of truth during an interview (LLD 2). Mongo catches up via the write buffer
// and a checkpoint every few seconds, and a restart loads it back from there (sessions.service.js).
// shortcut: not shared across instances, move to Redis if we run more than one server
const sessions = new Map();

export function createSessionState({ sessionId, interviewId, problemIndex, userId, questionId, language, difficulty, initialCode, timeLimit }) {
    const state = {
        sessionId,
        interviewId,
        problemIndex,
        userId,
        questionId,
        language,
        difficulty,
        initialCode,
        currentCode: initialCode,
        startTime: Date.now(),
        endTime: null,
        timeLimit,
        status: 'active', // active | submitted | timeout | abandoned | interrupted

        lineHistory: new Map(), // line number -> versions
        tabEvents: [],
        submissions: [],

        failureStreak: 0,
        lastRunError: null,
        lastRunTestResults: null,

        pasteCount: 0, // pastes from outside the page only
        lastPasteFlagAt: null, // when the interviewer was last asked to react to a paste
        tabAwayCount: 0,
        tabAwayTotalMs: 0,
        lastTabAwayTs: null,

        snapshotCount: 0,
        helpLevel: 0, // 0-3
        struggleScore: 0, // 0-100

        messageCount: 0,
        lastMessageTs: null,
        injectionCooldownUntil: null,
        hintsGiven: [], // { at, helpLevel } per proactive hint, for the final evaluation (chatHistory is capped)
        chatHistory: [], // { role: 'candidate' | 'interviewer', text }, the interviewer prompt reads the last few

        lastEscalationAt: null, // detection's 60s cooldown starts here
        observationUntil: null, // set by the interviewer after a hint, detection holds off until then
    };
    sessions.set(sessionId, state);
    return state;
}

export function restoreSessionState(state) {
    sessions.set(state.sessionId, state);
    return state;
}

export function getSessionState(sessionId) {
    return sessions.get(sessionId);
}

export function deleteSessionState(sessionId) {
    sessions.delete(sessionId);
}

export function getActiveSessions() {
    return [...sessions.values()].filter((s) => s.status === 'active');
}
