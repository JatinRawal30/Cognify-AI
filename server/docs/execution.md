# Code Execution: How It Works

This document explains how Cognify runs a candidate's code: from the moment they press **Run** or **Submit** in the browser, through the Docker sandbox, and back to the results on their screen. It covers each step, the reasons behind the design, the limits, the errors, and how to extend it.

Related design docs: LLD §4 (Test Case Runner) and LLD §8 (Docker Sandbox) in the Cortex-US docs. Where this implementation differs from the LLD, it is called out with **(differs from LLD)**.

---

## Contents

1. [What it does](#1-what-it-does)
2. [Files and module boundaries](#2-files-and-module-boundaries)
3. [Prerequisites](#3-prerequisites)
4. [The Run flow, step by step](#4-the-run-flow-step-by-step)
5. [The Submit flow](#5-the-submit-flow)
6. [Inside the test runner](#6-inside-the-test-runner)
7. [Inside the sandbox](#7-inside-the-sandbox)
8. [What gets recorded](#8-what-gets-recorded)
9. [Socket API reference](#9-socket-api-reference)
10. [Errors reference](#10-errors-reference)
11. [Security model](#11-security-model)
12. [Limits and numbers](#12-limits-and-numbers)
13. [Adding a language or a question](#13-adding-a-language-or-a-question)
14. [Known limitations](#14-known-limitations)
15. [Troubleshooting](#15-troubleshooting)

---

## 1. What it does

A candidate writes a function (for example `two_sum`) in one of five languages. The server must run that code **safely**, because it is untrusted, against the question's test cases, and report which tests passed.

There are two actions:

| | **Run** | **Submit** |
|---|---|---|
| Socket event | `run-code` | `submit-code` |
| Tests used | Public tests only | Public **and** hidden tests |
| What the candidate sees | Input, expected output and **actual** output for every test | Full details for public tests. Hidden tests show **pass/fail only**. |
| Session afterwards | Continues | **Ends** with status `submitted` |
| Repeatable | Yes, as often as they like | Once. The session is over afterwards. |

Supported languages: `python`, `javascript`, `java`, `c`, `cpp`.

---

## 2. Files and module boundaries

```
src/
├── socket.js                          authenticates every socket connection (JWT cookie)
├── shared/
│   ├── socket/safe.js                 wraps socket handlers: catches errors → 'event-error'
│   └── middleware/validate.js         parseOrThrow(schema, data) → ValidationError
└── modules/
    ├── execution/
    │   ├── index.js                   public API: registerExecutionSocketHandlers, gradeOnTimeout
    │   ├── execution.socket.js        run-code / submit-code handlers, grading, finalResults
    │   ├── execution.validation.js    zod schema for { sessionId, code }
    │   ├── execution.testRunner.js    code + harness → sandbox → parse → compare
    │   ├── execution.sandbox.js       the only file that talks to Docker
    │   └── execution.languages.js     per-language image / filename / timeout / commands
    ├── sessions/                      (used through sessions/index.js)
    │   └── getOwnedSession, recordRun, stopClock, endSession
    └── questions/                     (used through questions/index.js)
        └── getQuestionForGrading
```

### Layers, from outside in

```
execution.socket.js      "who is asking, is it allowed, what happens to the session"
        │
execution.testRunner.js  "what do the results mean"
        │
execution.sandbox.js     "run this program and report exactly what happened"
        │
Docker
```

Each layer knows only about the one below it:

- **The sandbox knows nothing about tests or sessions.** It takes `{ language, code, stdin }` and returns stdout, stderr, the exit code and some flags.
- **The test runner knows nothing about sockets or sessions.** It takes code, a harness and test cases, and returns a graded result.
- **The socket handler** connects everything: auth, ownership, locking, saving and replying.

### Module rule (modular monolith)

The execution module imports from `sessions` and `questions` **only through their `index.js`**:

```js
import { getQuestionForGrading } from '../questions/index.js';
import { getOwnedSession, recordRun, stopClock, endSession } from '../sessions/index.js';
```

It never imports a model or an internal file from another module. The sessions module does **not** import execution, so there is no circular dependency.

---

## 3. Prerequisites

### Docker

Docker must be installed and the daemon running. Check with:

```bash
docker run --rm hello-world
```

On macOS, Docker Desktop installs the CLI into `~/.docker/bin`, which is added to `PATH` by `~/.zprofile`. The server calls `spawn('docker', ...)`, so **start the server from a terminal** that has that PATH. If you see `spawn docker ENOENT`, the Node process cannot find the `docker` binary.

### Images

Pull these once per machine (and during setup on any deploy server), otherwise the first candidate waits for a download of several hundred MB:

```bash
docker pull python:3.12-alpine
docker pull node:22-alpine
docker pull eclipse-temurin:21-jdk-alpine
docker pull gcc:14
```

| Image | Size | Used by |
|---|---|---|
| `python:3.12-alpine` | ~80 MB | python |
| `node:22-alpine` | ~235 MB | javascript |
| `eclipse-temurin:21-jdk-alpine` | ~560 MB | java |
| `gcc:14` | ~2.1 GB | c, cpp |

**(differs from LLD)** The LLD uses custom `*-custom` images. We use official images, so there is nothing to build or maintain.

### Data

The question in MongoDB must have, for the session's language:

- `canonicalSkeleton[language]`: the starting code shown to the candidate
- `testHarness[language]`: the code appended after the candidate's code (see [§6.2](#62-the-harness-contract))
- `publicTests` and `hiddenTests`: `[{ input, output }]`

`hiddenTests` and `testHarness` have `select: false` in the schema, so normal queries never return them. Only `getQuestionForGrading` asks for them explicitly.

---

## 4. The Run flow, step by step

This is the full path of one `run-code` event, with the file and function responsible for each step.

### Overview

```
Browser                         Server                                         Docker
───────                         ──────                                         ──────
emit('run-code',
  { sessionId, code }) ───────► [1] socket.js: connection already authenticated
                                [2] safe(): wraps everything below in try/catch
                                [3] parseOrThrow(runCodeSchema)
                                [4] getOwnedSession(sessionId, userId)
                                [5] exclusive(sessionId): one run at a time
                                [6] grade(): load question, pick harness, build tests
                                [7] runTests(): code + '\n' + harness, tests → stdin JSON
                                [8] runInSandbox(): wait for a slot (max 4)
                                [9]   write tmp/cognify-XXXX/main.py
                                [10]  spawn docker run ... ───────────────────► container starts
                                                                                compile (if any)
                                                                                run: harness reads stdin,
                                                                                calls two_sum per test,
                                                                                prints JSON results
                                [11]  collect stdout/stderr ◄───────────────── exits, removed (--rm)
                                [12]  delete tmp dir, release slot
                                [13] runTests(): classify status, parse JSON, compare
                                [14] recordRun(): update memory + $push to Mongo
◄──── emit('run-result', {...}) [15] reply to this socket
```

### Step 1: The socket is already authenticated

`src/socket.js` runs `authenticateSocket` **once**, on the handshake. It reads the `accessToken` cookie, verifies the JWT and stores `socket.data.user = { id, role }`. Handlers never check the token again. They trust `socket.data.user.id`.

### Step 2: `safe()` wraps the handler

```js
safe(socket, 'run-code', async (payload) => { ... });
```

socket.io ignores the promise an `async` handler returns. Without a wrapper, any `throw` would become an **unhandled promise rejection**, which crashes the Node process by default. `safe()` catches every error:

- An `AppError` (expected: validation, forbidden, not found, conflict) → `socket.emit('event-error', { event, error, code, details? })`
- Anything else (a bug, or Docker failing) → logged on the server, and the client gets `{ event, error: 'Something went wrong' }`

### Step 3: Validate the payload

```js
const { sessionId, code } = parseOrThrow(runCodeSchema, payload);
```

`runCodeSchema` requires `sessionId` to be a UUID and `code` to be a string of at most 50,000 characters. Unknown keys are dropped.

**There is no `language` field.** The language was fixed when the session started, and it is read from the session. A client cannot start in Python and then submit C.

### Step 4: Check ownership

```js
const state = getOwnedSession(sessionId, userId);
```

This looks up the **in-memory** session state and throws:

- `SESSION_NOT_FOUND` (404) if the session doesn't exist or has already ended
- `FORBIDDEN` (403) if it belongs to a different user

`state` is a live reference to the session object in the store. It provides `state.language` and `state.questionId`.

### Step 5: One run at a time per session

```js
await exclusive(sessionId, async () => { ... });
```

A module-level `Set` called `busy` holds the IDs of sessions with a run in progress. If the session is already in it, the request fails immediately with `RUN_IN_PROGRESS` (409). Otherwise the ID is added, the work runs, and the ID is removed in a `finally`, even if the work threw.

This stops a double-click on Run from starting two containers for the same session.

### Step 6: Load the question and build the test list

```js
const question = await getQuestionForGrading(state.questionId);   // includes hiddenTests + testHarness
const harness  = question.testHarness?.[state.language];
const tests    = buildTestCases(question, { includeHidden: false }); // Run = public only
```

- If the question is missing: `QUESTION_NOT_FOUND`.
- If there is no harness for the language: a plain `Error` is thrown. That is a data problem, not the candidate's fault, so the client sees "Something went wrong" and the server logs it.

`buildTestCases` produces:

```js
[
  { id: 'public-0', input: { nums: [2,7,11,15], target: 9 }, expected: [0,1], hidden: false },
  { id: 'public-1', input: { nums: [3,2,4],     target: 6 }, expected: [1,2], hidden: false },
  ...
]
```

### Step 7: Build the program and the input

In `runTests()`:

```js
code:  `${code}\n${harness}`
stdin: JSON.stringify(tests.map((t) => t.input))
```

- **The `'\n'` matters.** A skeleton ending in `pass` with no trailing newline would otherwise be glued onto the harness's first line (`passimport json`), which is a syntax error.
- **All tests go in one stdin payload**, and one container runs them all. Starting a container takes 100 ms to 1 s, so one container per test would be far slower.

Example stdin:

```json
[{"nums":[2,7,11,15],"target":9},{"nums":[3,2,4],"target":6},{"nums":[3,3],"target":6}]
```

### Steps 8 to 12: The sandbox runs it

Covered in detail in [§7](#7-inside-the-sandbox). In short: wait for one of 4 slots, write the code to a fresh temp folder, `docker run` it with every security flag, feed stdin, collect up to 1 MB of output, enforce the timeout, then delete the folder and free the slot.

### Step 13: Interpret the result

Covered in [§6.4](#64-deciding-the-status). The runner turns the raw sandbox result into a `status` (`ok`, `compile_error`, `runtime_error`, `timeout`, `memory_limit`, `output_limit`), parses the harness's JSON, and compares each output with the expected value.

### Step 14: Record the run

```js
await recordRun(state, { code, result, isSubmission: false });
```

This updates the in-memory session (for the detection module) and pushes the run to `allSubmissions` in MongoDB. See [§8](#8-what-gets-recorded).

### Step 15: Reply

```js
socket.emit('run-result', { sessionId, ...result });
```

The reply goes to **this socket only**, not the whole session room.

---

## 5. The Submit flow

`submit-code` follows steps 1 to 5 exactly like Run. Then it differs:

```js
await exclusive(sessionId, async () => {
    stopClock(sessionId);                                               // (a)
    let finalResults;
    try {
        const { tests, result } = await grade(state, code, { includeHidden: true });  // (b)
        await recordRun(state, { code, result, isSubmission: true });
        finalResults = summarize(tests, result);                        // (c)
        socket.emit('submit-result', { sessionId, ...result, finalResults });
    } finally {
        if (await endSession(sessionId, 'submitted', { finalResults })) {        // (d)
            io.to(sessionId).emit('session-ended', { sessionId, status: 'submitted' });
        }
    }
});
```

### (a) The clock stops at the click

Grading hidden tests can take several seconds (Java takes about 2.5 s). If the candidate clicks Submit 1 second before the deadline, the session timer could fire **while grading is still running** and end the session as `timeout`. That would be unfair: they submitted in time.

`stopClock(sessionId)` clears the session's timer before grading starts, so **the submission counts from the moment it was clicked**. This was tested: a Java submission started 1 s before a 3.5 s deadline took 2.7 s to grade and still ended as `submitted`.

### (b) Hidden tests are included

`buildTestCases(question, { includeHidden: true })` adds `hidden-0`, `hidden-1`, and so on, after the public tests. The runner redacts their details (see [§6.6](#66-hidden-test-redaction)).

### (c) `finalResults`

`summarize()` counts passes per group:

```json
{ "publicPassed": 3, "publicTotal": 3, "hiddenPassed": 1, "hiddenTotal": 3, "allPassed": false }
```

If the program didn't produce results (for example a compile error), every test counts as failed, and the totals are still correct because they come from the test list, not from the results.

### (d) The session always ends

`endSession` runs in a `finally`, so it runs **even if grading crashed** (for example, Docker failed). The clock was already stopped in (a). If the session stayed `active` without a clock, it would never time out, so it must be ended here. In the crash case the session ends as `submitted` without `finalResults`, and the error is logged.

`endSession`:
1. Sets `status = 'submitted'` and `endTime`
2. Clears the timer (already cleared, harmless)
3. Flushes any buffered telemetry to MongoDB
4. Saves `status`, `endTime` and `finalResults` to the session document
5. Removes the session from memory

It returns `null` if the session already ended, so `session-ended` is only broadcast once. That event goes to the **whole room** (`io.to(sessionId)`), so every tab the candidate has open learns that the session is over.

### When time runs out instead

A problem whose clock reaches zero is graded too, so correct code that was never submitted still gets its score. The timer callback in `interviews/interviews.socket.js` calls `gradeOnTimeout(state)` from this module, then `endSession(sessionId, 'timeout', { finalResults })`.

`gradeOnTimeout` runs the same `grade` and `summarize` as Submit on `state.currentCode`, the code the server last received by telemetry, and records the run with `isSubmission: true`. It differs in three ways:

- It holds the per-session run lock itself, so a Run or Submit sent while it grades gets `RUN_IN_PROGRESS`.
- Untouched starter code is not graded: the problem ends without `finalResults` and still counts as no attempt.
- If grading fails (for example, Docker is down) the error is logged and the problem ends as a plain `timeout` without `finalResults`.

---

## 6. Inside the test runner

File: `execution.testRunner.js`

### 6.1 Exports

| Function | Purpose |
|---|---|
| `buildTestCases(question, { includeHidden })` | Question → `[{ id, input, expected, hidden }]` |
| `runTests({ language, code, harness, tests, orderInsensitive = true })` | Runs and grades. Returns the result object. |
| `compareOutput(actual, expected, { orderInsensitive })` | Decides whether one output is correct |

### 6.2 The harness contract

Every harness, in every language, must:

1. **Read all of stdin** and parse it as a JSON array of test inputs.
2. **For each input**, call the candidate's function, timing it.
3. **Catch exceptions per test**, so one failing test doesn't stop the rest.
4. **Print one line of JSON as the last line of stdout**: an array with exactly one entry per test, in the same order:

```json
[{"output":[0,1],"error":null,"time_ms":0},{"output":null,"error":"list index out of range","time_ms":0}]
```

| Field | Meaning |
|---|---|
| `output` | The function's return value, or `null` if it threw |
| `error` | The exception message, or `null` |
| `time_ms` | How long the call took |

The Python harness for Two Sum, as an example:

```python
import json, sys
_tests = json.loads(sys.stdin.read())
_results = []
for _t in _tests:
    try:
        import time as _time
        _s = _time.time()
        _out = two_sum(_t['nums'], _t['target'])
        _results.append({'output': _out, 'error': None, 'time_ms': round((_time.time() - _s) * 1000)})
    except Exception as _e:
        _results.append({'output': None, 'error': str(_e), 'time_ms': 0})
print(json.dumps(_results))
```

Underscore-prefixed names (`_tests`, `_results`) avoid clashing with the candidate's variables.

**Java:** the harness declares `public class Main`, which is why the file is saved as `Main.java`. The candidate's skeleton uses a non-public `class Solution`, and Java allows only one public class per file.

### 6.3 Separating debug prints from results

Candidates often `print()` while debugging. Those prints appear in stdout **before** the harness's JSON line. `splitOutput()` handles this:

- **The last line** is parsed as the JSON results.
- **Everything above it** is the candidate's own output, returned as `output` so they can see their debug prints.

```
stdout:  debug [2, 7, 11, 15]          ← output (shown to the candidate)
         debug [3, 2, 4]
         [{"output":[0,1],...}]        ← results
```

If the last line isn't a JSON array, `results` is `null` and the run is treated as a `runtime_error`.

### 6.4 Deciding the status

The checks run in this order, and the first match wins:

| Order | Condition (from the sandbox) | `status` | `error` shown to candidate |
|---|---|---|---|
| 1 | `compileError` (exit code 213) | `compile_error` | Compiler output (stderr) |
| 2 | `timedOut` | `timeout` | `Time limit exceeded` |
| 3 | `memoryLimitExceeded` | `memory_limit` | `Memory limit exceeded (256 MB)` |
| 4 | `outputLimitExceeded` | `output_limit` | `Too much output (over 1 MB). Remove large or looping prints.` |
| 5 | Non-zero exit **or** unparseable output, and stderr contains `SyntaxError` | `compile_error` | stderr |
| 6 | Non-zero exit **or** unparseable output | `runtime_error` | stderr, or `Could not read the test results. Check for prints inside your function.` |
| 7 | Result count ≠ test count | `runtime_error` | `Program stopped before finishing all tests` |
| 8 | Otherwise | `ok` | `null` |

Rule 5 exists because Python and JavaScript have no compile step: their syntax errors only appear when the program runs. Detecting `SyntaxError` gives the candidate the same "compile error" label as in Java or C.

**`ok` does not mean the tests passed.** It means the program ran and produced readable results. Individual tests can still fail, and so can tests that threw an exception (their `error` is set).

For every status except `ok`, `testResults` is `[]` and `passed` is `0`.

### 6.5 Comparing outputs (LLD §4.3)

`compareOutput(actual, expected)` applies these rules in order:

| Case | Rule | Example |
|---|---|---|
| Both numbers | Equal within `1e-6` | `0.1 + 0.2` matches `0.3` |
| Both arrays, `orderInsensitive` | Sort the top level, then deep-compare | `[1, 0]` matches `[0, 1]` |
| Anything else | `util.isDeepStrictEqual` | `{a:1, b:2}` matches `{b:2, a:1}`; `1` does not match `"1"` |

Notes:
- **Float tolerance** (an addition to the LLD): without it, any problem with a floating-point answer would fail correct solutions.
- **Deep equality instead of `JSON.stringify` comparison** (differs from LLD): `JSON.stringify` depends on key order, deep equality doesn't.
- **Top-level sorting only.** Elements are sorted by their JSON form, so `[[1,2],[3]]` matches `[[3],[1,2]]`, but the inner `[1,2]` does not match `[2,1]`.
- `orderInsensitive` comes from the question (`question.orderInsensitive`, default `false`). Only Two Sum sets it, because its two indices may come back in any order.

A test passes when the harness reported no `error` **and** `compareOutput` returns true.

### 6.6 Hidden-test redaction

For hidden tests, the runner sets `input`, `expected`, `actual` and `error` to `null` **inside `runTests`**:

```js
input:    t.hidden ? null : t.input,
expected: t.hidden ? null : t.expected,
actual:   t.hidden ? null : (r.output ?? null),
error:    t.hidden ? null : (r.error ?? null),
```

Because redaction happens where the result is created, no later code can leak hidden test data by mistake. Neither the socket reply nor the saved MongoDB document ever contains it. Only `testId`, `passed` and `executionTime` remain.

### 6.7 Message clipping

`error` and `output` are clipped to **5,000 characters** (with `... (truncated)` appended). A C++ template error can be 100 KB, which is too much to send over a socket or store in MongoDB.

### 6.8 The result object

```js
{
  status:      'ok',            // see §6.4
  error:       null,            // string or null
  output:      'debug ...',     // candidate's own prints, clipped
  testResults: [                // [] unless status === 'ok'
    {
      testId:        'public-1',
      passed:        false,
      input:         { nums: [3, 2, 4], target: 6 },   // null for hidden tests
      expected:      [1, 2],                           // null for hidden tests
      actual:        [0, 1],                           // null for hidden tests
      error:         null,                             // null for hidden tests
      executionTime: 0,                                // ms, from the harness
    },
  ],
  passed:      2,
  total:       3,
  durationMs:  393,             // whole sandbox run, including container start
}
```

---

## 7. Inside the sandbox

File: `execution.sandbox.js`

```js
const r = await runInSandbox({ language, code, stdin });
// → { stdout, stderr, exitCode, timedOut, outputLimitExceeded,
//     compileError, memoryLimitExceeded, durationMs }
```

### 7.1 The full sequence

```
runInSandbox()
 ├─ look up LANGUAGES[language]            unknown → throw Error
 ├─ acquireSlot()                          wait if 4 containers are already running
 ├─ mkdtemp(<os tmpdir>/cognify-XXXXXX)    fresh, randomly named folder
 ├─ try
 │   ├─ writeFile(folder/main.py, code)
 │   ├─ chmod(folder, 0755)                mkdtemp creates 0700; the container user must read it
 │   └─ execute(name = cognify-<uuid>, ...)
 │        ├─ spawn('docker', [...args])    argument array, no host shell
 │        ├─ start host timer (timeoutMs)
 │        ├─ stream stdout/stderr, counting bytes
 │        ├─ write stdin, close it
 │        └─ on close: classify exit code → resolve / reject
 └─ finally
     ├─ releaseSlot()
     └─ rm(folder, recursive)              always, even after an error
```

### 7.2 Per-language configuration

File: `execution.languages.js`

| Language | Image | File | Timeout | Compile | Run |
|---|---|---|---|---|---|
| python | `python:3.12-alpine` | `main.py` | 10 s | — | `python3 /work/main.py` |
| javascript | `node:22-alpine` | `main.js` | 10 s | — | `node /work/main.js` |
| java | `eclipse-temurin:21-jdk-alpine` | `Main.java` | 15 s | `javac -d /tmp /work/Main.java` | `java -cp /tmp Main` |
| c | `gcc:14` | `main.c` | 15 s | `gcc -O2 -o /tmp/main /work/main.c -lm` | `/tmp/main` |
| cpp | `gcc:14` | `main.cpp` | 15 s | `g++ -O2 -std=c++17 -o /tmp/main /work/main.cpp` | `/tmp/main` |

- **The timeout covers compile and run together.** Compiled languages get 15 s, because `javac` alone takes about 2 s on half a CPU.
- **Compiled output goes to `/tmp`**, because `/work` is mounted read-only and the rest of the container's filesystem is read-only too.
- **`compile` is separate from `run`** so a compile error can be told apart from a runtime crash.
- **(differs from LLD)** There is no separate "check command". The compile step reports the same errors, so a syntax-only check would just mean a second container.

### 7.3 The Docker command

The arguments built by `dockerArgs()`:

```
docker run --rm -i
  --name cognify-<uuid>
  --network=none
  --memory=256m --memory-swap=256m
  --cpus=0.5
  --pids-limit=50
  --read-only
  --tmpfs /tmp:rw,exec,size=64m
  --user 65534:65534
  --cap-drop ALL
  --security-opt no-new-privileges
  -v <tmp folder>:/work:ro
  <image>
  timeout -s KILL <seconds> sh -c "<command>"
```

| Flag | What it does | What it blocks |
|---|---|---|
| `--rm` | Deletes the container when it exits | Leftover containers filling the disk |
| `-i` | Keeps stdin open | (needed to feed the test inputs) |
| `--name cognify-<uuid>` | A unique name | (lets us `docker kill` exactly this container) |
| `--network=none` | No network interface at all | Sending data out, downloading tools, attacking other services |
| `--memory=256m` | Hard RAM limit | Exhausting server memory |
| `--memory-swap=256m` | Swap limit equals the memory limit, so no swap | Getting around the memory limit through swap |
| `--cpus=0.5` | Half a CPU core | One candidate using every core |
| `--pids-limit=50` | At most 50 processes and threads | Fork bombs (tested: stopped at 48) |
| `--read-only` | Root filesystem is read-only | Modifying the image, planting files |
| `--tmpfs /tmp:rw,exec,size=64m` | A 64 MB in-memory `/tmp`, discarded on exit | (gives compilers somewhere to write. `exec` is needed because Docker's tmpfs default is `noexec`, and compiled binaries run from there.) |
| `--user 65534:65534` | Runs as `nobody` | Running as root inside the container |
| `--cap-drop ALL` | Removes all Linux capabilities | Raw sockets, changing file ownership, and similar |
| `--security-opt no-new-privileges` | setuid binaries can't gain privileges | Privilege escalation |
| `-v <dir>:/work:ro` | The code folder, read-only | Overwriting the program while it runs |

**(differs from LLD)** LLD §8.2 lists only `--rm`, `--cpus`, `--memory`, `--network` and `--pids-limit`. The extra flags (`--read-only`, `--user`, `--cap-drop`, `no-new-privileges`, `--memory-swap`) each block a whole class of attack for the cost of one line.

**(differs from LLD)** The LLD uses `child_process.exec` with one command string. We use `spawn` with an **argument array**, so no host shell ever interprets anything: no file path or name can be turned into a shell command.

### 7.4 The command wrapper

`buildCommand()` produces:

```sh
# compiled languages
timeout -s KILL 17 sh -c '{ javac -d /tmp /work/Main.java ; } >&2 || exit 213; java -cp /tmp Main'

# interpreted languages
timeout -s KILL 12 sh -c 'python3 /work/main.py'
```

- **`{ compile ; } >&2`**: compiler messages go to stderr, so stdout contains only program output.
- **`|| exit 213`**: if the compile fails, exit with **213**, our own marker. The sandbox reports that as `compileError: true`.
- **`timeout -s KILL <timeoutMs/1000 + 2>`**: a backstop inside the container (see §7.5).

### 7.5 Two layers of timeout

**Layer 1, the host timer** (primary): `setTimeout(stop, cfg.timeoutMs)`. When it fires, it sets `timedOut = true` and runs `docker kill cognify-<uuid>`.

Why `docker kill` and not just killing the child process? The child process is the **`docker` CLI**, not the container. Killing the CLI leaves the container running, an infinite loop on half a CPU, forever. That's why every container gets a unique `--name`.

**Layer 2, `timeout` inside the container** (backstop), set **2 seconds longer** than the host timer. If the host timer fires before the container has even been created (for example, Docker is slow to start it), `docker kill` finds nothing, and the container would otherwise run with no limit. The in-container `timeout` kills it anyway.

Normally layer 1 fires first, because the host timer starts before the container exists and has the shorter limit.

### 7.6 Output limit

stdout and stderr are counted **together**. When the total passes **1 MB**:
- `outputLimitExceeded = true`
- the container is killed
- further output is ignored

Without this limit, `while True: print("x")` would fill the server's memory in seconds. Tested: a flood is stopped and capped within about 180 ms.

### 7.7 Exit codes

| Exit code | Condition | Reported as |
|---|---|---|
| `0` | Normal exit | — |
| `213` | Our compile-failure marker | `compileError: true` |
| `137` and **we** killed it | Our timeout or output limit | `timedOut` or `outputLimitExceeded` |
| `137` and we did **not** kill it | The kernel's OOM killer (over 256 MB) | `memoryLimitExceeded: true` |
| `125` and we did not kill it | **Docker itself** failed (for example, a missing image) | **Thrown** as `Error('docker run failed: ...')` |
| any code, and stderr matches `DAEMON_DOWN` | The Docker daemon isn't running. The CLI exits `1` here, not `125`. | **Thrown** as `Error('docker run failed: ...')` |
| anything else | The program's own exit code (for example `1` for an uncaught exception) | Returned as `exitCode` |

Docker failures are **thrown**, not returned, because they aren't the candidate's fault: they see "Something went wrong", and the full message is logged on the server. Without the `DAEMON_DOWN` check, a stopped daemon would look like the candidate's program crashing (exit 1), and Docker's internal error message would be shown to the candidate as a `runtime_error`.

### 7.8 stdin and EPIPE

```js
child.stdin.on('error', () => {});
child.stdin.end(stdin);
```

If a program exits without reading stdin (for example, a syntax error), writing the test inputs fails with `EPIPE`. Without the empty error handler, that error event would crash Node.

### 7.9 Concurrency limit

At most **4 containers run at once** across the whole server. Each gets half a CPU, so 4 containers use about 2 cores.

```js
acquireSlot():  if running < 4 → running++ and continue
                else           → wait in the queue
releaseSlot():  if someone is waiting → hand the slot directly to them (running stays the same)
                else                  → running--
```

Handing the slot directly to the next waiter avoids a race in which a new request takes the slot before a waiting one. Tested: 6 parallel one-second runs finished in about 2.4 s total, as two batches of 4 and 2.

There are two limits:
- **Per session** (`exclusive` in `execution.socket.js`): one run at a time, and extra requests are **rejected** with `RUN_IN_PROGRESS`.
- **Global** (here): 4 containers, and extra requests **wait** in a queue.

---

## 8. What gets recorded

`recordRun(state, { code, result, isSubmission })` in `sessions.service.js` runs after every Run and Submit.

### In memory (read by the detection module)

| Field | Update |
|---|---|
| `currentCode` | The code that was run |
| `submissions` | The submission is appended |
| `failureStreak` | Reset to `0` if `status === 'ok'` and every test passed, otherwise `+1` |
| `lastRunError` | `result.error` |
| `lastRunTestResults` | `result.testResults` |

`failureStreak` is one of the seven stuck-index signals (weight 0.20).

### In MongoDB

One entry is `$push`ed to `sessions.allSubmissions`:

```js
{
  code:         'def two_sum(...)...',
  status:       'ok',          // added to the LLD schema
  output:       '',
  error:        null,
  testResults:  [ { testId, passed, input, expected, actual, error, executionTime } ],
  isSubmission: false,
  timestamp:    1763540000000,
}
```

It is written **directly**, not through the 5-second telemetry write buffer, because runs are infrequent and important. If the write fails, the error is logged and the run continues (LLD §10: in-memory state is the source of truth).

On Submit, `endSession` also sets `status: 'submitted'`, `endTime` and `finalResults` on the session document. A timeout does the same with `status: 'timeout'` (see [§5](#5-the-submit-flow)).

---

## 9. Socket API reference

All events require an authenticated socket (an `accessToken` cookie at connection time).

### `run-code`

**Client sends:**
```json
{ "sessionId": "8f0c...-uuid", "code": "def two_sum(nums, target):\n    ..." }
```

**Server replies to this socket:** `run-result`
```json
{
  "sessionId": "8f0c...",
  "status": "ok",
  "error": null,
  "output": "",
  "testResults": [
    { "testId": "public-0", "passed": true,  "input": {"nums":[2,7,11,15],"target":9}, "expected": [0,1], "actual": [0,1], "error": null, "executionTime": 0 },
    { "testId": "public-1", "passed": false, "input": {"nums":[3,2,4],"target":6},     "expected": [1,2], "actual": [0,1], "error": null, "executionTime": 0 }
  ],
  "passed": 1,
  "total": 2,
  "durationMs": 412
}
```

### `submit-code`

**Client sends:** the same shape as `run-code`.

**Server replies to this socket:** `submit-result`, which is the same as `run-result` plus `finalResults`. Hidden tests appear in `testResults` with `input`, `expected`, `actual` and `error` set to `null`:
```json
{
  "sessionId": "8f0c...",
  "status": "ok",
  "testResults": [
    { "testId": "public-0", "passed": true, "input": {...}, "expected": [0,1], "actual": [0,1], "error": null, "executionTime": 0 },
    { "testId": "hidden-0", "passed": true, "input": null, "expected": null, "actual": null, "error": null, "executionTime": 0 }
  ],
  "passed": 6,
  "total": 6,
  "finalResults": { "publicPassed": 3, "publicTotal": 3, "hiddenPassed": 3, "hiddenTotal": 3, "allPassed": true }
}
```

**Then, to the whole session room:** `session-ended`
```json
{ "sessionId": "8f0c...", "status": "submitted" }
```

### `event-error`

Sent to the requesting socket when any handler fails:
```json
{ "event": "run-code", "error": "Your code is already running", "code": "RUN_IN_PROGRESS" }
```

`event` tells the client which request failed. Socket events aren't request/response like HTTP, so without it the client couldn't tell.

### Client-side handling, in short

```js
socket.emit('run-code', { sessionId, code });
socket.on('run-result', showResults);
socket.on('submit-result', showFinalResults);
socket.on('session-ended', ({ status }) => lockEditor(status));
socket.on('event-error', ({ event, code, error }) => {
    if (code === 'RUN_IN_PROGRESS') return;          // ignore double clicks
    if (code === 'SESSION_NOT_FOUND') return lockEditor('ended');
    toast(error);
});
```

The client should disable the Run and Submit buttons while waiting for a result. The server rejects double clicks anyway, but disabling the buttons is clearer for the candidate.

---

## 10. Errors reference

### Request errors (sent as `event-error`)

| `code` | HTTP-style status | Thrown by | When |
|---|---|---|---|
| `VALIDATION_FAILED` | 400 | `parseOrThrow` | Bad `sessionId`, `code` missing or over 50,000 characters. Includes `details: [{ field, message }]`. |
| `SESSION_NOT_FOUND` | 404 | `getOwnedSession` | Unknown session, or already ended (submitted, timed out, abandoned) |
| `FORBIDDEN` | 403 | `getOwnedSession` | The session belongs to another user |
| `RUN_IN_PROGRESS` | 409 | `exclusive` | A run for this session is still going |
| `QUESTION_NOT_FOUND` | 404 | `grade` | The session's question was deleted |
| *(no code)* `Something went wrong` | 500 | anything else | Missing harness, Docker not found (`ENOENT`), Docker daemon not running, Docker failed (exit 125), unexpected bugs. Full error in the server log. |

### Connection errors (socket.io `connect_error`)

| Message | When |
|---|---|
| `NO_TOKEN` | No `accessToken` cookie |
| `TOKEN_EXPIRED` | The access token expired. The client should call `/api/auth/refresh` and reconnect. |
| `TOKEN_INVALID` | Forged or malformed token |

### Candidate-code outcomes (not errors: a normal `run-result` with a `status`)

`compile_error`, `runtime_error`, `timeout`, `memory_limit`, `output_limit`. See [§6.4](#64-deciding-the-status).

---

## 11. Security model

**Threat:** the candidate's code is arbitrary code written by an untrusted user, running on our server.

| Attack | Defence | Where |
|---|---|---|
| Read server files, secrets or `.env` | Only the temp folder is mounted (read-only). The container sees nothing else from the host. | `-v dir:/work:ro` |
| Send data out or download tools | No network | `--network=none` |
| Use all RAM | 256 MB hard limit, no swap | `--memory`, `--memory-swap` |
| Use all CPU | Half a core per container, 4 containers max | `--cpus`, `MAX_CONCURRENT` |
| Fork bomb | 50 processes max | `--pids-limit` |
| Infinite loop | Host timer + `docker kill`, plus the in-container `timeout` | §7.5 |
| Output flood | 1 MB cap, then kill | §7.6 |
| Persist or tamper with files | Read-only root filesystem, `/tmp` discarded on exit | `--read-only`, `--tmpfs` |
| Escalate to root | Runs as `nobody`, no capabilities, no setuid | `--user`, `--cap-drop`, `no-new-privileges` |
| Host shell injection | `spawn` with an argument array, never a shell string on the host | `execution.sandbox.js` |
| See hidden tests | Redacted inside the runner, never sent or stored | §6.6 |
| Run code in someone else's session | Ownership check on every event | `getOwnedSession` |
| Switch language mid-session | Language comes from the session, not the payload | `runCodeSchema` |
| Act without logging in | JWT verified at socket handshake | `src/socket.js` |
| Crash the server with a bad payload | Validation + `safe()` catches every error | `parseOrThrow`, `safe` |

Every row in the sandbox section was tested against a real container (network blocked, writes to `/work` and `/etc` refused, uid 65534, a fork bomb stopped at 48, OOM at 600 MB, an infinite loop killed and removed, an output flood capped).

**What Docker does not protect against:** kernel exploits that escape containers. Containers share the host kernel. For stronger isolation in production, consider gVisor (`--runtime=runsc`) or running the sandbox on a separate machine that holds no secrets.

---

## 12. Limits and numbers

| Limit | Value | Where to change it |
|---|---|---|
| Code size | 50,000 characters | `execution.validation.js` |
| Time limit (compile + run) | 10 s (python, js), 15 s (java, c, cpp) | `execution.languages.js` |
| In-container backstop | time limit + 2 s | `buildCommand()` |
| Memory | 256 MB, no swap | `dockerArgs()` |
| CPU | 0.5 core per container | `dockerArgs()` |
| Processes | 50 | `dockerArgs()` |
| `/tmp` size | 64 MB | `dockerArgs()` |
| Output (stdout + stderr) | 1 MB | `MAX_OUTPUT_BYTES` |
| Message shown to the candidate | 5,000 characters | `MAX_MESSAGE_CHARS` |
| Concurrent containers (server-wide) | 4 | `MAX_CONCURRENT` |
| Concurrent runs per session | 1 | `exclusive()` |
| Float comparison tolerance | 1e-6 | `FLOAT_TOLERANCE` |

### Measured timings (Apple Silicon, images already pulled, 6 Two Sum tests)

| Language | Typical run |
|---|---|
| javascript | ~110 ms |
| c | ~150 ms |
| python | ~400 ms |
| cpp | ~650 ms |
| java | ~2,300 ms (mostly `javac` on half a CPU) |

---

## 13. Adding a language or a question

### Adding a language (for example Go)

1. **`execution.languages.js`**: add an entry:
   ```js
   go: {
       image: 'golang:1.23-alpine',
       filename: 'main.go',
       timeoutMs: 15_000,
       compile: 'cd /work && GOCACHE=/tmp/gocache go build -o /tmp/main main.go',
       run: '/tmp/main',
   },
   ```
   Remember that `/work` is read-only: every compiler output and cache must go to `/tmp`.
2. **`docker pull golang:1.23-alpine`** on every machine.
3. **Language enums**: add `'go'` to `startSessionSchema` in `sessions.validation.js` and to `language` in `sessions.model.js`.
4. **Questions**: add `canonicalSkeleton.go`, `functionName.go` and `testHarness.go` to the question schema's `perLanguage` and to every question in `scripts/data/questions.json`, then reseed.
5. **Test**: a correct solution passes every test, and a syntax error gives `compile_error`.

### Adding a question

Questions are not written into `questions.json` by hand. They are defined in [`scripts/questions/bank.js`](../scripts/questions/bank.js) and built:

```
npm run build:questions   # needs Docker; writes scripts/data/questions.json
npm run seed:questions    # upserts into Mongo by title
```

A bank entry has the statement, hints, edge cases, a typed signature, tests and reference solutions:

```js
signature: { fn: 'twoSum', params: [['nums', 'int[]'], ['target', 'int']], returns: 'int[]' },
orderInsensitive: true,          // only when any order of the output is accepted
publicTests: [{ input: { nums: [2, 7, 11, 15], target: 9 }, output: [0, 1] }],
hiddenTests: [{ input: { ... } }],  // output optional: computed by reference.python
reference: { python: '...', javascript: '...' },
```

- **Types:** `int`, `bool`, `double` (return only), `string`, `int[]`, `int[][]`, `string[]` (param only). C follows the usual judge conventions (`int* nums, int numsSize`, `int* returnSize`, `int** returnColumnSizes`).
- **Skeletons and harnesses for all 5 languages are generated** from the signature ([`scripts/questions/harness/`](../scripts/questions/harness)). Java, C and C++ share one small JSON reader each, and every harness prints its results once at the end, so the candidate's own prints never corrupt them.
- **The build refuses to write anything unless:**
  - every expected output comes from `reference.python`, and any hand-pinned output agrees with it
  - `reference.javascript`, an independent second solution, passes every test
  - the Java/C/C++ solutions in `typeCoverage.js` pass, which proves every type converts correctly in every language
  - every skeleton compiles and runs in all 5 languages
- A `check(input, output)` hook can add extra validation, for example Minimum Window Substring checks that its small tests have exactly one shortest window.
- Large hidden inputs come from a seeded random generator, so a rebuild produces the same tests.

---

## 14. Known limitations

| Limitation | Effect | Fix when needed |
|---|---|---|
| **Only the top level is sorted** | `[[1,2]]` does not match `[[2,1]]` (matters for problems like 3Sum) | Sort recursively for such questions |
| **Concurrency limit lives in this process** | Fine on one server. Several server instances would each allow 4. | Move to a job queue (BullMQ on the existing Redis) |
| **No rate limit on runs** | A user can keep their session's single run slot busy constantly | Add a per-user rate limit (for example 10 runs per minute) |
| **A program can exit with 213 on purpose** | It shows as "compile error", but only on the candidate's own result | Not worth fixing |
| **If grading crashes on submit** | The session ends `submitted` without `finalResults` | Retry once, or allow a resubmit |
| **gcc:14 is 2.1 GB** | Slow first pull, uses disk | A custom Alpine image with `build-base` (~200 MB) |
| **Docker shares the host kernel** | A kernel exploit could escape | gVisor, or a separate sandbox machine |

---

## 15. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Every run returns "Something went wrong", and the log shows `spawn docker ENOENT` | Node can't find the `docker` binary | Start the server from a terminal with `~/.docker/bin` on PATH, or add it to PATH for the process |
| Every run returns "Something went wrong", and the log shows `docker run failed: failed to connect to the docker API` | Docker Desktop isn't running | Start Docker Desktop. Check with `docker info`. |
| Log shows `docker run failed: ... Unable to find image` | Image not pulled (and no network to pull it) | `docker pull <image>` (see §3) |
| The first run of a language takes a minute or more | The image is being downloaded | Pre-pull all images |
| Log shows `question <id> has no <lang> harness` | The question is missing `testHarness[lang]` | Add the harness to `questions.json` and reseed |
| A correct solution fails every test | Harness and skeleton disagree: function name, input keys, or the output format | Run the harness by hand (below) and compare |
| A Python run is `compile_error` with `passimport` in the message | Code and harness were joined without `'\n'` | Already handled in `runTests`. Check any new code path that joins them. |
| Java: `class Main is public, should be declared in a file named Main.java` | Wrong `filename` | Must be `Main.java` |
| Runs pile up and the server slows down | More than 4 runs at once are queued | Expected under load. Raise `MAX_CONCURRENT` only if the server has the cores for it (0.5 core each). |
| `docker ps` shows `cognify-*` containers that never go away | Should not happen (the in-container `timeout` is the backstop) | `docker rm -f $(docker ps -aq --filter name=cognify-)` and report it |

### Running a harness by hand

To debug a harness, reproduce exactly what the sandbox does:

```bash
mkdir -p /tmp/try && cd /tmp/try
# main.py = solution + '\n' + harness
cat solution.py harness.py > main.py
echo '[{"nums":[2,7,11,15],"target":9}]' | \
  docker run --rm -i --network=none --memory=256m --cpus=0.5 --pids-limit=50 \
    --read-only --tmpfs /tmp:rw,exec,size=64m --user 65534:65534 \
    --cap-drop ALL --security-opt no-new-privileges \
    -v "$PWD:/work:ro" python:3.12-alpine python3 /work/main.py
```

The last line printed must be the JSON results array.

### Calling the runner from Node

```bash
cd server
node --input-type=module -e "
import { runTests, buildTestCases } from './src/modules/execution/execution.testRunner.js';
import { createRequire } from 'module';
const q = createRequire(import.meta.url)('./scripts/data/questions.json')[0];
const r = await runTests({ language: 'python', code: q.canonicalSkeleton.python, harness: q.testHarness.python, tests: buildTestCases(q, { includeHidden: true }) });
console.log(JSON.stringify(r, null, 2));
"
```
