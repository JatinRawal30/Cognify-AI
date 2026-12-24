import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { signAccessToken, verifyAccessToken } from '../src/modules/auth/auth.tokens.js';
import { requireAuth, requireRole } from '../src/modules/auth/auth.middleware.js';
import { ACCESS_COOKIE } from '../src/modules/auth/auth.cookies.js';
import { hashPassword, verifyPassword } from '../src/modules/auth/auth.password.js';

// runs the middleware and returns the error it threw, or null when it called next()
function runAuth(cookies) {
    const req = { cookies };
    try {
        let called = false;
        requireAuth(req, {}, () => { called = true; });
        assert.ok(called, 'next() was not called');
        return { req, error: null };
    } catch (error) {
        return { req, error };
    }
}

test('access token round-trips the user id and role', () => {
    const token = signAccessToken({ id: 42, role: 'candidate' });
    const payload = verifyAccessToken(token);
    assert.equal(payload.sub, '42');
    assert.equal(payload.role, 'candidate');
});

test('requireAuth sets req.user from a valid cookie', () => {
    const { req, error } = runAuth({ [ACCESS_COOKIE]: signAccessToken({ id: 'u1', role: 'candidate' }) });
    assert.equal(error, null);
    assert.deepEqual(req.user, { id: 'u1', role: 'candidate' });
});

test('requireAuth: missing, expired and forged tokens get distinct codes', () => {
    assert.equal(runAuth({}).error.code, 'NO_TOKEN');

    const expired = jwt.sign({ sub: 'u1', role: 'candidate', exp: Math.floor(Date.now() / 1000) - 10 }, process.env.JWT_ACCESS_SECRET);
    assert.equal(runAuth({ [ACCESS_COOKIE]: expired }).error.code, 'TOKEN_EXPIRED');

    const forged = jwt.sign({ sub: 'u1', role: 'admin' }, 'someone-elses-secret');
    const { error } = runAuth({ [ACCESS_COOKIE]: forged });
    assert.equal(error.code, 'TOKEN_INVALID');
    assert.equal(error.status, 401);
});

test('requireRole only lets the listed roles through', () => {
    const adminOnly = requireRole('admin');
    let passed = false;
    adminOnly({ user: { role: 'admin' } }, {}, () => { passed = true; });
    assert.ok(passed);
    assert.throws(() => adminOnly({ user: { role: 'candidate' } }, {}, () => {}), { status: 403 });
});

test('passwords are hashed with bcrypt and verified', async () => {
    const hash = await hashPassword('engine1843');
    assert.notEqual(hash, 'engine1843');
    assert.equal(await verifyPassword('engine1843', hash), true);
    assert.equal(await verifyPassword('engine1844', hash), false);
});
