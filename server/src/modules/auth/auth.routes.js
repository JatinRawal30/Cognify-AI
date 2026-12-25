import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { validate } from '../../shared/middleware/validate.js';
import * as controller from './auth.controller.js';
import { requireAuth } from './auth.middleware.js';
import { registerSchema, loginSchema, forgotPasswordSchema, resetPasswordSchema } from './auth.validation.js';

// shortcut: in-memory store, resets on restart and isn't shared between instances; move to rate-limit-redis when scaling out
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many attempts, please try again in 15 minutes', code: 'RATE_LIMITED' },
});

const router = Router();

router.post('/register', authLimiter, validate(registerSchema), controller.register);
router.post('/login', authLimiter, validate(loginSchema), controller.login);
router.post('/forgot-password', authLimiter, validate(forgotPasswordSchema), controller.forgotPassword);
router.post('/reset-password', authLimiter, validate(resetPasswordSchema), controller.resetPassword);
router.post('/refresh', controller.refresh);
router.post('/logout', controller.logout);
router.post('/logout-all', requireAuth, controller.logoutAll);
router.get('/me', requireAuth, controller.me);

export default router;
