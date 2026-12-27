import { Router } from 'express';
import { requireAuth } from '../auth/index.js';
import * as controller from './detection.controller.js';

const router = Router();

router.get('/:sessionId', requireAuth, controller.replay);

export default router;
