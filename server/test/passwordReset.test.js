import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// a Map instead of Redis: only the two commands the reset token uses
const store = new Map();
mock.module('../src/shared/redis/client.js', {
    namedExports: {
        redis: {
            set: async (key, value) => void store.set(key, value),
            getDel: async (key) => {
                const value = store.get(key) ?? null;
                store.delete(key);
                return value;
            },
        },
    },
});
const { issueResetToken, consumeResetToken } = await import('../src/modules/auth/auth.tokens.js');
const { forgotPasswordSchema, resetPasswordSchema } = await import('../src/modules/auth/auth.validation.js');

test('a reset token gives back its user once, and is not stored in the clear', async () => {
    const token = await issueResetToken('user-1');
    assert.equal([...store.keys()].some((key) => key.includes(token)), false);
    assert.equal(await consumeResetToken(token), 'user-1');
    await assert.rejects(consumeResetToken(token), { code: 'RESET_INVALID' });
    await assert.rejects(consumeResetToken('made-up'), { code: 'RESET_INVALID' });
});

test('reset: the new password follows the register rules', () => {
    assert.equal(forgotPasswordSchema.parse({ email: ' Ada@Example.COM ' }).email, 'ada@example.com');
    assert.equal(resetPasswordSchema.safeParse({ token: 'abc', password: 'engine1843' }).success, true);
    assert.equal(resetPasswordSchema.safeParse({ token: 'abc', password: 'short1' }).success, false);
    assert.equal(resetPasswordSchema.safeParse({ token: '', password: 'engine1843' }).success, false);
});
