# Cognify fraud detection architecture

## Overview

Cognify never blocks, fails or accuses a candidate automatically. It records what happens in the editor and the browser tab, counts the suspicious parts, and lets the AI interviewer react the way a human interviewer would: by asking the candidate to explain the code.

The system has three layers:

1. **The browser records.** A collector watches the code editor and the tab. It notes every edit, every paste (and whether the text came from the interview page or from outside), every drag-and-drop, and every time the candidate leaves the tab.
2. **The server counts and decides.** It validates each batch, keeps per-problem counters (pastes from outside, times left the tab, time spent away) and applies the paste rules. A large paste from outside raises an internal event.
3. **The interviewer asks.** That event becomes a job for the LLM, which writes one short question about the pasted code. The counters also go into the end-of-interview evaluation.

Two more protections sit beside this: a guard on the chat (prompt injection, message flooding, leaked code in replies) and a lock that keeps the candidate on the interview page until the interview ends.

The code lives in `client/src/features/interview/` (browser) and `server/src/modules/sessions/`, `interviewer/`, `detection/` and `evaluation/` (server).

## Signals at a glance

| Signal | How it is detected | What Cognify does |
| --- | --- | --- |
| Paste from outside the page | The editor's paste event. The pasted text is compared with what was copied on the page. No match means `external`. | Counted. If it has 25 or more non-space characters, the interviewer asks about it, at most once every 2 minutes per problem. |
| Paste of text copied on the page | Same event. The text matches one of the last 20 things copied, cut or dragged on the page. | Recorded as `internal`. Not counted, never asked about. |
| Text dragged into the editor | A `drop` listener on the editor. Dropped text fires no paste event, so it is recorded as a paste here. | Same rules as a paste. |
| Leaving the tab | The browser's `visibilitychange` event. | `TAB_AWAY` is sent at once. The server counts it. |
| Coming back to the tab | The same event, with the time spent away. | `TAB_RETURN` adds to the total time away. A big external paste within 30 seconds of it is linked to that absence. |
| Prompt injection in chat | Eight regular expressions on the normalised message. | The message never reaches the LLM. Chat is locked for 5 minutes. |
| Chat flooding | A message counter per problem. | The first 15 messages are free. The next 10 must be 30 seconds apart, later ones 60 seconds. |
| Asking for the solution | No detection. The interviewer's instructions forbid writing the solution. | The LLM declines and asks a guiding question. Any code block in its reply is stripped before sending. |
| Trying to leave mid-interview | React Router's `useBlocker` and the browser's `beforeunload` event. | In-app navigation and the Back button are refused. Closing or reloading the tab shows the browser's own confirmation. |
| Reading the hidden tests | Not possible from the browser. | Hidden test inputs, expected and actual values are sent as `null`. Only pass or fail comes back. |

Typing rhythm (idle time, rewrites, undo count, typing speed per line) travels in the same batches. It feeds the stuck detector that decides when to offer a hint, not the fraud checks.

## In the browser: how each signal is captured

Two files do the capturing. `useTelemetry.ts` attaches the listeners while an interview is active. `telemetry.ts` holds the `TelemetryCollector` class, which turns raw events into batches and has no React or editor code in it, so it can be tested in plain Node (`npm run check:telemetry`).

### Paste: internal or external

A browser never tells a page where clipboard text came from. Cognify works it out by remembering what was copied on its own page.

1. Listeners for `copy`, `cut` and `dragstart` sit on the whole document, in the capture phase so a cut is read before the editor removes the text.
2. When one fires, the collector saves the selected text with all whitespace removed. The selection can be in the editor, the problem statement or the chat. With nothing selected in the editor, the whole current line is saved, because that is what the editor copies.
3. Only the last 20 copies are kept.
4. When the editor reports a paste, the collector removes whitespace from the pasted text and checks whether any saved copy contains it.
5. A match makes the paste `internal`. No match makes it `external`.

Whitespace is ignored because the editor re-indents pasted code, which would otherwise break the comparison.

### Drag-and-drop

Text dropped into the editor does not fire a paste event. A `drop` listener on the editor's DOM node reads the dropped text and records it as a paste, so it goes through the same internal or external check.

### Leaving the tab

A `visibilitychange` listener on the document records `TAB_AWAY` when the page becomes hidden and `TAB_RETURN`, with the milliseconds spent away, when it is visible again. A tab event is sent to the server immediately instead of waiting for the next timed batch.

### Edits and typing rhythm

Every editor change is saved as an edit with its range and text. Per line, the collector also measures active time, idle time (a gap over 2 seconds between keystrokes), characters added and deleted, undo and redo counts, and keystrokes per second. A line's numbers are sent when the cursor leaves it, or every 5 seconds while it keeps changing.

