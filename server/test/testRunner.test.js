import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// replace the Docker sandbox with a fake, so these tests check the runner's own logic and need no Docker
let nextRun;
mock.module('../src/modules/execution/execution.sandbox.js', {
    namedExports: { runInSandbox: async (args) => ({ durationMs: 5, ...nextRun(args) }) },
});
const { runTests, compareOutput, buildTestCases } = await import('../src/modules/execution/execution.testRunner.js');

const ok = (stdout) => ({ stdout, stderr: '', exitCode: 0 });
const tests = [
    { id: 'public-0', input: { n: 1 }, expected: 2, hidden: false },
    { id: 'hidden-0', input: { n: 5 }, expected: 10, hidden: true },
];

test('compareOutput: float tolerance and order-insensitive arrays', () => {
    assert.equal(compareOutput(0.1 + 0.2, 0.3), true);
    assert.equal(compareOutput(1, 1.001), false);
    assert.equal(compareOutput([1, 0], [0, 1]), true);
    assert.equal(compareOutput([1, 0], [0, 1], { orderInsensitive: false }), false);
    assert.equal(compareOutput([[1, 2]], [[2, 1]]), false, 'only the top level is sorted');
    assert.equal(compareOutput({ a: [1] }, { a: [1] }), true);
    assert.equal(compareOutput('1', 1), false);
});

test('buildTestCases leaves hidden tests out unless asked', () => {
    const question = { publicTests: [{ input: 1, output: 2 }], hiddenTests: [{ input: 3, output: 4 }] };
    assert.deepEqual(buildTestCases(question).map((t) => t.id), ['public-0']);
    assert.deepEqual(buildTestCases(question, { includeHidden: true }).map((t) => t.id), ['public-0', 'hidden-0']);
});

test('runTests joins code and harness, and sends the inputs on stdin', async () => {
    let sent;
    nextRun = (args) => {
        sent = args;
        return ok('[{"output":2},{"output":10}]');
    };
    await runTests({ language: 'python', code: 'def f(): pass', harness: 'HARNESS', tests });
    assert.equal(sent.code, 'def f(): pass\nHARNESS');
    assert.deepEqual(JSON.parse(sent.stdin), [{ n: 1 }, { n: 5 }]);
});

test('runTests: passing run keeps candidate prints and hides hidden-test details', async () => {
    nextRun = () => ok('debug line\n[{"output":2,"time_ms":3},{"output":11}]');
    const res = await runTests({ language: 'python', code: '', harness: '', tests });

    assert.equal(res.status, 'ok');
    assert.equal(res.output, 'debug line');
    assert.equal(res.passed, 1);
    assert.equal(res.total, 2);
    assert.deepEqual(res.testResults[0], { testId: 'public-0', passed: true, input: { n: 1 }, expected: 2, actual: 2, error: null, executionTime: 3 });
    const hidden = res.testResults[1];
    assert.equal(hidden.passed, false);
    assert.equal(hidden.input, null);
    assert.equal(hidden.expected, null);
    assert.equal(hidden.actual, null, 'the wrong answer to a hidden test is not revealed either');
});

test('runTests maps sandbox failures to statuses', async () => {
    const cases = [
        [{ stdout: '', stderr: 'error: expected ;', exitCode: 213, compileError: true }, 'compile_error'],
        [{ stdout: '', stderr: '', exitCode: 137, timedOut: true }, 'timeout'],
        [{ stdout: '', stderr: '', exitCode: 137, memoryLimitExceeded: true }, 'memory_limit'],
        [{ stdout: '', stderr: '', exitCode: 137, outputLimitExceeded: true }, 'output_limit'],
        [{ stdout: '', stderr: 'SyntaxError: invalid syntax', exitCode: 1 }, 'compile_error'],
        [{ stdout: '', stderr: 'ZeroDivisionError', exitCode: 1 }, 'runtime_error'],
        [ok('[{"output":2}]'), 'runtime_error'], // stopped after 1 of 2 tests
    ];
    for (const [run, status] of cases) {
        nextRun = () => run;
        const res = await runTests({ language: 'python', code: '', harness: '', tests });
        assert.equal(res.status, status, JSON.stringify(run));
        assert.equal(res.passed, 0);
        assert.deepEqual(res.testResults, []);
    }
});

test('runTests clips very long error messages', async () => {
    nextRun = () => ({ stdout: '', stderr: 'x'.repeat(20_000), exitCode: 213, compileError: true });
    const res = await runTests({ language: 'c', code: '', harness: '', tests });
    assert.ok(res.error.length < 5_100);
    assert.match(res.error, /\(truncated\)$/);
});
