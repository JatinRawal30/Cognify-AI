import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerSchema, loginSchema } from '../src/modules/auth/auth.validation.js';

const valid = { name: '  Ada Lovelace ', email: '  Ada@Example.COM ', password: 'engine1843' };

test('register: trims the name, lowercases the email and strips unknown keys', () => {
    const parsed = registerSchema.parse({ ...valid, role: 'admin' });
    assert.deepEqual(parsed, { name: 'Ada Lovelace', email: 'ada@example.com', password: 'engine1843' });
});

test('register: rejects weak or invalid input', () => {
    const cases = {
        'short password': { password: 'a1b2' },
        'password without a number': { password: 'onlyletters' },
        'password without a letter': { password: '1234567890' },
        'password over 72 bytes': { password: `a1${'é'.repeat(36)}` }, // 74 bytes in UTF-8
        'invalid email': { email: 'not-an-email' },
        'empty name': { name: '   ' },
    };
    for (const [label, patch] of Object.entries(cases)) {
        assert.equal(registerSchema.safeParse({ ...valid, ...patch }).success, false, label);
    }
});

test('login: needs an email and a non-empty password', () => {
    assert.equal(loginSchema.safeParse({ email: 'ada@example.com', password: 'x' }).success, true);
    assert.equal(loginSchema.safeParse({ email: 'ada@example.com', password: '' }).success, false);
    assert.equal(loginSchema.safeParse({ password: 'x' }).success, false);
});
