import { UnauthorizedError, ForbiddenError } from '../../shared/errors/AppError.js';
import { verifyAccessToken } from './auth.tokens.js';
import { ACCESS_COOKIE } from './auth.cookies.js';

export function requireAuth(req, res, next) {
    const token = req.cookies?.[ACCESS_COOKIE];
    if (!token) throw new UnauthorizedError('Not logged in', 'NO_TOKEN');

    let payload;
    try {
        payload = verifyAccessToken(token);
    } catch (err) {
        // client should call /refresh on TOKEN_EXPIRED
        throw new UnauthorizedError('Not logged in', err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID');
    }
    req.user = { id: payload.sub, role: payload.role };
    next();
}

export function requireRole(...roles) {
    return (req, res, next) => {
        if (!roles.includes(req.user?.role)) throw new ForbiddenError();
        next();
    };
}
