import { createServer } from 'http';
import app from './src/app.js';
import { initSocket } from './src/socket.js';
import config from './src/config/index.js';
import { connectDB } from './src/shared/db/connection.js';
import { connectRedis } from './src/shared/redis/client.js';
import { startWriteBufferFlusher } from './src/modules/sessions/index.js';
import { startSnapshotLoop } from './src/modules/detection/index.js';
import { startFeedback } from './src/modules/feedback/index.js';
import { startEvaluation } from './src/modules/evaluation/index.js';

// socket.io needs the raw http server, not the express app
const httpServer = createServer(app);
initSocket(httpServer);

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
    startSnapshotLoop();
    startFeedback();
    startEvaluation();
    httpServer.listen(config.port, () => console.log(`Server running on http://localhost:${config.port}`));
}

startServer();
