import * as authService from './auth.service.js';
import { setAuthCookies, clearAuthCookies, REFRESH_COOKIE } from './auth.cookies.js';

export async function register(req, res) {
    const { user, ...tokens } = await authService.register(req.body);
    setAuthCookies(res, tokens);
    res.status(201).json({ user });
}

export async function login(req, res) {
    const { user, ...tokens } = await authService.login(req.body);
    setAuthCookies(res, tokens);
    res.json({ user });
}

export async function refresh(req, res) {
    try {
        const { user, ...tokens } = await authService.refresh(req.cookies?.[REFRESH_COOKIE]);
        setAuthCookies(res, tokens);
        res.json({ user });
    } catch (err) {
        clearAuthCookies(res);
        throw err;
    }
}

export async function logout(req, res) {
    await authService.logout(req.cookies?.[REFRESH_COOKIE]);
    clearAuthCookies(res);
    res.status(204).end();
}

export async function logoutAll(req, res) {
    await authService.logoutAll(req.user.id);
    clearAuthCookies(res);
    res.status(204).end();
}

export async function forgotPassword(req, res) {
    await authService.forgotPassword(req.body);
    res.status(204).end();
}

export async function resetPassword(req, res) {
    await authService.resetPassword(req.body);
    res.status(204).end();
}

export async function me(req, res) {
    res.json({ user: await authService.getMe(req.user.id) });
}
