import config from '../../config/index.js';

export const ACCESS_COOKIE = 'accessToken';
export const REFRESH_COOKIE = 'refreshToken';

const base = {
    httpOnly: true,
    secure: config.isProduction,
    // fine while client and API share a domain; cross-domain needs 'none' + CSRF protection
    sameSite: 'lax',
};

const accessOptions = { ...base, path: '/' };
// only sent to the auth endpoints
const refreshOptions = { ...base, path: '/api/auth' };

export function setAuthCookies(res, { accessToken, refreshToken }) {
    res.cookie(ACCESS_COOKIE, accessToken, { ...accessOptions, maxAge: config.jwt.accessTtlSec * 1000 });
    res.cookie(REFRESH_COOKIE, refreshToken, { ...refreshOptions, maxAge: config.jwt.refreshTtlSec * 1000 });
}

export function clearAuthCookies(res) {
    res.clearCookie(ACCESS_COOKIE, accessOptions);
    res.clearCookie(REFRESH_COOKIE, refreshOptions);
}
