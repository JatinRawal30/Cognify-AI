import { UnauthorizedError, ConflictError } from '../../shared/errors/AppError.js';
import { createUser, getUserById, getUserWithPasswordByEmail, toPublicUser } from '../users/index.js';
import { hashPassword, verifyPassword, burnPasswordCheck } from './auth.password.js';
import {
    signAccessToken,
    issueRefreshToken,
    consumeRefreshToken,
    revokeRefreshToken,
    revokeAllRefreshTokens,
} from './auth.tokens.js';

async function issueTokens(user) {
    const publicUser = toPublicUser(user);
    return {
        user: publicUser,
        accessToken: signAccessToken(publicUser),
        refreshToken: await issueRefreshToken(publicUser.id),
    };
}

export async function register({ name, email, password }) {
    let user;
    try {
        user = await createUser({ name, email, passwordHash: await hashPassword(password) });
    } catch (err) {
        if (err.code === 11000) throw new ConflictError('An account with this email already exists', 'EMAIL_TAKEN');
        throw err;
    }
    return issueTokens(user);
}

export async function login({ email, password }) {
    const user = await getUserWithPasswordByEmail(email);
    if (!user) {
        await burnPasswordCheck(password);
        throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }
    if (!(await verifyPassword(password, user.passwordHash))) {
        throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }
    return issueTokens(user);
}

export async function refresh(refreshToken) {
    if (!refreshToken) throw new UnauthorizedError('Not logged in', 'REFRESH_MISSING');
    const userId = await consumeRefreshToken(refreshToken);
    const user = await getUserById(userId);
    if (!user) throw new UnauthorizedError('Account no longer exists', 'USER_GONE');
    return issueTokens(user);
}

export async function logout(refreshToken) {
    if (refreshToken) await revokeRefreshToken(refreshToken);
}

export function logoutAll(userId) {
    return revokeAllRefreshTokens(userId);
}

export async function getMe(userId) {
    const user = await getUserById(userId);
    if (!user) throw new UnauthorizedError('Account no longer exists', 'USER_GONE');
    return toPublicUser(user);
}
