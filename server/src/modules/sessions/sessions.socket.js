import { parseOrThrow } from '../../shared/middleware/validate.js';
import { safe } from '../../shared/socket/safe.js';
import { getOwnedSession, applyTelemetry, endSession } from './sessions.service.js';
import { sessionIdSchema, telemetrySchema } from './sessions.validation.js';

export function registerSessionSocketHandlers(socket, io) {
    const userId = socket.data.user.id;
    // starting and resuming go through the interviews module: each problem of an interview is a session

    // Fires every few seconds, so there is no reply on success.
    safe(socket, 'telemetry', async (payload) => {
        const { sessionId, ...telemetry } = parseOrThrow(telemetrySchema, payload);
        applyTelemetry(getOwnedSession(sessionId, userId), telemetry);
    });

    // candidate quits: ends this problem as abandoned, which ends the whole interview
    safe(socket, 'end-session', async (payload) => {
        const { sessionId } = parseOrThrow(sessionIdSchema, payload);
        getOwnedSession(sessionId, userId);

        if (await endSession(sessionId, 'abandoned')) io.to(sessionId).emit('session-ended', { sessionId, status: 'abandoned' });
    });
}
