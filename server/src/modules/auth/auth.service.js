import config from '../../config/index.js';
import { UnauthorizedError, ConflictError } from '../../shared/errors/AppError.js';
import { sendMail } from '../../shared/mail/client.js';
import { createUser, getUserById, getUserByEmail, getUserWithPasswordByEmail, setPasswordHash, toPublicUser } from '../users/index.js';
import { hashPassword, verifyPassword, burnPasswordCheck } from './auth.password.js';
import {
    signAccessToken,
    issueRefreshToken,
    consumeRefreshToken,
    revokeRefreshToken,
    revokeAllRefreshTokens,
    issueResetToken,
    consumeResetToken,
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

// Answers the same whether the account exists or not, so it can't be used to find out who has one.
export async function forgotPassword({ email }) {
    const user = await getUserByEmail(email);
    if (!user) return;
    const token = await issueResetToken(user._id);
    // corsOrigin is the client's URL. Not awaited: a slow mail server would give away that the account exists.
    sendMail({
        to: user.email,
        subject: 'Reset your Cognify password',
        text: `Hi ${user.name},\n\nOpen this link to choose a new password. It works once and expires in 30 minutes.\n\n${config.corsOrigin}/reset-password?token=${token}\n\nIf you didn't ask for this, you can ignore this email.`,
    }).catch((err) => console.error('could not send the password reset mail:', err.message));
}

export async function resetPassword({ token, password }) {
    const userId = await consumeResetToken(token);
    await setPasswordHash(userId, await hashPassword(password));
    await revokeAllRefreshTokens(userId); // logged out everywhere: whoever knew the old password is out too
}

export async function getMe(userId) {
    const user = await getUserById(userId);
    if (!user) throw new UnauthorizedError('Account no longer exists', 'USER_GONE');
    return toPublicUser(user);
}
