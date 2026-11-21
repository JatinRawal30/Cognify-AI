import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import config from './config/index.js';
import { errorHandler } from './shared/middleware/errorHandler.js';
import { authRoutes } from './modules/auth/index.js';
import { questionsRoutes } from './modules/questions/index.js';
import { sessionsRoutes } from './modules/sessions/index.js';
import { chatRoutes } from './modules/interviewer/index.js';

const app = express();

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(cors({ origin: config.corsOrigin, credentials: true }));

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api/auth', authRoutes);
app.use('/api/questions', questionsRoutes);
app.use('/api/sessions', sessionsRoutes);
app.use('/api/chat', chatRoutes);

app.use(errorHandler);

export default app;