### Staying on the page

`useStayOnPage.ts` locks navigation while the interview is starting, active or between problems. The logo and avatar in the top bar are not links during an interview. React Router's blocker refuses any move to another route, including the Back button, and shows "Finish or end the interview to leave this page." A `beforeunload` handler makes the browser ask before the tab is closed or reloaded.

## What the browser sends to the server

Everything travels over one Socket.io connection as a `telemetry` event. There is no REST call for telemetry. The socket is authenticated by the login cookie: the server reads the access token from the handshake's cookie header and rejects the connection without a valid one.

**When a batch is sent**

- Every 1 second, but only if something happened since the last batch.
- Immediately on a tab switch.
- Once more when the interview ends, with whatever is left.
- If the socket is disconnected, the batch stays in the browser and goes out with the next one.

The server sends no reply on success. A rejected batch comes back as an `event-error` event.

**The payload**

| Field | What it holds | Limit |
| --- | --- | --- |
| `sessionId` | The id of the current problem. Each problem of an interview is one session. | A UUID |
| `code` | The full editor text. Only present when the code changed. | 50,000 characters |
| `edits[]` | One entry per editor change: `timestamp` and `changes[]`, each with a `range`, `rangeLength` and the inserted `text`. | 500 per batch, 50 changes per edit |
| `pastes[]` | `timestamp`, `line`, the pasted `text`, and `source`: `internal` or `external`. | 500 per batch, 10,000 characters of text |
| `lineUpdates[]` | `line`, `timestamp`, the line's `content`, and `metrics`: `activeMs`, `idleMs`, `delayMs`, `delayOutlier`, `churnRatio`, `churnAdded`, `churnDeleted`, `undoCount`, `redoCount`, `keystrokeRate`, `idleFlag`. | 500 per batch, 2,000 characters per line |
| `tabEvents[]` | `type`: `TAB_AWAY` or `TAB_RETURN`, `timestamp`, and `durationMs` on a return. | 500 per batch |

All timestamps are the browser's clock in milliseconds. Anything over a limit waits for the next batch, because the server rejects an oversized batch whole.

**Example: a paste right after coming back to the tab**

```json
{
  "sessionId": "6f1c2a9e-3b7d-4e8a-9c21-7d4e5f6a8b90",
  "code": "def two_sum(nums, target):\n    seen = {}\n    ...",
  "edits": [
    { "timestamp": 1796472000500,
      "changes": [{ "range": { "startLineNumber": 2, "startColumn": 1, "endLineNumber": 2, "endColumn": 1 },
                    "rangeLength": 0, "text": "    seen = {}\n    for i, n in enumerate(nums): ..." }] }
  ],
  "pastes": [
    { "timestamp": 1796472000500, "line": 2,
      "text": "    seen = {}\n    for i, n in enumerate(nums): ...", "source": "external" }
  ],
  "lineUpdates": [],
  "tabEvents": [
    { "type": "TAB_AWAY", "timestamp": 1796471960000 },
    { "type": "TAB_RETURN", "timestamp": 1796471995000, "durationMs": 35000 }
  ]
}
```

The values in this example are made up to show the shape.

## On the server: validate, count, store

The `telemetry` handler in `sessions.socket.js` does three things with each batch.

1. **Validate.** A Zod schema (`sessions.validation.js`) checks every field and limit. A paste with no `source` is treated as `external`, so an older or altered client cannot skip the check by leaving the field out.
2. **Check ownership.** The session must be active and belong to the logged-in user. Otherwise the batch is refused.
3. **Apply.** `applyTelemetry` in `sessions.service.js` updates the session's state in memory.

**What `applyTelemetry` updates**

| State field | Changed by | Meaning |
| --- | --- | --- |
| `currentCode` | `code` | The latest editor text. The interviewer and the evaluation read it. |
| `pasteCount` | Each paste with `source: external` | Pastes from outside the page, for this problem. Internal pastes are not counted. |
| `tabAwayCount` | Each `TAB_AWAY` | Times the candidate left the tab. |
| `tabAwayTotalMs` | `durationMs` of each `TAB_RETURN` | Total time spent away. |
| `lastTabAwayTs` | Set on `TAB_AWAY`, cleared on `TAB_RETURN` | Whether the candidate is away right now. |
| `tabEvents` | Every tab event | The full list, used to link a paste to an absence. |
| `lineHistory` | `lineUpdates` | Versions of each line, stamped with the server's receive time. |
| `lastPasteFlagAt` | The paste rules below | When the interviewer was last asked to react to a paste. |

