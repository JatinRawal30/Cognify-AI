import { Router } from 'express';
import { requireAuth } from '../auth/index.js';
import * as controller from './interviewer.controller.js';

const router = Router();

router.get('/:sessionId', requireAuth, controller.getTranscript);

export default router;
