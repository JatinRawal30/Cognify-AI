import { verifyAccessToken } from './auth.tokens.js';
import { ACCESS_COOKIE } from './auth.cookies.js';

export function requireAuth(req, res, next) {
    const token = req.cookies?.[ACCESS_COOKIE];
    if (!token) return res.status(401).json({ error: 'Not logged in', code: 'NO_TOKEN' });
    try {
        const payload = verifyAccessToken(token);
        req.user = { id: payload.sub, role: payload.role };
        next();
    } catch (err) {
        // client should call /refresh on TOKEN_EXPIRED
        const code = err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID';
        res.status(401).json({ error: 'Not logged in', code });
    }
}

export function requireRole(...roles) {
    return (req, res, next) => {
        if (!roles.includes(req.user?.role)) return res.status(403).json({ error: 'Forbidden', code: 'FORBIDDEN' });
        next();
    };
}