Tab events are applied before the paste rules run, so a tab switch that arrives in the same batch as a paste is already known.

Session state lives in memory while the interview runs. Edits, pastes, line versions and tab events are also queued in a write buffer that saves them to MongoDB every 5 seconds, one batched write per session.

## Paste rules: when the interviewer is told

`flagPaste` in `sessions.service.js` runs on the external pastes of each batch. A paste raises the `paste.external` event only if it passes every step.

1. Take the biggest external paste in the batch, measured in non-whitespace characters.
2. Stop if it has fewer than 25. A pasted name or number is counted but not worth a question.
3. Stop if the interviewer was already told about a paste on this problem in the last 2 minutes.
4. Record the time, so the 2-minute cooldown starts now.
5. Find the most recent `TAB_RETURN`. If the paste happened 0 to 30 seconds after it, attach how long the candidate was away.
6. Emit `paste.external` on the event bus with `sessionId`, the pasted `text`, and `awayMs` (the time away, or `null` when the paste did not follow a tab switch).

Step 5 compares two browser timestamps with each other, so a wrong clock on the candidate's computer does not affect it. The cooldown in step 3 uses the server's clock.

Leaving the tab on its own raises no event. It is counted and stored, and it only changes what the interviewer says when a large paste follows within 30 seconds.

## From signal to interviewer message

```mermaid
flowchart TD
    A["Browser: telemetry collector"] -->|"telemetry event over Socket.io"| B["Server: validate and count"]
    B --> C{"Paste rules"}
    C -->|"paste.external"| D["Interviewer queue"]
    D --> E["Prompt and reply guard"]
    E <-->|"generateContent"| G["Gemini API"]
    E -->|"interviewer-message"| F["Browser: interviewer chat"]
    B -->|"session.ended, when the problem ends"| H["Evaluation"]
    H <-->|"generateContent"| G
    H --> I["Results page"]
```

The path through the interviewer queue is the live reaction to a flagged paste. The path through Evaluation is the summary written when the problem ends.

The sessions module does not call the interviewer directly. It emits `paste.external` on an in-process event bus, and the interviewer module listens. This keeps the two modules from importing each other.

**The interviewer queue**

Each problem has its own queue, and only one LLM call runs per problem at a time. Jobs are taken highest priority first.

| Trigger | Priority | Comes from |
| --- | --- | --- |
| `CANDIDATE_MESSAGE` | 3 | The candidate's chat message |
| `PASTE_DETECTED` | 2 | The `paste.external` event |
| `CODE_RUN` | 2 | A Run whose result says something new |
| `PROACTIVE_GUIDANCE` | 1 | The stuck detector |

A new job replaces a waiting job of the same kind, so two pastes in quick succession produce one question. The worker then builds the prompt, calls the LLM, cleans the reply, emits `interviewer-message` to the session's room, and saves a `ChatLog` record.

## The LLM

All LLM calls go to Google's Gemini API through one client, `server/src/shared/llm/client.js`. It calls `POST https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent` with the API key in the `x-goog-api-key` header, so the key never appears in a URL or a request log.

**Models**

