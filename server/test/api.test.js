// HTTP-level checks of the express app. Only paths that answer before touching MongoDB or Redis.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';

let server;
let base;
before(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));

const post = (path, body) => fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('GET /health', async () => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok' });
});

test('POST /api/auth/register validates the body before anything else', async () => {
    const res = await post('/api/auth/register', { name: 'Ada', email: 'nope', password: 'short' });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.code, 'VALIDATION_FAILED');
    assert.deepEqual([...new Set(body.details.map((d) => d.field))].sort(), ['email', 'password']);
});

test('GET /api/auth/me without a cookie is 401 NO_TOKEN', async () => {
    const res = await fetch(`${base}/api/auth/me`);
    assert.equal(res.status, 401);
    assert.equal((await res.json()).code, 'NO_TOKEN');
});

test('CORS allows only the configured origin, with credentials', async () => {
    const res = await fetch(`${base}/health`, { headers: { Origin: 'http://localhost:5173' } });
    assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    assert.equal(res.headers.get('access-control-allow-credentials'), 'true');
});
