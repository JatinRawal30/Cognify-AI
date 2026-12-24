// Runs a real Two Sum solution through the real Docker sandbox and the question bank's own harness.
// Skipped when Docker isn't running or python:3.12-alpine isn't pulled yet (CI pulls it first).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { runTests, buildTestCases } from '../src/modules/execution/execution.testRunner.js';
import { LANGUAGES } from '../src/modules/execution/execution.languages.js';

const image = LANGUAGES.python.image;
const hasImage = spawnSync('docker', ['image', 'inspect', image], { stdio: 'ignore' }).status === 0;

const questions = JSON.parse(await readFile(new URL('../scripts/data/questions.json', import.meta.url), 'utf8'));
const twoSum = questions.find((q) => q.title === 'Two Sum');

const solution = `
def two_sum(nums, target):
    seen = {}
    for i, n in enumerate(nums):
        if target - n in seen:
            return [seen[target - n], i]
        seen[n] = i
`;

test('Two Sum passes every public and hidden test in the sandbox', { skip: !hasImage && `docker or ${image} not available` }, async () => {
    const tests = buildTestCases(twoSum, { includeHidden: true });
    const res = await runTests({ language: 'python', code: solution, harness: twoSum.testHarness.python, tests, orderInsensitive: twoSum.orderInsensitive });
    assert.equal(res.status, 'ok', res.error ?? '');
    assert.equal(res.passed, tests.length);
});

test('a wrong answer fails without crashing the run', { skip: !hasImage && `docker or ${image} not available` }, async () => {
    const tests = buildTestCases(twoSum);
    const res = await runTests({ language: 'python', code: 'def two_sum(nums, target):\n    return [0, 0]\n', harness: twoSum.testHarness.python, tests });
    assert.equal(res.status, 'ok');
    assert.ok(res.passed < tests.length);
});
