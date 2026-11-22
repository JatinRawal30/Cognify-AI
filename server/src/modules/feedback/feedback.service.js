// RL feedback (HLD 3.8): after each proactive hint, watch 3 min and score it +1 / 0 / -1.
// Only collects data: tuning the weights from it is a later offline job.
import defaults from '../../config/defaults.js';
import { getSessionState } from '../sessions/index.js';
import { RlFeedback } from './feedback.model.js';

const cfg = defaults.detection;
const HELP_REQUEST = /\b(hint|help|stuck|confused|lost|no idea|don'?t (get|understand|know)|what should i)\b/i;

// sessionId -> the hint being observed. Detection holds off during observation, so there is one per session at a time.
// shortcut: timers live in memory, a restart drops hints still being observed; store a resolveBy date in Mongo if that data matters
const watching = new Map();

const passRate = (run) => {
    const tests = run?.testResults ?? [];
    return tests.length ? tests.filter((t) => t.passed).length / tests.length : 0;
};

// pure: what happened between the hint and now. A pass *rate* because a submit adds the hidden tests to the total.
export function judge(entry, state) {
    const newRuns = state.submissions.slice(entry.submissionsBefore);
    const passRateAfter = Math.max(entry.passRateBefore, ...newRuns.map(passRate));

    const messageCount = Math.max(0, state.messageCount - entry.messageCountBefore);
    const messages = messageCount ? state.chatHistory.filter((e) => e.role === 'candidate').slice(-messageCount).map((e) => e.text) : [];

    // more tests passing, or detection's score fell out of the warm zone
    const progressed = passRateAfter > entry.passRateBefore || state.struggleScore < entry.threshold - cfg.warmZoneMargin;

    let candidateResponse;
    if (messages.some((m) => HELP_REQUEST.test(m))) candidateResponse = 'asked_more_help';
    else if (messageCount) candidateResponse = 'engaged';
    else candidateResponse = progressed ? 'silent_progressed' : 'silent_stuck';

    return {
        candidateResponse,
        postOutcome: progressed ? 'progressed' : 'still_stuck',
        // progress = the hint worked; stuck but talking = neutral; stuck and silent = it didn't land
        reward: progressed ? 1 : messageCount ? 0 : -1,
        stuckIndexAfter: state.struggleScore,
        passRateAfter,
    };
}

export async function startObservation({ sessionId, text, helpLevel, stuckIndex }) {
    const state = getSessionState(sessionId);
    if (!state) return;
    if (watching.has(sessionId)) await resolveObservation(sessionId, state);

    const threshold = cfg.thresholds[state.difficulty] ?? cfg.thresholds.medium;
    const entry = {
        startedAt: Date.now(),
        threshold,
        passRateBefore: passRate(state.submissions.at(-1)),
        submissionsBefore: state.submissions.length,
        messageCountBefore: state.messageCount,
    };
    entry.timer = setTimeout(() => {
        resolveObservation(sessionId).catch((err) => console.error(`feedback for session ${sessionId} failed:`, err));
    }, defaults.interviewer.observationMs);
    watching.set(sessionId, entry);

    // kept as a promise: the session can end before the insert finishes, resolve awaits it
    entry.doc = RlFeedback.create({
        sessionId,
        stuckIndex,
        slmShouldCallLlm: true, // a hint only goes out after the SLM (or its fallback) said so
        interviewerMessage: text,
        helpLevel,
        passRateBefore: entry.passRateBefore,
        weightsAtTime: Object.values(cfg.weights),
        thresholdAtTime: threshold,
        problemDifficulty: state.difficulty,
        problemId: state.questionId,
    }).catch((err) => {
        console.error(`could not save rl feedback for session ${sessionId}:`, err.message);
        return null;
    });
}

// at the end of the window, or early when the session ends. state is passed in on session end: it's already out of the store.
export async function resolveObservation(sessionId, state = getSessionState(sessionId)) {
    const entry = watching.get(sessionId);
    if (!entry) return null;
    watching.delete(sessionId);
    clearTimeout(entry.timer);
    if (!state) return null;

    const result = judge(entry, state);
    const doc = await entry.doc;
    if (doc) {
        try {
            await RlFeedback.updateOne({ _id: doc._id }, {
                $set: { ...result, observationWindowMs: Date.now() - entry.startedAt, resolvedAt: new Date() },
            });
        } catch (err) {
            console.error(`could not save rl feedback outcome for session ${sessionId}:`, err.message);
        }
    }
    return result;
}

// server shutdown cut the window short: leave the doc unresolved (resolvedAt null) rather than score half a window
export function dropObservation(sessionId) {
    clearTimeout(watching.get(sessionId)?.timer);
    watching.delete(sessionId);
}
