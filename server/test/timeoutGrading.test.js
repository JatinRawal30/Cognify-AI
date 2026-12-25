// A timeout, without MongoDB or Docker: the Session model and the test runner are fakes.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

mock.module('../src/modules/sessions/sessions.model.js', {
    namedExports: {
        Session: {
            updateOne: async () => {},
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

const { createSessionState } = await import('../src/modules/sessions/sessions.store.js');
const { gradeOnTimeout } = await import('../src/modules/execution/execution.socket.js');

const newState = (sessionId, extra = {}) => Object.assign(createSessionState({
    sessionId, interviewId: 'i1', problemIndex: 0, userId: 'u1', questionId: 'q1',
    language: 'python', difficulty: 'easy', initialCode: 'def solve():\n    pass', timeLimit: 60_000,
}), extra);

test('a timeout grades the code in the editor with the hidden tests', async () => {
    const state = newState('s-timeout', { currentCode: 'def solve():\n    return 42' });
    assert.deepEqual(await gradeOnTimeout(state), { publicPassed: 1, publicTotal: 1, hiddenPassed: 1, hiddenTotal: 2, allPassed: false });
    assert.equal(state.submissions.at(-1).isSubmission, true);

    const untouched = newState('s-untouched');
    assert.equal(await gradeOnTimeout(untouched), undefined); // starter code: no run, so it still counts as no attempt
    assert.equal(runCount, 1);
});
