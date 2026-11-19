import { AppError } from '../errors/AppError.js';

// socket.io has no errorHandler: an uncaught rejection in a handler would crash the process.
// every module's socket handlers go through this, so the client listens on one 'event-error' channel.
export function safe(socket, event, handler) {
    socket.on(event, async (payload) => {
        try {
            await handler(payload);
        } catch (err) {
            if (err instanceof AppError) {
                socket.emit('event-error', {
                    event,
                    error: err.message,
                    code: err.code,
                    ...(err.details && { details: err.details }),
                });
            } else {
                console.error(`socket ${event} failed:`, err);
                socket.emit('event-error', { event, error: 'Something went wrong' });
            }
        }
    });
}
