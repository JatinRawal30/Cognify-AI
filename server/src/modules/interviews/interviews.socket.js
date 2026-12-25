import { bus, EVENTS } from '../../shared/events/bus.js';
import { NotFoundError } from '../../shared/errors/AppError.js';
import { parseOrThrow } from '../../shared/middleware/validate.js';
import { safe } from '../../shared/socket/safe.js';
import { getQuestionById } from '../questions/index.js';
import { gradeOnTimeout } from '../execution/index.js';
import { startSession, endSession, getSessionState, restoreSession, interruptLostSessions } from '../sessions/index.js';
import {
    attachSession, createInterview, describeInterview, finishInterview,
    getActiveInterviewForUser, getInterviewState, loadActiveInterviews, recordSolved, remainingMs,
} from './interviews.service.js';
import { startInterviewSchema } from './interviews.validation.js';

// What a problem's clock does. ref.sessionId is filled in once the session exists; the callbacks fire on a later tick.
const clock = (io, ref) => ({
    onTick: (ms) => io.to(ref.sessionId).emit('timer-sync', { remainingMs: ms }),
    onTimeout: async () => {
        const { sessionId } = ref;
        try {
            // the code in the editor is graded with the hidden tests, as if it had been submitted at the last second
            const state = getSessionState(sessionId);
            const finalResults = state?.status === 'active' ? await gradeOnTimeout(state) : undefined;
            if (await endSession(sessionId, 'timeout', { finalResults })) io.to(sessionId).emit('session-ended', { sessionId, status: 'timeout' });
        } catch (err) {
            console.error(`timeout for session ${sessionId} failed:`, err);
        }
    },
});

// Starts problem `index` on whatever time the interview has left, and tells every tab of the interview.
// Sockets join two rooms: the interview's (lives across problems) and the current problem's session.
async function launchProblem(io, interview, index) {
    const ref = {};
    const { state, question } = await startSession({
        interviewId: interview.interviewId,
        problemIndex: index,
        userId: interview.userId,
        questionId: interview.questionIds[index],
        language: interview.language,
        timeLimit: remainingMs(interview),
        ...clock(io, ref),
    });
    const sessionId = ref.sessionId = state.sessionId;
    await attachSession(interview, sessionId, index);

    io.in(interview.interviewId).socketsJoin(sessionId);
    io.to(interview.interviewId).emit('session-created', {
        sessionId,
        question,
        initialCode: state.initialCode,
        timeLimit: state.timeLimit,
        startTime: state.startTime,
        interview: describeInterview(interview),
    });
}

export function registerInterviewSocketHandlers(socket, io) {
    const userId = socket.data.user.id;

    safe(socket, 'start-interview', async (payload) => {
        const { level, language } = parseOrThrow(startInterviewSchema, payload);
        const interview = await createInterview({ userId, level, language });
        socket.join(interview.interviewId);
        try {
            await launchProblem(io, interview, 0);
        } catch (err) {
            await finishInterview(interview, 'interrupted');
            throw err;
        }
    });

    // after a refresh or a dropped connection: back into the running interview, wherever it is
    safe(socket, 'resume-interview', async () => {
        const interview = getActiveInterviewForUser(userId);
        if (!interview) throw new NotFoundError('You have no interview in progress', 'NO_ACTIVE_INTERVIEW');
        socket.join(interview.interviewId);

        const state = interview.currentSessionId && getSessionState(interview.currentSessionId);
        if (!state || state.status !== 'active') return; // between problems: the next session-created reaches this socket via the interview room

        socket.join(state.sessionId);
        socket.emit('session-resumed', {
            sessionId: state.sessionId,
            question: await getQuestionById(state.questionId),
            language: state.language,
            currentCode: state.currentCode,
            timeLimit: state.timeLimit,
            startTime: state.startTime,
            remainingMs: remainingMs(interview),
            interview: describeInterview(interview),
        });
    });
}

// Once at boot, before the server listens: interviews that were running when the server stopped carry on.
// The browsers reconnect by themselves and send resume-interview, which finds them here again.
export async function resumeInterviews(io) {
    let resumed = 0;
    for (const interview of await loadActiveInterviews()) {
        const sessionId = interview.currentSessionId;
        // no running problem to go back to: the server died between two problems, or before the first save
        if (sessionId && await restoreSession(sessionId, clock(io, { sessionId }))) resumed++;
        else await finishInterview(interview, 'interrupted');
    }
    await interruptLostSessions();
    if (resumed) console.log(`picked up ${resumed} interview(s) that were running before the restart`);
}

// once at boot: a problem ended, so start the next one or end the interview
export function startInterviews(io) {
    bus.on(EVENTS.SESSION_ENDED, async ({ status, state, finalResults }) => {
        const interview = state.interviewId && getInterviewState(state.interviewId);
        if (!interview || interview.status !== 'active') return;
        interview.currentSessionId = null;

        if (finalResults?.allPassed) {
            try {
                await recordSolved(interview, state.questionId);
            } catch (err) {
                console.error(`could not mark question ${state.questionId} solved:`, err.message);
            }
        }

        const next = state.problemIndex + 1;
        const moreProblems = next < interview.questionIds.length;
        let finalStatus = status; // timeout, abandoned, interrupted end the whole interview
        if (status === 'submitted') {
            if (moreProblems && remainingMs(interview) > 0) {
                try {
                    return await launchProblem(io, interview, next);
                } catch (err) {
                    console.error(`could not start problem ${next + 1} of interview ${interview.interviewId}:`, err);
                    finalStatus = 'interrupted';
                }
            } else {
                finalStatus = moreProblems ? 'timeout' : 'completed';
            }
        }

        if (await finishInterview(interview, finalStatus)) {
            io.to(interview.interviewId).emit('interview-ended', { interviewId: interview.interviewId, status: finalStatus });
        }
    });
}
