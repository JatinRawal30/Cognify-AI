import { AppError } from '../../shared/errors/AppError.js';
import { parseOrThrow } from '../../shared/middleware/validate.js';
import { startSession, getOwnedSession, applyTelemetry, endSession } from './sessions.service.js';
import { remainingMs } from './sessions.timer.js';
import { startSessionSchema, sessionIdSchema, telemetrySchema } from './sessions.validation.js';

// socket.io has no errorHandler: an uncaught rejection here would crash the process
function safe(socket, event, handler) {
    socket.on(event, async (payload) => {
        try {
            await handler(payload);
        } catch (err) {
            if (err instanceof AppError) {
                socket.emit('session-error', {
                    event,
                    error: err.message,
                    code: err.code,
                    ...(err.details && { details: err.details }),
                });
            } else {
                console.error(`socket ${event} failed:`, err);
                socket.emit('session-error', { event, error: 'Something went wrong' });
            }
        }
    });
}

export function registerSessionSocketHandlers(socket, io) {
    const userId = socket.data.user.id;

    // LLD 6.1
    safe(socket, 'start-session', async (payload) => {
        const { questionId, language } = parseOrThrow(startSessionSchema, payload);

        // assigned below. The timer callbacks fire on a later tick, after startSession has returned.
        let sessionId;
        const { state, question } = await startSession({
            userId,
            questionId,
            language,
            onTick: (ms) => io.to(sessionId).emit('timer-sync', { remainingMs: ms }),
            onTimeout: async () => {
                try {
                    if (await endSession(sessionId, 'timeout')) io.to(sessionId).emit('session-ended', { sessionId, status: 'timeout' });
                } catch (err) {
                    console.error(`timeout for session ${sessionId} failed:`, err);
                }
            },
        });
        sessionId = state.sessionId;

        socket.join(sessionId);
        socket.emit('session-created', {
            sessionId,
            question,
            initialCode: state.initialCode,
            timeLimit: state.timeLimit,
            startTime: state.startTime,
        });
    });

    // after a refresh or dropped connection the new socket isn't in the room yet (LLD 10)
    safe(socket, 'rejoin-session', async (payload) => {
        const { sessionId } = parseOrThrow(sessionIdSchema, payload);
        const state = getOwnedSession(sessionId, userId);

        socket.join(sessionId);
        socket.emit('session-resumed', {
            sessionId,
            questionId: state.questionId,
            language: state.language,
            currentCode: state.currentCode,
            timeLimit: state.timeLimit,
            startTime: state.startTime,
            remainingMs: remainingMs(state.startTime, state.timeLimit),
        });
    });

    // LLD 6.2. Fires every few seconds, so there is no reply on success.
    safe(socket, 'telemetry', async (payload) => {
        const { sessionId, ...telemetry } = parseOrThrow(telemetrySchema, payload);
        applyTelemetry(getOwnedSession(sessionId, userId), telemetry);
    });

    // candidate quits. Submitting with tests comes with the execution module.
    safe(socket, 'end-session', async (payload) => {
        const { sessionId } = parseOrThrow(sessionIdSchema, payload);
        getOwnedSession(sessionId, userId);

        if (await endSession(sessionId, 'abandoned')) io.to(sessionId).emit('session-ended', { sessionId, status: 'abandoned' });
    });
}
