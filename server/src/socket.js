import { Server } from 'socket.io';
import { parseCookie } from 'cookie';
import config from './config/index.js';
import { verifyAccessToken, ACCESS_COOKIE } from './modules/auth/index.js';
import { registerSessionSocketHandlers } from './modules/sessions/index.js';
import { registerExecutionSocketHandlers } from './modules/execution/index.js';
import { registerInterviewerSocketHandlers, startInterviewer } from './modules/interviewer/index.js';
import { registerInterviewSocketHandlers, startInterviews } from './modules/interviews/index.js';

// runs once per connection on the handshake, so events don't need to re-check the token
function authenticateSocket(socket, next) {
    const token = parseCookie(socket.handshake.headers.cookie ?? '')[ACCESS_COOKIE];
    if (!token) return next(new Error('NO_TOKEN'));
    try {
        const payload = verifyAccessToken(token);
        socket.data.user = { id: payload.sub, role: payload.role };
        next();
    } catch (err) {
        // client refreshes and reconnects on TOKEN_EXPIRED
        next(new Error(err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID'));
    }
}

export function initSocket(httpServer) {
    const io = new Server(httpServer, { cors: { origin: config.corsOrigin, credentials: true } });

    io.use(authenticateSocket);
    startInterviewer(io);
    startInterviews(io);

    io.on('connection', (socket) => {
        console.log('client connected:', socket.id, 'user:', socket.data.user.id);
        socket.on('disconnect', () => console.log('client disconnected:', socket.id));
        registerInterviewSocketHandlers(socket, io);
        registerSessionSocketHandlers(socket, io);
        registerExecutionSocketHandlers(socket, io);
        registerInterviewerSocketHandlers(socket, io);
    });

    return io;
}
