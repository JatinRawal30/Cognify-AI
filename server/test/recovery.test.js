// A restart and a timeout, without MongoDB or Docker: the Session model and the test runner are fakes.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

const docs = new Map(); // sessionId -> what MongoDB would hold
const updates = [];
mock.module('../src/modules/sessions/sessions.model.js', {
    namedExports: {
        Session: {
            create: async (doc) => void docs.set(doc.sessionId, doc),
            findOne: ({ sessionId }) => ({ select: () => ({ lean: async () => docs.get(sessionId) ?? null }) }),
            updateOne: async (filter, update) => void updates.push({ filter, update }),
        },
    },
});
mock.module('../src/modules/questions/index.js', {
    namedExports: {
        getQuestionById: async () => null,
        getQuestionForGrading: async () => ({ testHarness: { python: 'harness' }, publicTests: [], hiddenTests: [] }),
    },
});
let runCount = 0;
mock.module('../src/modules/execution/execution.testRunner.js', {
    namedExports: {
        buildTestCases: () => [{ id: 'public-0', hidden: false }, { id: 'hidden-0', hidden: true }, { id: 'hidden-1', hidden: true }],
        runTests: async () => {
            runCount++;
            return { status: 'ok', passed: 2, total: 3, testResults: [{ testId: 'public-0', passed: true }, { testId: 'hidden-0', passed: true }, { testId: 'hidden-1', passed: false }] };
        },
    },
});

const { createSessionState, deleteSessionState, getSessionState } = await import('../src/modules/sessions/sessions.store.js');
const { restoreSession, endSession } = await import('../src/modules/sessions/sessions.service.js');
const { gradeOnTimeout } = await import('../src/modules/execution/execution.socket.js');

const newState = (sessionId, extra = {}) => Object.assign(createSessionState({
    sessionId, interviewId: 'i1', problemIndex: 0, userId: 'u1', questionId: 'q1',
    language: 'python', difficulty: 'easy', initialCode: 'def solve():\n    pass', timeLimit: 60_000,
}), extra);

// what the checkpoint and the write buffer leave in MongoDB for a running problem
function savedDoc(state) {
    const { lineHistory, tabEvents, submissions, ...live } = state;
    return { sessionId: state.sessionId, status: 'active', live, lineHistory: { 3: [{ content: 'x = 1', receivedAt: 5 }] }, tabEvents: [], allSubmissions: [{ status: 'ok' }] };
}

test('a restart puts a running problem back in memory, with its clock', async () => {
    const before = newState('s-restart', { currentCode: 'def solve():\n    return 42', pasteCount: 2, helpLevel: 1 });
    docs.set('s-restart', savedDoc(before));
    deleteSessionState('s-restart'); // the restart

    const state = await restoreSession('s-restart', { onTimeout: () => {} });
    assert.equal(getSessionState('s-restart'), state);
    assert.equal(state.currentCode, 'def solve():\n    return 42');
    assert.equal(state.pasteCount, 2);
    assert.deepEqual(state.lineHistory.get(3), [{ content: 'x = 1', receivedAt: 5 }]); // number keys again, like live telemetry
    assert.equal(state.submissions.length, 1);
    await endSession('s-restart', 'abandoned'); // also clears the timer, so the test can exit

    assert.equal(await restoreSession('never-saved', { onTimeout: () => {} }), null);
});

test('a clock that ran out during the downtime fires as soon as the problem is restored', async () => {
    const before = newState('s-late', { startTime: Date.now() - 120_000 });
    docs.set('s-late', savedDoc(before));
    deleteSessionState('s-late');

    await new Promise((resolve) => restoreSession('s-late', { onTimeout: resolve }));
    await endSession('s-late', 'timeout');
});

test('a timeout grades the code in the editor with the hidden tests', async () => {
    const state = newState('s-timeout', { currentCode: 'def solve():\n    return 42' });
    assert.deepEqual(await gradeOnTimeout(state), { publicPassed: 1, publicTotal: 1, hiddenPassed: 1, hiddenTotal: 2, allPassed: false });
    assert.equal(state.submissions.at(-1).isSubmission, true);

    const untouched = newState('s-untouched');
    assert.equal(await gradeOnTimeout(untouched), undefined); // starter code: no run, so it still counts as no attempt
    assert.equal(runCount, 1);
});