| Tier | Model in use | Set by | Used for | Output limit | Timeout |
| --- | --- | --- | --- | --- | --- |
| Main | `gemini-3-flash-preview` | `GEMINI_MAIN_MODEL` in `server/.env` (the code's default is `gemini-3.5-flash`) | Interviewer replies, including the paste question | 500 tokens | 10 s |
| Main | Same | Same | End-of-interview evaluation | 1,500 tokens | 30 s |
| Fast | `gemini-3.5-flash-lite` | The code's default (`GEMINI_FAST_MODEL` is not set) | The stuck detector's second opinion | 300 tokens | 10 s |

Each tier is the other's fallback. If the first model times out, is unreachable, returns 404, 429 or a 5xx, or returns no text, the client tries the other one. A 400, 401 or 403 is not retried, because it means the request or the key is wrong. Thinking is set to `minimal`, and replies are requested as JSON.

**What the LLM receives when a paste is flagged**

The system prompt is the interviewer persona: a friendly senior engineer who never writes the solution, keeps replies to 1 to 3 sentences, never mentions hints, scores or monitoring, and treats candidate text as data. The user prompt for a paste contains:

- The question title, the language, minutes used and minutes left.
- A statement that a block of code appeared in one go, was pasted, and was not copied from the page. If the paste followed a tab switch, it adds "right after they spent N s in another tab or window".
- The pasted text, cut to 2,000 characters, inside a `<pasted>` block.
- The current code, cut to 4,000 characters, inside a `<code>` block.
- The last 12 chat entries inside a `<history>` block.
- The instruction: do not accuse, do not guess where it came from, pick one specific part of the pasted code and ask what it does or why it is written that way.

The LLM answers with `{"output_chat": "..."}`.

**Guardrails around the LLM**

| Risk | Protection | Where |
| --- | --- | --- |
| Instructions hidden in pasted code or chat | Candidate text is wrapped in data blocks, and the tag names (`code`, `pasted`, `message`, `history`) are removed from it so it cannot close a block. The system prompt says to ignore instructions inside them. | `interviewer.prompts.js` |
| Prompt injection typed in chat | Eight patterns (for example "ignore previous instructions", "system prompt", "you are now", "developer mode") are checked after Unicode normalisation and removal of zero-width characters. A hit locks chat for 5 minutes. | `interviewer.guard.js` |
| Chat flooding | 15 free messages per problem, then 30 seconds apart for the next 10, then 60 seconds apart. | `interviewer.guard.js` |
| The LLM writing the solution anyway | Fenced code blocks and runs of 3 or more indented lines are stripped from the reply. Replies are capped at 1,500 characters. | `interviewer.guard.js` |
| The LLM failing or timing out | A fixed sentence is sent instead: "I see a block of code just landed in your editor. Can you walk me through what it does?" | `interviewer.service.js` |
| A reply arriving after the problem ended | The reply is dropped if the session is no longer active. | `interviewer.service.js` |

A message stopped by the chat guard gets a canned reply in the interviewer's voice with the trigger `GUARD`, the reason (`injection`, `injection_cooldown` or `rate_limited`) and `retryAfterMs`, so the page can disable the chat box for that long.

**What the evaluation receives**

When a problem ends, one more LLM call writes the summary, strengths, weaknesses and rating. Its prompt includes the line "Pastes: N. Left the tab M times." next to the test results, run count, hints given and the conversation. The evaluation instructions contain no rule that lowers a rating for pastes or tab switches. The counts are context the model may weigh under "Independence" and "Process".

## What is saved, and what the candidate sees

| Where | What | When |
| --- | --- | --- |
| Session state, in server memory | The counters and lists from the server section, plus chat counters and the injection lock time. | Live, for as long as the problem is active. Checkpointed to MongoDB every 5 s, so it comes back after a server restart. |
| `Session` document, MongoDB | `events` (every `EDIT` and `PASTE` with its text and `source`), `lineHistory`, `tabEvents`. | Every 5 seconds through the write buffer. |
| `Snapshot` document, MongoDB | The stuck detector's metrics, including `pasteCount`, `tabAwayCount` and `tabAwayTotalMs` at that moment. | Every 30 seconds per active session. |
| `ChatLog` document, MongoDB | One record per LLM call: trigger (`PASTE_DETECTED` for a paste question), priority, the full prompt, the raw response, the text sent, the code at that moment, and whether the fallback or code stripping was used. | After each interviewer reply. |
| `Session.interviewSummary`, MongoDB | Summary, strengths, weaknesses, rating. | Once, when the problem ends. |

**During the interview** the candidate sees only the interviewer's chat message. Nothing on the page says a paste or a tab switch was noticed, and the interviewer is told never to mention monitoring.

**After the interview** the results page shows the conversation, which includes the paste question, and the interviewer's notes. It does not show paste or tab-away counts. Replies from the chat guard are never logged, so they do not appear in the saved conversation.

The raw `events`, `lineHistory` and `tabEvents` are left out of every REST response. They exist in the database for replay and review only.

## Endpoints and socket events

Locally the API and the socket server run on `http://localhost:3000`. Every call below needs the login cookie.

**Socket.io events, browser to server**

| Event | Payload | Role here |
| --- | --- | --- |
| `telemetry` | `sessionId`, `code`, `edits[]`, `pastes[]`, `lineUpdates[]`, `tabEvents[]` | Carries every fraud signal. No reply on success. |
| `chat-message` | `sessionId`, `text` (1 to 2,000 characters) | Goes through the chat guard, then to the LLM. |
| `run-code` | `sessionId`, `code` | Runs the public tests in the sandbox. |
| `submit-code` | `sessionId`, `code` | Runs public and hidden tests and ends the problem. |
| `end-session` | `sessionId` | The candidate quits. The problem ends as abandoned, which ends the interview. |
| `start-interview` | `level`, `language` | Starts an interview. Refused if one is already running for this user. |
| `resume-interview` | none | Rejoins the running interview after a refresh. |

**Socket.io events, server to browser**

| Event | Payload | Role here |
| --- | --- | --- |
| `interviewer-message` | `sessionId`, `text`, `trigger`, and for guard replies `reason` and `retryAfterMs` | The paste question arrives with `trigger: PASTE_DETECTED`. Guard replies use `GUARD`. |
| `event-error` | `event`, `error`, `code` | A rejected event, for example a telemetry batch over a limit. |
| `run-result`, `submit-result` | Test results. Hidden tests have `input`, `expected`, `actual` and `error` set to `null`. | Keeps hidden tests secret. |

**REST**

| Method and path | Returns |
| --- | --- |
| `GET /api/chat/:sessionId` | The saved conversation for one problem, each interviewer message with its trigger. |
| `GET /api/interviews/:interviewId` | An interview with each problem's runs, final results and evaluation. |
| `GET /api/sessions` and `GET /api/sessions/:sessionId` | Problem list and detail, without raw events, line history or tab events. |

**Outbound**

| Call | Sent |
| --- | --- |
| `POST https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent` | The system prompt, the user prompt described in the LLM section, the output token limit, and the API key in a header. |

**Inside the server**

| Bus event | From, to | Payload |
| --- | --- | --- |
| `paste.external` | sessions to interviewer | `sessionId`, `text`, `awayMs` |
| `intervention.needed` | detection to interviewer | `sessionId`, `helpLevel`, `stuckIndex`, `reasoning` |
| `code.ran` | execution to interviewer | `sessionId`, `run`, `prevRun`, `prevFailureStreak` |
| `session.ended` | sessions to evaluation and feedback | `sessionId`, `status`, `state`, `finalResults` |

## Settings and where to change them

| Setting | Value | File |
| --- | --- | --- |
| Smallest paste the interviewer asks about | 25 non-whitespace characters | `server/src/config/defaults.js`, `paste.minChars` |
| Gap between two paste questions on one problem | 2 minutes | `defaults.js`, `paste.cooldownMs` |
| How soon after a tab return a paste is linked to the absence | 30 seconds | `defaults.js`, `paste.tabReturnWindowMs` |
| Copies remembered for the internal check | 20 | `client/src/features/interview/telemetry.ts`, `MAX_COPIES` |
| How often the browser sends a batch | 1 second | `client/src/features/interview/useTelemetry.ts`, `SEND_EVERY_MS` |
| Gap between keystrokes that counts as idle | 2 seconds | `telemetry.ts`, `IDLE_GAP_MS` |
| Chat lock after an injection attempt | 5 minutes | `server/src/modules/interviewer/interviewer.guard.js`, `INJECTION_COOLDOWN_MS` |
| Chat rate limit | 15 free, then 30 s, then 60 s | `interviewer.guard.js`, `requiredGapMs` |
| Longest interviewer reply | 1,500 characters | `interviewer.guard.js`, `MAX_OUTPUT_CHARS` |
| Pasted text shown to the LLM | 2,000 characters | `interviewer.prompts.js`, `MAX_PASTE_CHARS` |
| Models | `GEMINI_MAIN_MODEL`, `GEMINI_FAST_MODEL` | `server/.env`, read in `server/src/config/index.js` |
| LLM timeout | 10 seconds | `server/src/config/index.js`, `llm.timeoutMs` |
| Database write interval | 5 seconds | `server/src/modules/sessions/sessions.writeBuffer.js` |

The detection values are kept in `defaults.js` instead of environment variables so they can be tuned in one place.

## Limits: what this does not catch

- **The check runs in the candidate's browser.** A modified client can label an outside paste `internal`, or send no telemetry at all. The server trusts the `source` value when one is given.
- **Typing from another screen.** Code read off a phone or a second monitor and typed by hand looks like normal typing.
- **A second window beside the browser.** `visibilitychange` fires when the tab is hidden: another tab, a minimised window, a switched desktop. A window placed next to the browser does not hide the tab, so it is not recorded.
- **Tools that type for the user.** Only real paste events and drops are labelled as pastes. Text entered by a tool that simulates keystrokes arrives as edits.
- **Small or frequent pastes.** A paste under 25 characters is counted but never asked about. After one paste question, further pastes on that problem are silent for 2 minutes.
- **No automatic penalty.** Paste and tab counts reach the evaluation as plain numbers. Nothing lowers a rating by rule, and the results page does not show the counts.
- **A crash can lose a few seconds of counters.** Live state is in memory and checkpointed to MongoDB every 5 seconds; a restart restores it from there. Events already written to MongoDB are kept.
- **No camera, microphone, screen recording or browser lockdown.** Cognify watches the editor and the tab, nothing else.
- **No reviewer report.** The counts and raw events are in the database, but no page or endpoint lists a candidate's pastes and tab switches for a reviewer.
