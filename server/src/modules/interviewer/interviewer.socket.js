import { bus, EVENTS } from '../../shared/events/bus.js';
import { parseOrThrow } from '../../shared/middleware/validate.js';
import { safe } from '../../shared/socket/safe.js';
import { getOwnedSession } from '../sessions/index.js';
import { guardInput } from './interviewer.guard.js';
import { enqueue } from './interviewer.queue.js';
import { chatMessageSchema } from './interviewer.validation.js';

// replies go to the session room, so a refreshed tab that rejoined still gets them
const toRoom = (io, sessionId) => (message) => io.to(sessionId).emit('interviewer-message', { sessionId, ...message });

const passedCount = (run) => run.testResults?.filter((t) => t.passed).length ?? 0;
const allPassed = (run) => run.status === 'ok' && passedCount(run) === (run.testResults?.length ?? 0);

// LLD 5.5: only comment on runs that tell something new, otherwise the interviewer talks after every click
export function worthCommenting({ run, prevRun, prevFailureStreak }) {
    if (!prevRun) return true; // first run
    if (allPassed(run)) return prevFailureStreak >= 2; // a breakthrough is worth it, success after success is not
    if (run.status !== prevRun.status || run.error !== prevRun.error) return true; // new kind of failure
    return passedCount(run) !== passedCount(prevRun);
}

export function registerInterviewerSocketHandlers(socket, io) {
    const userId = socket.data.user.id;

    // no direct reply: the answer arrives later as 'interviewer-message'
    safe(socket, 'chat-message', async (payload) => {
        const { sessionId, text } = parseOrThrow(chatMessageSchema, payload);
        const state = getOwnedSession(sessionId, userId);

        const verdict = guardInput(state, text);
        if (!verdict.ok) {
            // said in the interviewer's voice; reason + retryAfterMs let the UI disable the input for a while
            socket.emit('interviewer-message', { sessionId, text: verdict.reply, trigger: 'GUARD', reason: verdict.reason, retryAfterMs: verdict.retryAfterMs });
            return;
        }
        enqueue({ sessionId, trigger: 'CANDIDATE_MESSAGE', payload: { message: text }, emit: toRoom(io, sessionId) });
    });
}

// once at boot: the triggers that don't come from the candidate's chat
export function startInterviewer(io) {
    bus.on(EVENTS.INTERVENTION_NEEDED, ({ sessionId, helpLevel, stuckIndex, reasoning }) => {
        enqueue({ sessionId, trigger: 'PROACTIVE_GUIDANCE', payload: { helpLevel, stuckIndex, reasoning }, emit: toRoom(io, sessionId) });
    });

    bus.on(EVENTS.EXTERNAL_PASTE, ({ sessionId, text, awayMs }) => {
        enqueue({ sessionId, trigger: 'PASTE_DETECTED', payload: { pastedText: text, awayMs }, emit: toRoom(io, sessionId) });
    });

    bus.on(EVENTS.CODE_RAN, ({ sessionId, run, prevRun, prevFailureStreak }) => {
        if (!worthCommenting({ run, prevRun, prevFailureStreak })) return;
        enqueue({ sessionId, trigger: 'CODE_RUN', payload: { run, prevRun }, emit: toRoom(io, sessionId) });
    });
}
