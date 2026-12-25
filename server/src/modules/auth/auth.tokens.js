import jwt from 'jsonwebtoken';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import config from '../../config/index.js';
import { redis } from '../../shared/redis/client.js';
import { BadRequestError, UnauthorizedError } from '../../shared/errors/AppError.js';

const { accessSecret, refreshSecret, accessTtlSec, refreshTtlSec } = config.jwt;

// key exists only while the refresh token is valid
const refreshKey = (userId, jti) => `refresh:${userId}:${jti}`;

export function signAccessToken(user) {
    return jwt.sign({ sub: String(user.id), role: user.role }, accessSecret, { expiresIn: accessTtlSec });
}

export function verifyAccessToken(token) {
    return jwt.verify(token, accessSecret);
}

export async function issueRefreshToken(userId) {
    const jti = randomUUID();
    const token = jwt.sign({ sub: String(userId) }, refreshSecret, { expiresIn: refreshTtlSec, jwtid: jti });
    await redis.set(refreshKey(userId, jti), '1', { EX: refreshTtlSec });
    return token;
}

function verifyRefreshJwt(token, options) {
    try {
        return jwt.verify(token, refreshSecret, options);
    } catch {
        throw new UnauthorizedError('Session expired, please log in again', 'REFRESH_INVALID');
    }
}

export async function consumeRefreshToken(token) {
    const { sub: userId, jti } = verifyRefreshJwt(token);
    // DEL is atomic, so two requests racing with the same token can't both win
    const deleted = await redis.del(refreshKey(userId, jti));
    if (deleted === 0) {
        // valid token that was already used -> probably stolen, kill every session
        await revokeAllRefreshTokens(userId);
        throw new UnauthorizedError('Session expired, please log in again', 'REFRESH_REUSED');
    }
    return userId;
}

export async function revokeRefreshToken(token) {
    let payload;
    try {
        payload = jwt.verify(token, refreshSecret, { ignoreExpiration: true });
    } catch {
        return;
    }
    await redis.del(refreshKey(payload.sub, payload.jti));
}

export async function revokeAllRefreshTokens(userId) {
    // SCAN rather than KEYS so we don't block redis
    for await (const batch of redis.scanIterator({ MATCH: refreshKey(userId, '*'), COUNT: 100 })) {
        const keys = Array.isArray(batch) ? batch : [batch];
        if (keys.length) await redis.del(keys);
    }
}

// --- password reset: a random token mailed to the user, valid once and for 30 minutes ---
const RESET_TTL_SEC = 30 * 60;
// only a hash is stored, so reading Redis doesn't give anyone a working link
const resetKey = (token) => `pwreset:${createHash('sha256').update(token).digest('hex')}`;

export async function issueResetToken(userId) {
    const token = randomBytes(32).toString('hex');
    await redis.set(resetKey(token), String(userId), { EX: RESET_TTL_SEC });
    return token;
}

export async function consumeResetToken(token) {
    // GETDEL is atomic, so a link can't be used twice
    const userId = await redis.getDel(resetKey(token));
    if (!userId) throw new BadRequestError('This reset link is invalid or has expired. Ask for a new one.', 'RESET_INVALID');
    return userId;
}
