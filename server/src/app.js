import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import config from './config/index.js';
import { errorHandler } from './shared/middleware/errorHandler.js';
import { authRoutes } from './modules/auth/index.js';
import { questionsRoutes } from './modules/questions/index.js';
import { sessionsRoutes } from './modules/sessions/index.js';
import { chatRoutes } from './modules/interviewer/index.js';
import { replayRoutes } from './modules/detection/index.js';
import { interviewsRoutes } from './modules/interviews/index.js';

const app = express();

// behind Caddy: req.ip is the real visitor from X-Forwarded-For, so the login rate limit is per user, not shared by everyone.
// 1 = trust only the hop right in front of us (an extra proxy like Cloudflare in front of Caddy would need 2).
app.set('trust proxy', 1);

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(cors({ origin: config.corsOrigin, credentials: true }));

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api/auth', authRoutes);
app.use('/api/questions', questionsRoutes);
app.use('/api/interviews', interviewsRoutes);
app.use('/api/sessions', sessionsRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/replay', replayRoutes);

app.use(errorHandler);

export default app;
