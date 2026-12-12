// Checks the telemetry maths without a browser: npm run check:telemetry
import assert from 'node:assert/strict';
import { TelemetryCollector } from '../src/features/interview/telemetry.ts';

const r = (line: number, col: number) => ({ startLineNumber: line, startColumn: col, endLineNumber: line, endColumn: col });
const lines = ['', 'abc'];
const c = new TelemetryCollector((l) => lines[l] ?? '');
assert.equal(c.take(() => ''), null, 'nothing happened: no batch');

// typed "abc" on line 1 at 0, 300, 600 ms; then waited 5 s and typed "d" + one backspace on line 1
c.recordChange([{ range: r(1, 1), rangeLength: 0, text: 'a' }], { now: 1000 });
c.recordChange([{ range: r(1, 2), rangeLength: 0, text: 'b' }], { now: 1300 });
c.recordChange([{ range: r(1, 3), rangeLength: 0, text: 'c' }], { now: 1600 });
c.recordCursor(2, 1700); // left line 1
const b = c.take(() => 'abc')!;
assert.equal(b.code, 'abc');
assert.equal(b.edits.length, 3);
assert.equal(b.lineUpdates.length, 1);
const m = b.lineUpdates[0].metrics;
assert.deepEqual({ active: m.activeMs, idle: m.idleMs, added: m.churnAdded, churn: m.churnRatio, idleFlag: m.idleFlag }, { active: 600, idle: 0, added: 3, churn: 1, idleFlag: false });
assert.equal(m.keystrokeRate, 5); // 3 keys in 0.6 s
assert.equal(c.take(() => 'abc'), null, 'everything was taken');

c.recordChange([{ range: r(1, 4), rangeLength: 0, text: 'd' }], { now: 6600 });
c.recordChange([{ range: r(1, 4), rangeLength: 1, text: '' }], { now: 6800, undo: true });
c.recordCursor(2, 7000);
const m2 = c.take(() => 'abc')!.lineUpdates[0].metrics;
assert.deepEqual({ delay: m2.delayMs, idle: m2.idleMs, active: m2.activeMs, flag: m2.idleFlag, undo: m2.undoCount, churn: m2.churnRatio }, { delay: 5000, idle: 5000, active: 200, flag: true, undo: 1, churn: 2 });

// tab away 3 s
c.recordVisibility(true, 10_000); c.recordVisibility(false, 13_000);
assert.deepEqual(c.take(() => '')!.tabEvents.map((t) => t.durationMs), [undefined, 3000]);

// over 500 edits: split across batches
for (let i = 0; i < 520; i++) c.recordChange([{ range: r(3, 1), rangeLength: 0, text: 'x' }], { now: 20_000 + i });
assert.equal(c.take(() => '')!.edits.length, 500);
assert.equal(c.take(() => '')!.edits.length, 20);
// pastes: copied on this page = internal (even re-indented), anything else = external
c.recordCopy('for x in nums:\n    seen[x] = 1');
c.recordPaste(4, 'for x in nums:\n        seen[x] = 1', 30_000); // same text, new indentation
c.recordPaste(5, 'seen[x] = 1', 30_100); // part of what was copied
c.recordPaste(6, 'def twoSum(self, nums, target): return [0, 1]', 30_200); // never copied here
assert.deepEqual(c.take(() => '')!.pastes.map((p) => p.source), ['internal', 'internal', 'external']);
console.log('collector checks passed');
