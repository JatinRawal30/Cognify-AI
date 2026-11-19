// joins code + harness, runs every test in one container, compares outputs (LLD 4)
import { isDeepStrictEqual } from 'util';
import { runInSandbox } from './execution.sandbox.js';

const MAX_MESSAGE_CHARS = 5_000; // compiler errors and debug prints shown to the candidate
const FLOAT_TOLERANCE = 1e-6;

const clip = (s) => (s.length > MAX_MESSAGE_CHARS ? `${s.slice(0, MAX_MESSAGE_CHARS)}\n... (truncated)` : s);

export function buildTestCases(question, { includeHidden = false } = {}) {
    const toCase = (kind) => (t, i) => ({ id: `${kind}-${i}`, input: t.input, expected: t.output, hidden: kind === 'hidden' });
    return [
        ...question.publicTests.map(toCase('public')),
        ...(includeHidden ? question.hiddenTests.map(toCase('hidden')) : []),
    ];
}

// LLD 4.3. orderInsensitive only sorts the top level: right for Two Sum, wrong for "return it sorted".
export function compareOutput(actual, expected, { orderInsensitive = true } = {}) {
    if (typeof actual === 'number' && typeof expected === 'number') {
        return Math.abs(actual - expected) < FLOAT_TOLERANCE;
    }
    if (orderInsensitive && Array.isArray(actual) && Array.isArray(expected)) {
        const sorted = (arr) => arr.map((x) => JSON.stringify(x)).sort();
        return isDeepStrictEqual(sorted(actual), sorted(expected));
    }
    return isDeepStrictEqual(actual, expected);
}

// the harness prints its JSON on the last line. Anything above it is the candidate's own prints.
function splitOutput(stdout) {
    const lines = stdout.trimEnd().split('\n');
    try {
        const results = JSON.parse(lines.at(-1));
        if (Array.isArray(results)) return { results, output: lines.slice(0, -1).join('\n') };
    } catch {
        // falls through
    }
    return { results: null, output: stdout };
}

function failure(status, error, output = '') {
    return { status, error: clip(error), output: clip(output), testResults: [], passed: 0 };
}

export async function runTests({ language, code, harness, tests, orderInsensitive = true }) {
    // '\n' matters: without it a skeleton ending in `pass` glues onto the harness's first line
    const run = await runInSandbox({
        language,
        code: `${code}\n${harness}`,
        stdin: JSON.stringify(tests.map((t) => t.input)),
    });

    const base = { total: tests.length, durationMs: run.durationMs };
    if (run.compileError) return { ...base, ...failure('compile_error', run.stderr) };
    if (run.timedOut) return { ...base, ...failure('timeout', 'Time limit exceeded') };
    if (run.memoryLimitExceeded) return { ...base, ...failure('memory_limit', 'Memory limit exceeded (256 MB)') };
    if (run.outputLimitExceeded) return { ...base, ...failure('output_limit', 'Too much output (over 1 MB). Remove large or looping prints.') };

    const { results, output } = splitOutput(run.stdout);
    if (run.exitCode !== 0 || !results) {
        // python and js have no compile step, so their syntax errors only show up here
        const status = /SyntaxError/.test(run.stderr) ? 'compile_error' : 'runtime_error';
        const error = run.stderr || 'Could not read the test results. Check for prints inside your function.';
        return { ...base, ...failure(status, error, output) };
    }
    if (results.length !== tests.length) {
        return { ...base, ...failure('runtime_error', 'Program stopped before finishing all tests', output) };
    }

    const testResults = tests.map((t, i) => {
        const r = results[i] ?? {};
        const passed = !r.error && compareOutput(r.output, t.expected, { orderInsensitive });
        return {
            testId: t.id,
            passed,
            // never reveal hidden tests: the candidate only learns pass/fail
            input: t.hidden ? null : t.input,
            expected: t.hidden ? null : t.expected,
            actual: t.hidden ? null : (r.output ?? null),
            error: t.hidden ? null : (r.error ?? null),
            executionTime: r.time_ms ?? 0,
        };
    });

    return {
        ...base,
        status: 'ok',
        error: null,
        output: clip(output),
        testResults,
        passed: testResults.filter((t) => t.passed).length,
    };
}
