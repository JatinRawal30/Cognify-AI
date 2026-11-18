import { Router } from 'express';
import * as controller from './questions.controller.js';

// TODO: admin-only create/update/delete
const router = Router();

router.get('/', controller.list);
router.get('/:id', controller.getById);

export default router;
