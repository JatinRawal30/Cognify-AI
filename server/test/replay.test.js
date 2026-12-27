// GET /api/replay/:sessionId without MongoDB: the two models' reads are fakes.
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import { signAccessToken } from '../src/modules/auth/auth.tokens.js';
import { Session } from '../src/modules/sessions/index.js';
import { Snapshot } from '../src/modules/detection/detection.model.js';

const SESSION_ID = '3f2b8c1e-9a4d-4e57-b0c1-2d6f8e9a7b10';
const query = (result) => ({ select() { return this; }, sort() { return this; }, lean: async () => result });

let server;
let base;
before(async () => {
    mock.method(Session, 'findOne', ({ sessionId }) => query(sessionId === SESSION_ID ? { userId: 'owner' } : null));
    mock.method(Snapshot, 'find', () => query([
        { code: 'a = 1', metrics: { stuckIndex: 41.5, threshold: 55 }, createdAt: new Date(1000), prompt: 'SECRET', systemPrompt: 'SECRET', reasoning: 'SECRET' },
        { createdAt: new Date(2000) }, // an empty editor
    ]));
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/replay`;
});
after(() => new Promise((resolve) => server.close(resolve)));

const get = (id, user) => fetch(`${base}/${id}`, { headers: user ? { Cookie: `accessToken=${signAccessToken(user)}` } : {} });

test('the owner gets the code and stuck index, never the prompts', async () => {
    const res = await get(SESSION_ID, { id: 'owner', role: 'candidate' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), [
        { at: 1000, code: 'a = 1', stuckIndex: 41.5, threshold: 55 },
        { at: 2000, code: '', stuckIndex: 0, threshold: null },
    ]);
});

test('nobody else does', async () => {
    assert.equal((await get(SESSION_ID)).status, 401);
    assert.equal((await get(SESSION_ID, { id: 'stranger', role: 'candidate' })).status, 404);
    assert.equal((await get(SESSION_ID, { id: 'boss', role: 'admin' })).status, 200);
    assert.equal((await get('not-a-uuid', { id: 'owner', role: 'candidate' })).status, 400);
});
