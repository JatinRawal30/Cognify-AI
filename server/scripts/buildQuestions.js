// npm run build:questions  (needs Docker)
// bank.js → data/questions.json. Nothing is written unless every check passes:
//   1. expected outputs come from reference.python; hand-pinned outputs must agree with it
//   2. reference.javascript (an independent solution) must pass every test
//   3. Java / C / C++ reference solutions (typeCoverage.js) must pass, which proves each type converts correctly
//   4. every starter skeleton must compile and run in all 5 languages
import { writeFile } from 'node:fs/promises';
import bank from './questions/bank.js';
import typeCoverage from './questions/typeCoverage.js';
import { harnesses, skeletons, snake } from './questions/harness/generate.js';
import { runInSandbox } from '../src/modules/execution/execution.sandbox.js';
import { compareOutput, runTests } from '../src/modules/execution/execution.testRunner.js';

const LANGUAGES = ['python', 'javascript', 'java', 'c', 'cpp'];
const MIN_PER_LEVEL = 5;

const fail = (title, msg) => { throw new Error(`${title}: ${msg}`); };

async function computeExpected(q, harness, tests) {
    const run = await runInSandbox({ language: 'python', code: `${q.reference.python}\n${harness.python}`, stdin: JSON.stringify(tests.map((t) => t.input)) });
    if (run.exitCode !== 0 || run.timedOut) fail(q.title, `python reference crashed: ${run.stderr || 'timeout'}`);
    const results = JSON.parse(run.stdout.trimEnd().split('\n').at(-1));
    return tests.map((t, i) => {
        const { output, error } = results[i];
        if (error) fail(q.title, `python reference failed test ${i}: ${error}`);
        if ('output' in t && !compareOutput(output, t.output, { orderInsensitive: q.orderInsensitive })) {
            fail(q.title, `hand-pinned output ${JSON.stringify(t.output)} but reference says ${JSON.stringify(output)} for ${JSON.stringify(t.input).slice(0, 200)}`);
        }
        q.check?.(t.input, output);
        return 'output' in t ? t.output : output;
    });
}

async function mustPass(q, language, code, harness, tests) {
    const r = await runTests({ language, code, harness, tests, orderInsensitive: q.orderInsensitive });
    if (r.status !== 'ok' || r.passed !== r.total) {
        const bad = r.testResults.find((t) => !t.passed);
        fail(q.title, `${language} reference: ${r.status} ${r.passed}/${r.total} ${r.error ?? ''} ${bad ? `first failure ${bad.testId}: got ${JSON.stringify(bad.actual)?.slice(0, 200)}` : ''}`);
    }
}

async function build(q) {
    const harness = harnesses(q.signature);
    const skeleton = skeletons(q.signature);
    const raw = [...q.publicTests.map((t) => ({ ...t, hidden: false })), ...q.hiddenTests.map((t) => ({ ...t, hidden: true }))];

    const expected = await computeExpected(q, harness, raw);
    const tests = raw.map((t, i) => ({ id: `${t.hidden ? 'hidden' : 'public'}-${i}`, input: t.input, expected: expected[i], hidden: t.hidden }));

    const references = { javascript: q.reference.javascript, ...typeCoverage[q.title] };
    await Promise.all([
        ...Object.entries(references).map(([lang, code]) => mustPass(q, lang, code, harness[lang], tests)),
        // the empty starter code must compile and run cleanly (failing the tests is expected)
        ...LANGUAGES.map(async (lang) => {
            const r = await runTests({ language: lang, code: skeleton[lang], harness: harness[lang], tests: tests.slice(0, q.publicTests.length) });
            if (r.status !== 'ok') fail(q.title, `${lang} skeleton does not run: ${r.status} ${r.error}`);
        }),
    ]);

    const toTest = (t, i) => ({ input: t.input, output: expected[i] });
    return {
        doc: {
            title: q.title,
            fullQuestion: q.fullQuestion,
            shortDescription: q.shortDescription,
            difficulty: q.difficulty,
            concepts: q.concepts,
            canonicalSkeleton: skeleton,
            functionName: Object.fromEntries(LANGUAGES.map((l) => [l, l === 'python' ? snake(q.signature.fn) : q.signature.fn])),
            publicTests: q.publicTests.map(toTest),
            hiddenTests: q.hiddenTests.map((t, i) => toTest(t, q.publicTests.length + i)),
            testHarness: harness,
            hintTemplates: [q.hint],
            orderInsensitive: Boolean(q.orderInsensitive),
            constraints: { timeMs: 5000, memoryMb: 256 },
            edgeCases: q.edgeCases,
        },
        checked: Object.keys(references).length,
    };
}

const levels = Object.groupBy(bank, (q) => q.difficulty.label);
for (const label of ['easy', 'medium', 'hard']) {
    const count = levels[label]?.length ?? 0;
    if (count < MIN_PER_LEVEL) throw new Error(`expected at least ${MIN_PER_LEVEL} ${label} questions, found ${count}`);
}

const started = Date.now();
const docs = [];
for (const q of bank) {
    const t = Date.now();
    const { doc, checked } = await build(q);
    docs.push(doc);
    console.log(`✓ ${q.difficulty.label.padEnd(6)} ${q.title.padEnd(48)} ${String(doc.publicTests.length).padStart(2)} public ${String(doc.hiddenTests.length).padStart(2)} hidden  refs: python + ${checked}  ${((Date.now() - t) / 1000).toFixed(1)}s`);
}

// pretty for the readable fields, but arrays of plain values on one line: the large tests are 50k numbers each
const json = JSON.stringify(docs, null, 2).replace(/\[\s+([^[\]{}]*?)\s+\]/g, (_, inner) => `[${inner.replace(/\s*\n\s*/g, ' ')}]`);
if (JSON.stringify(JSON.parse(json)) !== JSON.stringify(docs)) throw new Error('compacting questions.json changed its content');
await writeFile(new URL('./data/questions.json', import.meta.url), `${json}\n`);
console.log(`\nWrote ${docs.length} questions to scripts/data/questions.json in ${((Date.now() - started) / 1000).toFixed(0)}s`);
