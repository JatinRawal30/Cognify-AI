import { bus, EVENTS } from '../../shared/events/bus.js';
import { ConflictError, NotFoundError } from '../../shared/errors/AppError.js';
import { parseOrThrow } from '../../shared/middleware/validate.js';
import { safe } from '../../shared/socket/safe.js';
import { getQuestionForGrading } from '../questions/index.js';
import { getOwnedSession, recordRun, stopClock, endSession } from '../sessions/index.js';
import { buildTestCases, runTests } from './execution.testRunner.js';
import { runCodeSchema } from './execution.validation.js';

// one run per session at a time: double-clicking Run shouldn't start two containers
const busy = new Set();

async function exclusive(sessionId, fn) {
    if (busy.has(sessionId)) throw new ConflictError('Your code is already running', 'RUN_IN_PROGRESS');
    busy.add(sessionId);
    try {
        return await fn();
    } finally {
        busy.delete(sessionId);
    }
}

async function grade(state, code, { includeHidden }) {
    const question = await getQuestionForGrading(state.questionId);
    if (!question) throw new NotFoundError('Question not found', 'QUESTION_NOT_FOUND');

    const harness = question.testHarness?.[state.language];
    if (!harness) throw new Error(`question ${state.questionId} has no ${state.language} harness`);

    const tests = buildTestCases(question, { includeHidden });
    const result = await runTests({ language: state.language, code, harness, tests, orderInsensitive: question.orderInsensitive });
    return { tests, result };
}

function summarize(tests, result) {
    const passedIds = new Set(result.testResults.filter((t) => t.passed).map((t) => t.testId));
    const count = (hidden) => {
        const group = tests.filter((t) => t.hidden === hidden);
        return [group.filter((t) => passedIds.has(t.id)).length, group.length];
    };
    const [publicPassed, publicTotal] = count(false);
    const [hiddenPassed, hiddenTotal] = count(true);
    return {
        publicPassed,
        publicTotal,
        hiddenPassed,
        hiddenTotal,
        allPassed: publicPassed === publicTotal && hiddenPassed === hiddenTotal,
    };
}

// Time ran out: grade what is in the editor like a submit, so correct code that was never submitted still counts.
// Returns undefined when grading fails; the problem then ends as a plain timeout, without results.
export async function gradeOnTimeout(state) {
    const { sessionId, currentCode: code } = state;
    if (code.trim() === (state.initialCode ?? '').trim()) return; // untouched starter code: nothing to grade
    busy.add(sessionId); // Run and Submit are refused while this grades: the time is over
    try {
        const { tests, result } = await grade(state, code, { includeHidden: true });
        await recordRun(state, { code, result, isSubmission: true });
        return summarize(tests, result);
    } catch (err) {
        console.error(`could not grade session ${sessionId} at timeout:`, err.message);
    } finally {
        busy.delete(sessionId);
    }
}

export function registerExecutionSocketHandlers(socket, io) {
    const userId = socket.data.user.id;

    // Run: public tests only, as many times as they like
    safe(socket, 'run-code', async (payload) => {
        const { sessionId, code } = parseOrThrow(runCodeSchema, payload);
        const state = getOwnedSession(sessionId, userId);

        await exclusive(sessionId, async () => {
            const { result } = await grade(state, code, { includeHidden: false });
            // read before recordRun overwrites them: the interviewer compares this run with the previous one
            const prevRun = state.submissions.at(-1);
            const prevFailureStreak = state.failureStreak;
            await recordRun(state, { code, result, isSubmission: false });
            socket.emit('run-result', { sessionId, ...result });
            bus.emit(EVENTS.CODE_RAN, { sessionId, run: state.submissions.at(-1), prevRun, prevFailureStreak });
        });
    });

    // Submit: public + hidden, then the session ends
    safe(socket, 'submit-code', async (payload) => {
        const { sessionId, code } = parseOrThrow(runCodeSchema, payload);
        const state = getOwnedSession(sessionId, userId);

        await exclusive(sessionId, async () => {
            stopClock(sessionId);
            let finalResults;
            try {
                const { tests, result } = await grade(state, code, { includeHidden: true });
                await recordRun(state, { code, result, isSubmission: true });
                finalResults = summarize(tests, result);
                socket.emit('submit-result', { sessionId, ...result, finalResults });
            } finally {
                // even if grading crashed: the clock is already stopped, so leaving it active would leak it
                if (await endSession(sessionId, 'submitted', { finalResults })) {
                    io.to(sessionId).emit('session-ended', { sessionId, status: 'submitted' });
                }
            }
        });
    });
}
