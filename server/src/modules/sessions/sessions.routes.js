import { Router } from 'express';
import { requireAuth } from '../auth/index.js';
import * as controller from './sessions.controller.js';

const router = Router();

router.use(requireAuth);
router.get('/', controller.list);
router.get('/:sessionId', controller.getById);

export default router;
