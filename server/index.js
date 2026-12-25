import { createServer } from 'http';
import mongoose from 'mongoose';
import app from './src/app.js';
import { initSocket } from './src/socket.js';
import config from './src/config/index.js';
import { connectDB } from './src/shared/db/connection.js';
import { connectRedis, redis } from './src/shared/redis/client.js';
import { startWriteBufferFlusher, startCheckpoints, saveActiveSessions } from './src/modules/sessions/index.js';
import { startSnapshotLoop } from './src/modules/detection/index.js';
import { startFeedback } from './src/modules/feedback/index.js';
import { startEvaluation } from './src/modules/evaluation/index.js';
import { resumeInterviews } from './src/modules/interviews/index.js';

// socket.io needs the raw http server, not the express app
const httpServer = createServer(app);
const io = initSocket(httpServer);

async function startServer() {
    try {
        await connectDB(config.mongoUri);
    } catch (err) {
        console.error('MongoDB connection failed:', err.message);
        process.exit(1);
    }
    try {
        await connectRedis();
    } catch (err) {
        console.error('Redis connection failed:', err.message);
        process.exit(1);
    }
    startWriteBufferFlusher();
    startCheckpoints();
    startSnapshotLoop();
    startFeedback();
    startEvaluation();
    // after the listeners above: a clock that ran out during the downtime ends its problem right here
    await resumeInterviews(io).catch((err) => console.error('could not resume the running interviews:', err));
    httpServer.listen(config.port, () => console.log(`Server running on http://localhost:${config.port}`));
}

startServer();

// a deploy or restart sends SIGTERM (Ctrl+C sends SIGINT). Interview state lives in memory, so before exiting it is
// written to MongoDB; the next start loads it back (resumeInterviews) and the candidates carry on where they were.
const SHUTDOWN_GRACE_MS = 15_000;
let shuttingDown = false;

async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down`);
    setTimeout(() => {
        console.error('shutdown took too long, forcing exit');
        process.exit(1);
    }, SHUTDOWN_GRACE_MS).unref();

    await saveActiveSessions().catch((err) => console.error('could not save the running interviews:', err.message));

    // io.close also closes the http server; a run still in its container finishes on its own (it has a kill timeout)
    await new Promise((resolve) => io.close(resolve));
    await Promise.allSettled([mongoose.disconnect(), redis.quit()]);
    process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
