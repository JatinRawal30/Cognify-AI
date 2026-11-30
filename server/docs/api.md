# Cognify API Reference

Everything a client needs to talk to the Cognify server: every REST endpoint, every Socket.io event, every payload, field, rule, error code and the order things happen in.

> Written against the code in `server/src` as of PR #13. When the code and this document disagree, the code wins. Please fix the document.

---

## Contents

1. [Overview](#1-overview)
2. [Authentication](#2-authentication)
3. [Errors](#3-errors)
4. [REST API](#4-rest-api)
   - [Health](#41-health)
   - [Auth](#42-auth)
   - [Questions](#43-questions)
   - [Sessions (history and results)](#44-sessions)
   - [Chat transcript](#45-chat-transcript)
5. [Socket.io API](#5-socketio-api)
   - [Connecting](#51-connecting)
   - [Event index](#52-event-index)
   - [Client → server events](#53-client--server-events)
   - [Server → client events](#54-server--client-events)
6. [Data shapes](#6-data-shapes)
7. [Telemetry guide](#7-telemetry-guide)
8. [Flows, step by step](#8-flows-step-by-step)
9. [Limits and timings](#9-limits-and-timings)
10. [Error code reference](#10-error-code-reference)
11. [Gotchas](#11-gotchas)

---

## 1. Overview

### 1.1 Two transports

| Transport | Used for | Base |
|---|---|---|
| **REST (HTTP + JSON)** | Account, question catalogue, interview history, results | `http://localhost:3000` (dev), `https://api.<your-domain>` (prod) |
| **Socket.io** | Everything that happens *during* an interview: start, editor telemetry, run, submit, chat, timer, end | Same host and port as REST |

Both use the same login cookies. There are no API keys and no `Authorization` header.

### 1.2 Conventions

| Thing | Format |
|---|---|
| Bodies | JSON, `Content-Type: application/json`, max **1 MB** |
| `sessionId` | UUID v4 string, e.g. `"3f2b8c1e-9a4d-4e57-b0c1-2d6f8e9a7b10"` |
| `questionId`, user `id`, `_id` | MongoDB ObjectId as a 24-character hex string, e.g. `"6740f1c2a9e3b5d7f8c01234"` |
| Times from the server (`startTime`, `endTime`, `timestamp` on runs) | Epoch **milliseconds** (number) |
| Durations (`timeLimit`, `remainingMs`, `retryAfterMs`, `durationMs`) | Milliseconds (number) |
| `createdAt`, `updatedAt`, `generatedAt`, `at` | ISO 8601 date strings |
| Languages | `"python"`, `"javascript"`, `"java"`, `"c"`, `"cpp"` |
| Difficulty | `"easy"`, `"medium"`, `"hard"` |
| Unknown fields in a request | Silently removed (never an error) |

### 1.3 The life of an interview, in one picture

```
 REST                                  SOCKET
 ────                                  ──────
 POST /api/auth/login  ──► cookies
 GET  /api/questions   ──► pick one
                                       connect (cookie sent automatically)
                                       emit start-session ───────────► session-created
                                                                       timer-sync (every 10 s)
                                       emit telemetry (every ~0.5-2 s, no reply)
                                       emit chat-message ────────────► interviewer-message (later)
                                       emit run-code ────────────────► run-result
                                                                       interviewer-message (sometimes)
                                                                       interviewer-message (proactive hint, any time)
                                       emit submit-code ─────────────► submit-result
                                                                       session-ended {status:'submitted'}
 GET /api/sessions/:id  ──► result page (poll until interviewSummary.generatedAt appears)
 GET /api/chat/:id      ──► conversation
```

---

## 2. Authentication

### 2.1 Cookies, not headers

Login and register set two **httpOnly** cookies. The browser stores and sends them; JavaScript can never read them, which protects them from XSS.

| Cookie | Contains | Lifetime | Sent to | Flags |
|---|---|---|---|---|
| `accessToken` | JWT `{ sub: userId, role }` | **15 minutes** | every path (`/`) | `HttpOnly`, `SameSite=Lax`, `Secure` in production |
| `refreshToken` | JWT with a one-time id | **7 days** | only `/api/auth/*` | `HttpOnly`, `SameSite=Lax`, `Secure` in production |

**Every request must include credentials:**

```js
// fetch
fetch(`${API}/api/auth/me`, { credentials: 'include' });

// axios
axios.create({ baseURL: API, withCredentials: true });

// socket.io-client
io(API, { withCredentials: true });
```

**CORS:** the server only accepts the origin in its `CORS_ORIGIN` setting (default `http://localhost:5173`, the Vite dev server). The frontend must be served from exactly that origin.

**Same site required:** because the cookies are `SameSite=Lax`, the frontend and API must be on the **same site**, e.g. `app.example.com` + `api.example.com`, or both on `localhost` in development. A frontend on `something.vercel.app` talking to an API on another domain will not receive or send the cookies.

### 2.2 Token lifecycle

```
login / register ──► accessToken (15 min) + refreshToken (7 days)
        │
        ▼
   any request ──► 401 TOKEN_EXPIRED ──► POST /api/auth/refresh ──► new pair ──► retry the request
                                               │
                                               └─► 401 REFRESH_* ──► go to the login page
```

- **Refresh rotates both tokens.** Every refresh token works **once**. Using it a second time (e.g. a stolen copy) is treated as theft: **every** session of that user is logged out (`REFRESH_REUSED`).
- **Two tabs refreshing at the same moment** can trigger this. Make sure only one refresh request is in flight at a time (share one promise), and retry other requests after it resolves.

**Recommended client wrapper:**

```js
let refreshing = null;

async function api(path, options = {}) {
  const res = await fetch(`${API}${path}`, { credentials: 'include', ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers } });
  if (res.status !== 401) return res;

  const body = await res.clone().json().catch(() => ({}));
  if (body.code !== 'TOKEN_EXPIRED') return res;          // NO_TOKEN / TOKEN_INVALID: not logged in

  refreshing ??= fetch(`${API}/api/auth/refresh`, { method: 'POST', credentials: 'include' })
    .finally(() => { refreshing = null; });
  const r = await refreshing;
  if (!r.ok) { goToLogin(); return res; }
  return fetch(`${API}${path}`, { credentials: 'include', ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers } });
}
```

### 2.3 Sockets and auth

- The socket is authenticated **once, at the handshake**, from the same `accessToken` cookie.
- A socket that is already connected **stays connected** when the access token expires 15 minutes later. Nothing breaks mid-interview.
- If the socket **reconnects** after the token expired (network drop, laptop sleep), the handshake fails with `TOKEN_EXPIRED`. Refresh, then connect again. See [5.1](#51-connecting).

### 2.4 Roles

| Role | Can |
|---|---|
| `candidate` (default for every new account) | Take interviews, see **their own** history, results and chats |
| `admin` | Everything a candidate can, plus see **every** user's history, results and chats |

There is no endpoint to become admin. Set `role: "admin"` on the user in MongoDB.

---

## 3. Errors

### 3.1 REST error body

Every error response (4xx) has the same shape:

```json
{
  "error": "Human-readable message, safe to show",
  "code": "MACHINE_READABLE_CODE",
  "details": [ { "field": "email", "message": "Enter a valid email" } ]
}
```

| Field | Always there? | Use it for |
|---|---|---|
| `error` | yes | Showing to the user |
| `code` | almost always (see exceptions below) | Branching in code. **Never branch on `error`**, its wording can change. |
| `details` | only on `VALIDATION_FAILED` (and `SESSION_ALREADY_ACTIVE` on sockets) | Showing a message next to each form field |

**5xx:** the body is always `{ "error": "Something went wrong" }` with no `code`. The real error is only in the server log.

**Exceptions without a `code`:**

| Status | When | Body |
|---|---|---|
| 400 | The body is not valid JSON | `{ "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)" }` (the JSON parser's own message) |
| 413 | The body is larger than 1 MB | `{ "error": "request entity too large" }` |
| 404 | Unknown URL | Express's default **HTML** page `Cannot GET /x`, not JSON |

### 3.2 Validation errors

All input is validated. A failure is always:

```http
HTTP/1.1 400 Bad Request
```
```json
{
  "error": "Validation failed",
  "code": "VALIDATION_FAILED",
  "details": [
    { "field": "password", "message": "Password must be at least 8 characters" },
    { "field": "password", "message": "Password must contain a number" }
  ]
}
```

- `field` is the path to the bad value. Nested paths use dots and array indexes: `edits.0.changes.3.text`.
- One field can appear more than once (one entry per broken rule).
- `field` is `""` when the whole payload is wrong (e.g. it isn't an object).
- Rules with a custom message use it (`"Enter a valid email"`). A **missing** or **wrong-type** field gets the validator's generic message, e.g. `"Invalid input: expected string, received undefined"`, so map those to your own wording per field if you show them.

### 3.3 Socket errors

Socket handlers never reply with an error on the same event. Every failure from every client event arrives on **one** event, `event-error`:

```json
{
  "event": "run-code",
  "error": "Your code is already running",
  "code": "RUN_IN_PROGRESS",
  "details": { "...": "only for some codes" }
}
```

| Field | Meaning |
|---|---|
| `event` | Which client event failed: `start-session`, `run-code`, ... Use it to route the error to the right part of the UI. |
| `error` | Message, safe to show |
| `code` | Same codes as REST (see [10](#10-error-code-reference)). **Missing** for unexpected server errors, whose `error` is then `"Something went wrong"`. |
| `details` | `[{field, message}]` for `VALIDATION_FAILED`; `{ sessionId }` for `SESSION_ALREADY_ACTIVE` |

---

## 4. REST API

Notation: 🔒 = requires login (the `accessToken` cookie). Requests without it get `401 NO_TOKEN`, with an expired one `401 TOKEN_EXPIRED`, with a broken one `401 TOKEN_INVALID`.

### 4.1 Health

#### `GET /health`

For uptime checks and load balancers. No auth, no database access.

**Response `200`**
```json
{ "status": "ok" }
```

---

### 4.2 Auth

> **Rate limit:** `register` and `login` share **one** counter: **10 requests per 15 minutes per IP address**, successful ones included. The 11th gets `429`. `refresh`, `logout`, `logout-all` and `me` are not limited.
>
> **429 response**
> ```json
> { "error": "Too many attempts, please try again in 15 minutes", "code": "RATE_LIMITED" }
> ```
> Headers on every limited route: `RateLimit-Policy` and `RateLimit` (IETF draft 8 format, shows what's left), plus `Retry-After` (seconds) on a 429.

#### `POST /api/auth/register`

Creates a candidate account and logs it in.

**Body**

| Field | Type | Rules |
|---|---|---|
| `name` | string | Trimmed. 1-100 characters. |
| `email` | string | Trimmed and **lowercased**. Valid email, max 254 characters. Must not be registered already. |
| `password` | string | At least 8 characters, at most 72 **bytes** (UTF-8), at least one letter **and** one digit. |

Anything else (e.g. `role`) is ignored. Every new account is a `candidate`.

```json
{ "name": "Ada Lovelace", "email": "Ada@Example.com", "password": "engines1843" }
```

**Response `201`** + sets both cookies
```json
{
  "user": { "id": "6740f1c2a9e3b5d7f8c01234", "name": "Ada Lovelace", "email": "ada@example.com", "role": "candidate" }
}
```

**Errors**

| Status | `code` | When |
|---|---|---|
| 400 | `VALIDATION_FAILED` | Any rule above broken (`details` per field) |
| 409 | `EMAIL_TAKEN` | `"An account with this email already exists"` |
| 429 | `RATE_LIMITED` | See the rate limit above |

**Next:** the user is logged in. Go to the question list.

---

#### `POST /api/auth/login`

**Body**

| Field | Type | Rules |
|---|---|---|
| `email` | string | Trimmed, lowercased, valid email |
| `password` | string | Not empty, at most 72 bytes |

```json
{ "email": "ada@example.com", "password": "engines1843" }
```

**Response `200`** + sets both cookies
```json
{ "user": { "id": "6740f1c2a9e3b5d7f8c01234", "name": "Ada Lovelace", "email": "ada@example.com", "role": "candidate" } }
```

**Errors**

| Status | `code` | When |
|---|---|---|
| 400 | `VALIDATION_FAILED` | Missing or malformed email or password |
| 401 | `INVALID_CREDENTIALS` | `"Invalid email or password"`. Same message whether the email exists or not (and the same response time), so accounts can't be discovered. |
| 429 | `RATE_LIMITED` | Shared limit with register |

---

#### `POST /api/auth/refresh`

Swaps the refresh cookie for a new access + refresh pair. No body.

**Response `200`** + sets both cookies (new values)
```json
{ "user": { "id": "...", "name": "...", "email": "...", "role": "candidate" } }
```

**Errors.** Every error here also **clears both cookies**: send the user to the login page.

| Status | `code` | When |
|---|---|---|
| 401 | `REFRESH_MISSING` | No refresh cookie (never logged in, or logged out) |
| 401 | `REFRESH_INVALID` | Expired (older than 7 days) or tampered with |
| 401 | `REFRESH_REUSED` | This refresh token was already used. **All sessions of this user have just been logged out**, on every device. |
| 401 | `USER_GONE` | The account was deleted |

**When to call:** after any `401 TOKEN_EXPIRED`, and once when the app starts (to find out whether the user is still logged in without showing a flash of the login page). Also after a socket `connect_error` with `TOKEN_EXPIRED`.

---

#### `POST /api/auth/logout`

Revokes the current refresh token and clears both cookies. No body. Always succeeds, even when not logged in.

**Response `204`** (no body)

---

#### 🔒 `POST /api/auth/logout-all`

Logs the user out **everywhere**: every refresh token of this user is revoked, then this browser's cookies are cleared.

**Response `204`** (no body)

> Access tokens already issued on other devices keep working until they expire (at most 15 minutes), then their refresh fails.

---

#### 🔒 `GET /api/auth/me`

Who is logged in.

**Response `200`**
```json
{ "user": { "id": "6740f1c2a9e3b5d7f8c01234", "name": "Ada Lovelace", "email": "ada@example.com", "role": "candidate" } }
```

**Errors:** `401 NO_TOKEN | TOKEN_EXPIRED | TOKEN_INVALID`, `401 USER_GONE`.

---

### 4.3 Questions

Public: no login needed.

#### `GET /api/questions`

The catalogue, sorted by `difficulty.numeric` then title (easy first).

**Response `200`**: array of [`QuestionListItem`](#questionlistitem)
```json
[
  {
    "_id": "6740f1c2a9e3b5d7f8c0aaaa",
    "title": "Valid Parentheses",
    "shortDescription": "Check whether a string of brackets is correctly opened and closed.",
    "difficulty": { "label": "easy", "numeric": 1 },
    "concepts": ["stack", "string"]
  }
]
```

There are 15 questions: 5 easy, 5 medium, 5 hard. No pagination.

---

#### `GET /api/questions/:id`

One question as the candidate sees it. **Never** includes hidden tests, harnesses or hint templates.

**Params**

| Param | Rules |
|---|---|
| `id` | 24-character ObjectId |

**Response `200`**: [`Question`](#question)

**Errors**

| Status | `code` | When |
|---|---|---|
| 400 | `INVALID_ID` | `id` is not an ObjectId |
| 404 | `QUESTION_NOT_FOUND` | No question with that id |

**When to call:** the question picker's preview, and after `session-resumed` (which only sends the `questionId`).

---

### 4.4 Sessions

History and results. These read from the database, so they work for finished interviews (and for active ones, whose live state is only on the socket).

**Visibility:** a candidate sees only their own sessions; an admin sees everyone's. Asking for someone else's session returns `404 SESSION_NOT_FOUND`, **exactly** like a missing one, so session ids can't be probed.

#### 🔒 `GET /api/sessions`

The user's interviews, newest first.

**Query**

| Param | Type | Default | Rules |
|---|---|---|---|
| `page` | integer | `1` | ≥ 1 |
| `limit` | integer | `20` | 1-50 |

```
GET /api/sessions?page=2&limit=10
```

**Response `200`**
```json
{
  "items": [
    {
      "_id": "674a...",
      "sessionId": "3f2b8c1e-9a4d-4e57-b0c1-2d6f8e9a7b10",
      "questionId": { "_id": "6740f1c2a9e3b5d7f8c0aaaa", "title": "Two Sum" },
      "language": "python",
      "difficulty": "easy",
      "status": "submitted",
      "startTime": 1763712000000,
      "endTime": 1763713380000,
      "timeLimit": 2700000,
      "candidate": { "name": "Ada Lovelace", "email": "ada@example.com" },
      "finalResults": { "publicPassed": 3, "publicTotal": 3, "hiddenPassed": 6, "hiddenTotal": 6, "allPassed": true },
      "interviewSummary": { "rating": "Pass" }
    }
  ],
  "page": 2,
  "limit": 10,
  "total": 23
}
```

| Field | Notes |
|---|---|
| `items[]` | [`SessionListItem`](#sessionlistitem). Light: no code, no runs, no summary text. |
| `total` | Number of sessions matching (all pages). Pages = `ceil(total / limit)`. |
| `questionId` | **Populated** with `{ _id, title }`, or `null` if the question was deleted since |
| `finalResults` | Only on `submitted` sessions whose grading finished |
| `interviewSummary.rating` | Missing until the evaluation is written (a few seconds after the end), and **never** for `interrupted` sessions. `interviewSummary` may be `{}`. |
| `endTime` | Missing while `status` is `active` |

**Errors:** `400 VALIDATION_FAILED` (bad `page`/`limit`), `401`.

---

#### 🔒 `GET /api/sessions/:sessionId`

The result page.

**Params**

| Param | Rules |
|---|---|
| `sessionId` | UUID |

**Response `200`**: [`SessionDetail`](#sessiondetail)
```json
{
  "_id": "674a...",
  "sessionId": "3f2b8c1e-9a4d-4e57-b0c1-2d6f8e9a7b10",
  "userId": "6740f1c2a9e3b5d7f8c01234",
  "questionId": {
    "_id": "6740f1c2a9e3b5d7f8c0aaaa",
    "title": "Two Sum",
    "fullQuestion": "Given an array of integers nums ...",
    "difficulty": { "label": "easy", "numeric": 2 }
  },
  "language": "python",
  "difficulty": "easy",
  "initialCode": "def two_sum(nums: list[int], target: int) -> list[int]:\n    # Write your solution here\n    pass\n",
  "startTime": 1763712000000,
  "endTime": 1763713380000,
  "timeLimit": 2700000,
  "status": "submitted",
  "candidate": { "name": "Ada Lovelace", "email": "ada@example.com" },
  "allSubmissions": [
    {
      "code": "def two_sum(nums, target): ...",
      "status": "ok",
      "output": "",
      "error": null,
      "testResults": [
        { "testId": "public-0", "passed": true, "input": { "nums": [2, 7, 11, 15], "target": 9 }, "expected": [0, 1], "actual": [0, 1], "error": null, "executionTime": 0 }
      ],
      "isSubmission": false,
      "timestamp": 1763712900000
    }
  ],
  "finalResults": { "publicPassed": 3, "publicTotal": 3, "hiddenPassed": 6, "hiddenTotal": 6, "allPassed": true },
  "interviewSummary": {
    "summary": "I interviewed the candidate for Two Sum ...",
    "strengths": ["Went straight to an O(n) hash map solution"],
    "weaknesses": ["Didn't mention the empty-input case"],
    "rating": "Pass",
    "generatedAt": "2026-11-21T10:23:04.512Z",
    "fallbackUsed": false
  },
  "createdAt": "2026-11-21T10:00:00.120Z",
  "updatedAt": "2026-11-21T10:23:04.530Z",
  "__v": 0
}
```

Left out on purpose: `events`, `lineHistory`, `tabEvents` (keystroke replay data, can be megabytes).

**Errors:** `400 VALIDATION_FAILED` (not a UUID), `401`, `404 SESSION_NOT_FOUND`.

**Waiting for the evaluation:** the summary is written by a background LLM call **3-30 seconds after** the session ends.

```js
async function waitForSummary(sessionId) {
  for (let i = 0; i < 20; i++) {                 // ~60 s max
    const s = await (await api(`/api/sessions/${sessionId}`)).json();
    if (s.interviewSummary?.generatedAt) return s;
    if (s.status === 'interrupted') return s;    // never evaluated, don't wait
    await new Promise((r) => setTimeout(r, 3000));
  }
  return null;                                   // show "evaluation not available"
}
```

---

### 4.5 Chat transcript

#### 🔒 `GET /api/chat/:sessionId`

The interview conversation, oldest first, for the result page. Same visibility rules as sessions.

**Response `200`**: array of [`ChatMessage`](#chatmessage)
```json
[
  { "role": "candidate", "text": "Can I assume exactly one answer?", "at": "2026-11-21T10:04:10.001Z" },
  { "role": "interviewer", "text": "Yes, exactly one. How are you thinking about the search?", "trigger": "CANDIDATE_MESSAGE", "at": "2026-11-21T10:04:10.001Z" },
  { "role": "interviewer", "text": "I see the second test returns the same index twice ...", "trigger": "CODE_RUN", "at": "2026-11-21T10:07:31.222Z" },
  { "role": "interviewer", "text": "You've rewritten that loop a few times. What are you trying to look up?", "trigger": "PROACTIVE_GUIDANCE", "at": "2026-11-21T10:12:02.770Z" }
]
```

- A candidate message and the interviewer's reply to it share the same `at` (the time of the reply).
- **Not included:** guard refusals (rate limit, injection), and messages that got no reply because the interview ended first.

**Errors:** `400 VALIDATION_FAILED`, `401`, `404 SESSION_NOT_FOUND`.

---

## 5. Socket.io API

### 5.1 Connecting

```js
import { io } from 'socket.io-client';

const socket = io(API, {
  withCredentials: true,          // send the accessToken cookie
  transports: ['websocket'],      // optional: skip long-polling
});

socket.on('connect', () => {
  // first connect: start-session. After a reconnect: rejoin-session (see 8.4)
});

socket.on('connect_error', async (err) => {
  if (err.message === 'TOKEN_EXPIRED') {
    const r = await fetch(`${API}/api/auth/refresh`, { method: 'POST', credentials: 'include' });
    if (r.ok) socket.connect();   // must reconnect by hand after an auth failure
    else goToLogin();
  } else if (err.message === 'NO_TOKEN' || err.message === 'TOKEN_INVALID') {
    goToLogin();
  }
  // anything else: network problem, socket.io retries on its own
});

socket.on('event-error', (e) => { /* see 3.3 */ });
```

**Handshake errors** (`connect_error`, read `err.message`):

| `err.message` | Meaning | Do |
|---|---|---|
| `NO_TOKEN` | No `accessToken` cookie | Log in |
| `TOKEN_EXPIRED` | Cookie present but expired | `POST /api/auth/refresh`, then `socket.connect()` |
| `TOKEN_INVALID` | Tampered or signed with another secret | Log in |
| anything else | Network or server down | Nothing: socket.io keeps retrying |

> After a **middleware** rejection (the three codes above) socket.io-client does **not** retry automatically. Call `socket.connect()` yourself after refreshing.

**Rooms.** Each interview has a room named by its `sessionId`. `start-session` and `rejoin-session` put the socket in it. Room broadcasts (`timer-sync`, `session-ended`, `interviewer-message`) reach every tab of that interview.

**Message size.** Socket.io's default limit is **1 MB per message**. A larger one disconnects the socket. The server's own caps (50,000-character code, 500 items per telemetry batch) keep you well under it.

### 5.2 Event index

**Client → server**

| Event | Payload | Direct reply | Can also cause |
|---|---|---|---|
| [`start-session`](#start-session) | `{ questionId, language }` | `session-created` | `timer-sync`, later `session-ended` |
| [`rejoin-session`](#rejoin-session) | `{ sessionId }` | `session-resumed` | |
| [`telemetry`](#telemetry) | `{ sessionId, code?, edits?, pastes?, lineUpdates?, tabEvents? }` | **none** | proactive `interviewer-message` (indirectly) |
| [`run-code`](#run-code) | `{ sessionId, code }` | `run-result` | `interviewer-message` (`CODE_RUN`) |
| [`submit-code`](#submit-code) | `{ sessionId, code }` | `submit-result` | `session-ended` (`submitted`) |
| [`chat-message`](#chat-message) | `{ sessionId, text }` | **none** (reply comes later) | `interviewer-message` |
| [`end-session`](#end-session) | `{ sessionId }` | none | `session-ended` (`abandoned`) |

Any of them can produce `event-error` instead.

**Server → client**

| Event | Sent to | When |
|---|---|---|
| [`session-created`](#session-created) | the socket that started | after `start-session` |
| [`session-resumed`](#session-resumed) | the socket that rejoined | after `rejoin-session` |
| [`timer-sync`](#timer-sync) | the session room | every 10 s while active |
| [`run-result`](#run-result) | the socket that ran | after `run-code` |
| [`submit-result`](#submit-result) | the socket that submitted | after `submit-code` |
| [`interviewer-message`](#interviewer-message) | the room (replies, comments, hints) or the socket (guard refusals) | any time during the interview |
| [`session-ended`](#session-ended) | the session room | submit, timeout, quit, server shutdown |
| [`event-error`](#event-error) | the socket whose event failed | any failed client event |

### 5.3 Client → server events

Every event below (except `start-session`) first checks that the session **exists, is active and belongs to the logged-in user**:

| Failure | `code` |
|---|---|
| `sessionId` not a UUID | `VALIDATION_FAILED` |
| No such active session (never existed, already ended, or the server restarted) | `SESSION_NOT_FOUND` |
| Session belongs to another user | `FORBIDDEN` |

---

#### `start-session`

Starts a new interview: creates the session, starts the clock, returns the question and starter code.

**Payload**

| Field | Type | Rules |
|---|---|---|
| `questionId` | string | ObjectId of a question |
| `language` | string | One of the 5 languages. **Fixed for the whole interview.** |

```js
socket.emit('start-session', { questionId: '6740f1c2a9e3b5d7f8c0aaaa', language: 'python' });
```

**What the server does**
1. Validates, loads the user and the question.
2. Refuses if this user already has an active interview.
3. Creates the session in memory and in MongoDB (with a snapshot of the user's name and email).
4. Starts the timer (45 minutes by default) and joins the socket to the room.
5. Emits `session-created` to **this socket only**.

**Reply:** [`session-created`](#session-created)

**Errors** (`event-error` with `event: "start-session"`)

| `code` | When | Do |
|---|---|---|
| `VALIDATION_FAILED` | Missing `questionId` or an unknown `language` | Fix the request |
| `INVALID_ID` | `questionId` is not an ObjectId | Fix the request |
| `QUESTION_NOT_FOUND` | No such question | Back to the question list |
| `LANGUAGE_UNSUPPORTED` | The question has no starter code for this language | Pick another language (all 15 seeded questions support all 5) |
| `USER_GONE` | The account was deleted | Log out |
| `SESSION_ALREADY_ACTIVE` | The user already has an interview running. `details: { sessionId }` is the running one. | Offer "Resume your interview": `rejoin-session` with `details.sessionId` |

**Next:** show the editor with `initialCode`, start sending telemetry.

---

#### `rejoin-session`

Re-attaches a socket to an interview that is still running: after a page refresh, a reconnect, or opening a second tab.

**Payload**

| Field | Type | Rules |
|---|---|---|
| `sessionId` | string | UUID |

**What the server does:** joins this socket to the room and replies with the current state. The clock was never paused; it kept running while disconnected.

**Reply:** [`session-resumed`](#session-resumed)

**Errors:** `VALIDATION_FAILED`, `SESSION_NOT_FOUND` (it ended while you were away, **or the server restarted**: in-memory sessions don't survive a restart), `FORBIDDEN`.

**Next:** fetch the question (`GET /api/questions/:questionId`), restore the editor with `currentCode`, restart the countdown from `remainingMs`. On `SESSION_NOT_FOUND`, check `GET /api/sessions/:sessionId` for how it ended.

---

#### `telemetry`

The editor's activity stream: what detection uses to notice when a candidate is stuck. **Fire and forget**: there is no reply on success, only `event-error` on failure.

Send a batch every **0.5-2 seconds** while the candidate types, plus once on tab switches. See the [Telemetry guide](#7-telemetry-guide) for how to compute each field.

**Payload**

| Field | Type | Required | Rules |
|---|---|---|---|
| `sessionId` | string | yes | UUID |
| `code` | string | no | The **whole** current editor content. Max 50,000 characters. Send it whenever it changed. |
| `edits` | [`Edit`](#edit)`[]` | no (default `[]`) | Max 500 per batch |
| `pastes` | [`Paste`](#paste)`[]` | no (default `[]`) | Max 500 per batch |
| `lineUpdates` | [`LineUpdate`](#lineupdate)`[]` | no (default `[]`) | Max 500 per batch |
| `tabEvents` | [`TabEvent`](#tabevent)`[]` | no (default `[]`) | Max 500 per batch |

```js
socket.emit('telemetry', {
  sessionId,
  code: editor.getValue(),
  edits: [{ timestamp: 61234, changes: [{ range: { startLineNumber: 3, startColumn: 5, endLineNumber: 3, endColumn: 5 }, rangeLength: 0, text: 's' }] }],
  pastes: [],
  lineUpdates: [{ line: 3, timestamp: 61240, content: '    seen = {}',
                  metrics: { activeMs: 1800, idleMs: 200, delayMs: 350, delayOutlier: false, churnRatio: 1.2,
                             churnAdded: 12, churnDeleted: 2, undoCount: 0, redoCount: 0, keystrokeRate: 4.1, idleFlag: false } }],
  tabEvents: [],
});
```

**What the server does**
1. `code` replaces the server's copy of the candidate's code (used by the interviewer and the final evaluation).
2. Each `lineUpdates` entry is stored in that line's history, stamped with the **server's** receive time (detection never trusts the browser clock).
3. `pastes.length` is added to the paste count; `tabEvents` update the tab-away count and total time away.
4. Everything is buffered and written to MongoDB every 5 seconds (for replay later).

**Errors:** `VALIDATION_FAILED` (with paths like `lineUpdates.4.metrics.churnRatio`), `SESSION_NOT_FOUND`, `FORBIDDEN`.

> If the session ended (timeout, submit), telemetry starts failing with `SESSION_NOT_FOUND`. Stop the telemetry timer when you receive `session-ended`.

---

#### `run-code`

Runs the code against the **public** tests only. Unlimited, but one run at a time per interview.

**Payload**

| Field | Type | Rules |
|---|---|---|
| `sessionId` | string | UUID |
| `code` | string | The whole program. Max 50,000 characters. May be empty. |

No `language` field: it's the one chosen at `start-session`.

**What the server does**
1. Takes the interview's run lock (one run or submit at a time).
2. Joins your code with the question's test harness, runs everything in **one** sandboxed Docker container (no network, 256 MB memory, half a CPU, read-only filesystem), compares outputs.
3. Records the run (it also becomes the server's copy of the code).
4. Emits `run-result` to this socket.
5. If the run says something new (first run, a new error, more or fewer tests passing, or everything passing after 2+ failures), the interviewer comments a few seconds later with an `interviewer-message` of trigger `CODE_RUN`.

**Reply:** [`run-result`](#run-result). Usually 0.3-3 s; Java and C++ compile first and can take 3-8 s. Up to 4 runs execute at once across the whole server; more wait in a queue.

**Errors**

| `code` | When | Do |
|---|---|---|
| `VALIDATION_FAILED` | Code missing or over 50,000 characters | |
| `SESSION_NOT_FOUND` / `FORBIDDEN` | See above | |
| `RUN_IN_PROGRESS` | A run or submit for this interview hasn't finished | Disable the Run/Submit buttons until the result arrives |
| `QUESTION_NOT_FOUND` | The question was deleted mid-interview | |
| *(no code)* `"Something went wrong"` | Docker is down or the question has no harness for this language | Show a generic error, let them retry |

> A failing **candidate** program is **not** an error: compile errors, crashes, timeouts and wrong answers all come back as a normal `run-result` with a `status`.

---

#### `submit-code`

Final answer: runs public **and hidden** tests, then **ends the interview**.

**Payload:** same as `run-code`: `{ sessionId, code }`.

**What the server does**
1. Takes the run lock and **stops the clock first**, so a submit sent a second before the deadline still counts as a submit, not a timeout.
2. Runs public + hidden tests in one container.
3. Records the submission and computes [`FinalResults`](#finalresults).
4. Emits `submit-result` to this socket.
5. **Always** ends the session as `submitted` (even if grading crashed) and emits `session-ended` to the room.
6. In the background: the evaluation is written (3-30 s later).

**Replies, in this order:** [`submit-result`](#submit-result) → [`session-ended`](#session-ended) `{ status: "submitted" }`

If grading itself fails (Docker down): `session-ended` arrives **first**, then `event-error` with `event: "submit-code"`, and the session has no `finalResults`.

**Errors:** as `run-code`.

**Next:** stop telemetry, go to the result page, poll for the summary ([4.4](#44-sessions)).

---

#### `chat-message`

The candidate writes to the interviewer.

**Payload**

| Field | Type | Rules |
|---|---|---|
| `sessionId` | string | UUID |
| `text` | string | Trimmed, then 1-2,000 characters |

**What the server does**
1. Runs the **guard**, in this order:
   1. Injection cooldown active? → refusal (`reason: "injection_cooldown"`)
   2. Sending too fast? → refusal (`reason: "rate_limited"`)
   3. Looks like a prompt-injection attempt ("ignore previous instructions", "system prompt", "you are now ...", "pretend you are", "jailbreak", "from now on ...", fake `<system>` tags, ...)? → refusal (`reason: "injection"`) **and a 5-minute chat cooldown**
2. If accepted: queues it. Candidate messages always go **ahead** of run comments and hints, and a pending hint is dropped (the reply already helps).
3. The interviewer's LLM writes a reply in about 2-4 s, and it's emitted as `interviewer-message` (trigger `CANDIDATE_MESSAGE`) to the room.

**Rate limit** (counts only accepted messages):

| Message number | Must wait since the previous accepted one |
|---|---|
| 1-15 | nothing |
| 16-25 | 30 s |
| 26+ | 60 s |

**Replies:** nothing directly. Later an [`interviewer-message`](#interviewer-message): the real reply (`CANDIDATE_MESSAGE`) or, immediately, a refusal (`GUARD`, to this socket only).

**Errors:** `VALIDATION_FAILED` (empty or too long), `SESSION_NOT_FOUND`, `FORBIDDEN`.

**UI tips**
- Show the candidate's own message in the chat right away (the server doesn't echo it).
- Show "Cognify is typing…" until the next `interviewer-message` arrives.
- On a `GUARD` reply, disable the input for `retryAfterMs`.

---

#### `end-session`

The candidate quits without submitting.

**Payload:** `{ sessionId }`

**What the server does:** ends the session as `abandoned` (telemetry is flushed, the clock stopped) and emits `session-ended` to the room. The evaluation is still written (usually a Fail, or "No attempt" if the starter code was never touched).

**Reply:** [`session-ended`](#session-ended) `{ status: "abandoned" }`

**Errors:** `VALIDATION_FAILED`, `SESSION_NOT_FOUND`, `FORBIDDEN`.

---

### 5.4 Server → client events

#### `session-created`

**To:** the socket that sent `start-session`.

```json
{
  "sessionId": "3f2b8c1e-9a4d-4e57-b0c1-2d6f8e9a7b10",
  "question": { "_id": "6740f1c2a9e3b5d7f8c0aaaa", "title": "Two Sum", "fullQuestion": "...", "...": "see Question" },
  "initialCode": "def two_sum(nums: list[int], target: int) -> list[int]:\n    # Write your solution here\n    pass\n",
  "timeLimit": 2700000,
  "startTime": 1763712000000
}
```

| Field | Type | Notes |
|---|---|---|
| `sessionId` | string | Keep it: every later event needs it. Store it in `sessionStorage` so a page refresh can `rejoin-session`. |
| `question` | [`Question`](#question) | The full public question |
| `initialCode` | string | Starter code in the chosen language. Put it in the editor. |
| `timeLimit` | number (ms) | Total time (45 min = `2700000` by default) |
| `startTime` | number (epoch ms) | Server time the clock started. Deadline = `startTime + timeLimit`. |

**Do:** render the question and editor, start the local countdown, start the telemetry timer.

---

#### `session-resumed`

**To:** the socket that sent `rejoin-session`.

```json
{
  "sessionId": "3f2b8c1e-9a4d-4e57-b0c1-2d6f8e9a7b10",
  "questionId": "6740f1c2a9e3b5d7f8c0aaaa",
  "language": "python",
  "currentCode": "def two_sum(nums, target):\n    seen = {}\n",
  "timeLimit": 2700000,
  "startTime": 1763712000000,
  "remainingMs": 1934021
}
```

| Field | Notes |
|---|---|
| `questionId` | The question itself is **not** included: `GET /api/questions/:questionId` |
| `currentCode` | The server's latest copy: the last telemetry `code`, or the last run's code. Up to ~2 s of the newest typing may be missing if it wasn't sent before the disconnect. |
| `remainingMs` | Time left right now. Prefer this over `startTime + timeLimit - Date.now()`, which depends on the browser clock. |

---

#### `timer-sync`

**To:** the session room, every **10 seconds** while the interview is active.

```json
{ "remainingMs": 1934021 }
```

No `sessionId`: it applies to the interview this socket is in. Run your own 1-second countdown and **snap it to `remainingMs`** on each sync. The server is the only clock that counts; when it reaches 0 the interview ends with `session-ended { status: "timeout" }`.

---

#### `run-result`

**To:** the socket that sent `run-code`. A [`RunResult`](#runresult) plus the `sessionId`.

```json
{
  "sessionId": "3f2b8c1e-9a4d-4e57-b0c1-2d6f8e9a7b10",
  "status": "ok",
  "error": null,
  "output": "debug: seen = {}",
  "testResults": [
    { "testId": "public-0", "passed": true,  "input": { "nums": [2, 7, 11, 15], "target": 9 }, "expected": [0, 1], "actual": [0, 1], "error": null, "executionTime": 0 },
    { "testId": "public-1", "passed": false, "input": { "nums": [3, 2, 4], "target": 6 },      "expected": [1, 2], "actual": [0, 0], "error": null, "executionTime": 0 },
    { "testId": "public-2", "passed": true,  "input": { "nums": [3, 3], "target": 6 },          "expected": [0, 1], "actual": [0, 1], "error": null, "executionTime": 0 }
  ],
  "passed": 2,
  "total": 3,
  "durationMs": 412
}
```

How to show each `status`:

| `status` | `error` contains | `testResults` | Show |
|---|---|---|---|
| `ok` | `null` | one per test | The test table. All passed when `passed === total`. |
| `compile_error` | Compiler output (or Python/JS `SyntaxError`) | `[]` | The error in a console panel, monospace |
| `runtime_error` | The crash (stack trace), or `"Program stopped before finishing all tests"`, or `"Could not read the test results. Check for prints inside your function."` | `[]` | The error |
| `timeout` | `"Time limit exceeded"` | `[]` | "Your code took too long (10 s for Python/JS, 15 s for Java/C/C++). Check for infinite loops or a slow algorithm." |
| `memory_limit` | `"Memory limit exceeded (256 MB)"` | `[]` | The message |
| `output_limit` | `"Too much output (over 1 MB). Remove large or looping prints."` | `[]` | The message |

- `output` is everything the candidate's program printed (debug prints), clipped to 5,000 characters. Show it in a console panel. It is `""` when nothing was printed.
- A single test can fail with an exception while the others pass (Python, JS, Java, C++): that test has `passed: false` and its message in `error`. C has no exceptions, so a crash there fails the whole run as `runtime_error`.
- `executionTime` is per test in ms, as measured inside the program.

---

#### `submit-result`

**To:** the socket that sent `submit-code`. Same as `run-result`, with hidden tests included and a summary added:

```json
{
  "sessionId": "3f2b8c1e-...",
  "status": "ok",
  "error": null,
  "output": "",
  "testResults": [
    { "testId": "public-0", "passed": true, "input": { "nums": [2, 7, 11, 15], "target": 9 }, "expected": [0, 1], "actual": [0, 1], "error": null, "executionTime": 0 },
    { "testId": "hidden-0", "passed": true,  "input": null, "expected": null, "actual": null, "error": null, "executionTime": 0 },
    { "testId": "hidden-1", "passed": false, "input": null, "expected": null, "actual": null, "error": null, "executionTime": 0 }
  ],
  "passed": 8,
  "total": 9,
  "durationMs": 690,
  "finalResults": { "publicPassed": 3, "publicTotal": 3, "hiddenPassed": 5, "hiddenTotal": 6, "allPassed": false }
}
```

- **Hidden tests never reveal anything** except pass/fail: `input`, `expected`, `actual` and `error` are always `null`.
- `finalResults` is computed from `testResults`. When `status` isn't `ok`, every count is 0 except the totals.
- `session-ended` follows immediately.

---

#### `interviewer-message`

**To:** the session room (real messages), or only the sending socket (`GUARD` refusals).

```json
{ "sessionId": "3f2b8c1e-...", "text": "Nice, all three pass now. What's the time complexity?", "trigger": "CODE_RUN" }
```

| Field | Type | Notes |
|---|---|---|
| `sessionId` | string | |
| `text` | string | Plain text, 1-3 sentences, max 1,500 characters. Inline names may be in backticks. Code blocks are never included: if the LLM writes any, the server strips them and appends `"(I'll leave writing the code to you.)"`. |
| `trigger` | string | Why the interviewer spoke, see below |
| `reason` | string | **`GUARD` only:** `"rate_limited"`, `"injection"` or `"injection_cooldown"` |
| `retryAfterMs` | number | **`GUARD` only:** when the candidate may write again |

| `trigger` | Meaning | When |
|---|---|---|
| `CANDIDATE_MESSAGE` | Reply to the candidate's chat message | 2-4 s after an accepted `chat-message` |
| `CODE_RUN` | Comment on a run | A few seconds after `run-result`, only when the run showed something new |
| `PROACTIVE_GUIDANCE` | Unprompted hint because detection decided the candidate is stuck | Any time after the first 90 s; at most one per 3 minutes |
| `GUARD` | The message was refused, not sent to the LLM | Immediately after `chat-message` |

`GUARD` texts (exact):

| `reason` | `text` | `retryAfterMs` |
|---|---|---|
| `rate_limited` | `"Give it a go on your own for a bit. You can message me again in {N}s."` | up to 60,000 |
| `injection` | `"I can't help with that. Let's get back to the problem: what's your current approach?"` | 300,000 |
| `injection_cooldown` | `"Let's keep our focus on the problem for now. I'll be back to chat in about {N} min."` | up to 300,000 |

**When the LLM is unavailable:**
- a chat reply becomes `"Sorry, I missed that — could you say that again?"`
- a proactive hint becomes the question's written hint for that level
- a run comment is skipped

**Display:** all triggers except `GUARD` are "Cognify" speaking. Style `GUARD` as a muted system note. You may give `PROACTIVE_GUIDANCE` a subtle highlight, but don't label it a "hint": the product presents one natural interviewer.

---

#### `session-ended`

**To:** the session room. The interview is over; no further event for this `sessionId` will be accepted.

```json
{ "sessionId": "3f2b8c1e-...", "status": "submitted" }
```

| `status` | Cause | Evaluation written? | Show |
|---|---|---|---|
| `submitted` | `submit-code` | yes | Go to the result page |
| `timeout` | The clock reached 0 | yes | "Time's up", then the result page |
| `abandoned` | `end-session` | yes | Result page (or home) |
| `interrupted` | **The server restarted** mid-interview (deploy, crash recovery) | **no** | "The interview was stopped because the server restarted. Sorry about that." and offer to start a new one. Not the candidate's fault. |

**Do:** stop telemetry and the countdown, disable the editor, clear the stored `sessionId`.

---

#### `event-error`

**To:** the socket whose event failed. See [3.3](#33-socket-errors) for the shape and [10](#10-error-code-reference) for the codes.

```json
{ "event": "start-session", "error": "You already have an interview in progress", "code": "SESSION_ALREADY_ACTIVE", "details": { "sessionId": "3f2b8c1e-..." } }
```

---

## 6. Data shapes

TypeScript notation. `?` = may be missing.

#### User
```ts
interface User {
  id: string;                         // ObjectId
  name: string;
  email: string;                      // lowercase
  role: 'candidate' | 'admin';
}
```

#### QuestionListItem
```ts
interface QuestionListItem {
  _id: string;
  title: string;
  shortDescription: string;
  difficulty: { label: 'easy' | 'medium' | 'hard'; numeric: number };   // numeric 1-9, for sorting
  concepts: string[];                 // e.g. ["sliding window", "hashing"]
}
```

#### Question
```ts
type Language = 'python' | 'javascript' | 'java' | 'c' | 'cpp';

interface Question {
  _id: string;
  title: string;
  fullQuestion: string;               // plain text with \n line breaks: statement, examples, constraints
  shortDescription: string;
  difficulty: { label: 'easy' | 'medium' | 'hard'; numeric: number };
  concepts: string[];
  canonicalSkeleton: Record<Language, string>;     // starter code per language
  functionName: Record<Language, string>;          // e.g. { python: "two_sum", javascript: "twoSum", ... }
  publicTests: { input: Record<string, unknown>; output: unknown; explanation?: string }[];
  constraints: { timeMs: number; memoryMb: number };
  edgeCases: string[];                // e.g. ["Empty string", "All characters the same"]
  orderInsensitive: boolean;          // true: output arrays are accepted in any order
  createdAt: string;
  updatedAt: string;
  __v: number;
}
```
`fullQuestion` is plain text: render it with `white-space: pre-wrap`. Never present: `hiddenTests`, `testHarness`, `hintTemplates`.

#### RunResult
```ts
type RunStatus = 'ok' | 'compile_error' | 'runtime_error' | 'timeout' | 'memory_limit' | 'output_limit';

interface RunResult {
  sessionId: string;
  status: RunStatus;
  error: string | null;               // set when status !== 'ok'; max ~5,000 chars
  output: string;                     // the program's own prints; max ~5,000 chars
  testResults: TestResult[];          // [] when status !== 'ok'
  passed: number;
  total: number;                      // number of tests run (also when status !== 'ok')
  durationMs: number;                 // whole container, wall clock
}
```

#### TestResult
```ts
interface TestResult {
  testId: string;                     // "public-0", "public-1", ... "hidden-0", ...
  passed: boolean;
  input: Record<string, unknown> | null;   // null for hidden tests
  expected: unknown | null;           // null for hidden tests
  actual: unknown | null;             // what the function returned; null for hidden tests
  error: string | null;               // exception thrown on this test; null for hidden tests
  executionTime: number;              // ms
}
```

**How outputs are compared:** numbers within `1e-6` count as equal (so `2` equals `2.0`); when the question is `orderInsensitive`, the top-level array is compared ignoring order; otherwise values must be deeply equal.

#### FinalResults
```ts
interface FinalResults {
  publicPassed: number; publicTotal: number;
  hiddenPassed: number; hiddenTotal: number;
  allPassed: boolean;
}
```

#### Submission
One entry of `allSubmissions` (every Run and the Submit).
```ts
interface Submission {
  code: string;
  status: RunStatus;
  output: string;
  error: string | null;
  testResults: TestResult[];
  isSubmission: boolean;              // true only for the final Submit
  timestamp: number;                  // epoch ms
}
```

#### InterviewSummary
```ts
interface InterviewSummary {
  summary?: string;                   // 80-150 words, first person, as the interviewer's notes
  strengths: string[];                // 1-4 items once generated ([] before)
  weaknesses: string[];               // 1-4 items once generated ([] before)
  rating?: 'Strong Pass' | 'Pass' | 'Borderline' | 'Fail';
  generatedAt?: string;               // present = finished. Use this to detect "ready".
  fallbackUsed?: boolean;             // true: the LLM was unavailable, built from the numbers only (never "Strong Pass")
}
```
A session that ended with untouched starter code and no runs gets `summary: "No attempt: the starter code was never changed or run."` and `rating: "Fail"`, without an LLM call.

#### SessionListItem
```ts
type SessionStatus = 'active' | 'submitted' | 'timeout' | 'abandoned' | 'interrupted';

interface SessionListItem {
  _id: string;
  sessionId: string;
  questionId: { _id: string; title: string } | null;
  language: Language;
  difficulty: 'easy' | 'medium' | 'hard';
  status: SessionStatus;
  startTime: number;
  endTime?: number;
  timeLimit: number;
  candidate: { name: string; email: string };     // as they were when the interview started
  finalResults?: FinalResults;
  interviewSummary?: { rating?: InterviewSummary['rating'] };
}
```

#### SessionDetail
```ts
interface SessionDetail {
  _id: string;
  sessionId: string;
  userId: string;
  questionId: { _id: string; title: string; fullQuestion: string; difficulty: { label: string; numeric: number } } | null;
  language: Language;
  difficulty: 'easy' | 'medium' | 'hard';
  initialCode: string;
  startTime: number;
  endTime?: number;
  timeLimit: number;
  status: SessionStatus;
  candidate: { name: string; email: string };
  allSubmissions: Submission[];       // oldest first; the last one with isSubmission is the final answer
  finalResults?: FinalResults;
  interviewSummary?: InterviewSummary;
  meta?: unknown;
  createdAt: string;
  updatedAt: string;
  __v: number;
}
```
The final code is the `code` of the last submission. If there are no submissions, the server has no final code for this view (it's only kept in memory during the interview and in the evaluation prompt).

#### ChatMessage
```ts
interface ChatMessage {
  role: 'candidate' | 'interviewer';
  text: string;
  trigger?: 'CANDIDATE_MESSAGE' | 'CODE_RUN' | 'PROACTIVE_GUIDANCE';   // interviewer messages only
  at: string;                         // ISO date
}
```

#### Telemetry types
```ts
interface Edit {                      // one Monaco onDidChangeModelContent event
  timestamp: number;                  // ≥ 0. Recommended: ms since session startTime
  changes: {                          // max 50 per edit
    range: { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number };  // integers ≥ 0
    rangeLength?: number;             // integer ≥ 0
    text: string;                     // max 10,000 chars
  }[];
}

interface Paste {
  timestamp: number;                  // ≥ 0
  line?: number;                      // integer ≥ 0
  text: string;                       // max 10,000 chars
}

interface LineUpdate {
  line: number;                       // integer 1-10,000 (1-based, like Monaco)
  timestamp: number;                  // ≥ 0
  content: string;                    // the line's text now; max 2,000 chars
  metrics?: {                         // all fields optional; see section 7
    activeMs?: number;     idleMs?: number;      delayMs?: number;     delayOutlier?: boolean;
    churnRatio?: number;   churnAdded?: number;  churnDeleted?: number;
    undoCount?: number;    redoCount?: number;   keystrokeRate?: number; idleFlag?: boolean;
  };
}

interface TabEvent {
  type: 'TAB_AWAY' | 'TAB_RETURN';
  timestamp: number;                  // ≥ 0
  durationMs?: number;                // on TAB_RETURN: how long they were away
}
```
Numbers must be ≥ 0; counts (`churnAdded`, `churnDeleted`, `undoCount`, `redoCount`, positions) must be integers.

---

## 7. Telemetry guide

Detection is only as good as the telemetry. This section says exactly which fields matter and how to compute them.

### 7.1 What detection reads

Every 30 s the server looks at the **last 3 minutes** of `lineUpdates` (by server receive time) and computes 7 signals:

| Signal | Computed from | Counts as "maximum" at | Weight |
|---|---|---|---|
| Idle | `sum(idleMs) / sum(activeMs + idleMs)` over the window. **No `lineUpdates` with metrics in the window after earlier activity = 100 % idle.** | 50 % idle | 0.15 |
| Churn | average `churnRatio` | 3.0 | 0.25 |
| Failures | consecutive failed runs (from `run-code`, not telemetry) | 5 in a row | 0.20 |
| Pause outliers | share of metrics with `delayOutlier: true` | 50 % | 0.10 |
| Undos | sum of `undoCount` | 10 | 0.10 |
| Typing slowdown | average `keystrokeRate` in the window vs. **before** the window | 100 % drop | 0.10 |
| Same-line rewrites | lines with **4 or more** `lineUpdates` (with or without metrics) in the window | 5 lines | 0.10 |

| Field | Used by detection | Stored only |
|---|---|---|
| `activeMs`, `idleMs`, `delayOutlier`, `churnRatio`, `undoCount`, `keystrokeRate` | ✅ | |
| number of `lineUpdates` per line | ✅ | |
| `delayMs`, `churnAdded`, `churnDeleted`, `redoCount`, `idleFlag`, `edits`, `content` | | ✅ (replay, analysis) |
| `pastes` | count only (shown to the LLM) | ✅ |
| `tabEvents` | count only (shown to the LLM) | ✅ |
| `code` | the interviewer and the evaluation read it | |

### 7.2 How to compute line metrics

**Metrics are per interval, not running totals.** Each `lineUpdate.metrics` describes what happened on that line **since the previous `lineUpdate` for that same line**. Sending running totals would make every signal grow forever.

Suggested client logic, per line, using Monaco:

| Metric | How |
|---|---|
| `activeMs` | Time in this interval during which the candidate was typing on this line (gaps between keystrokes ≤ 2 s) |
| `idleMs` | Time in this interval with no keystroke anywhere (gaps > 2 s) |
| `delayMs` | Pause before the first keystroke of this interval |
| `delayOutlier` | `true` if `delayMs` is unusually long for this candidate, e.g. > 3× their median pause so far |
| `churnAdded` / `churnDeleted` | Characters inserted / deleted on this line in this interval |
| `churnRatio` | `(churnAdded + churnDeleted) / max(1, churnAdded - churnDeleted)`. **1.0 = typed straight through**, higher = rewriting. |
| `undoCount` / `redoCount` | Ctrl/Cmd+Z / Shift+Ctrl/Cmd+Z presses in this interval (`editor.onDidChangeModelContent` with `isUndoing` / `isRedoing`) |
| `keystrokeRate` | Keystrokes per second during `activeMs`. Any unit works if it's always the same: only the ratio is used. |
| `idleFlag` | `true` if this interval contained a long idle gap |

**When to emit a `lineUpdate`:** when the cursor leaves a line that changed, or every ~5 s while the same line keeps changing. Always include `content`.

### 7.3 Cadence and batching

| What | When |
|---|---|
| `telemetry` batch | Every 0.5-2 s **if anything changed**. Don't send empty batches. |
| `code` | In every batch where the content changed |
| `tabEvents` | On `visibilitychange`: `TAB_AWAY` when hidden, `TAB_RETURN` (with `durationMs`) when visible again. Send at once. |
| `pastes` | On Monaco's `onDidPaste`, with the pasted text |
| Stop | On `session-ended`, or when the socket disconnects (buffer locally and send after `session-resumed`, or drop) |

Keep each batch under the limits (500 items per array, 50 changes per edit, 10,000 characters per text). One batch over the limit is rejected as a whole with `VALIDATION_FAILED`.

---

## 8. Flows, step by step

### 8.1 App start

```
GET /api/auth/me
 ├─ 200 → logged in
 └─ 401 TOKEN_EXPIRED → POST /api/auth/refresh
                         ├─ 200 → logged in
                         └─ 401 → show login
   401 NO_TOKEN / TOKEN_INVALID → show login
```

### 8.2 Taking an interview

1. `GET /api/questions` → the candidate picks a question and a language.
2. Connect the socket (if not connected).
3. `emit start-session { questionId, language }`
4. `on session-created` → render; save `sessionId` to `sessionStorage`; start the countdown and the telemetry timer.
   - `event-error SESSION_ALREADY_ACTIVE` → offer to resume `details.sessionId` (8.4).
5. While coding:
   - `emit telemetry` every 0.5-2 s
   - `on timer-sync` → correct the countdown
   - Run button → `emit run-code` → disable buttons → `on run-result` → show results, re-enable
   - Chat → `emit chat-message` → show it, show "typing…" → `on interviewer-message`
   - `on interviewer-message PROACTIVE_GUIDANCE` → show it in the chat (maybe with a gentle attention cue)
6. Submit button → confirm ("This ends your interview") → `emit submit-code` → `on submit-result` → `on session-ended submitted`.
7. Stop telemetry, clear `sessionId`, go to the result page.

### 8.3 Result page

1. `GET /api/sessions/:sessionId` → show `finalResults`, the final code, the runs.
2. If `interviewSummary.generatedAt` is missing and the status isn't `interrupted`: show "Writing your evaluation…" and poll every 3 s (snippet in [4.4](#44-sessions)).
3. `GET /api/chat/:sessionId` → show the conversation.

### 8.4 Page refresh or reconnect during an interview

```
page loads / socket 'connect' fires again
  └─ sessionStorage has a sessionId?
       └─ emit rejoin-session { sessionId }
            ├─ session-resumed → GET /api/questions/:questionId → restore editor (currentCode) and countdown (remainingMs)
            └─ event-error SESSION_NOT_FOUND → GET /api/sessions/:sessionId
                    ├─ status ended → result page
                    └─ 404 → clear sessionId, go home
```

If the reconnect fails with `connect_error TOKEN_EXPIRED`: refresh, `socket.connect()`, and the `connect` handler rejoins.

### 8.5 Time runs out

`on session-ended { status: "timeout" }` → stop everything, show "Time's up", go to the result page. Telemetry or runs sent after this get `SESSION_NOT_FOUND`: ignore those.

### 8.6 Quitting

Confirm → `emit end-session { sessionId }` → `on session-ended { status: "abandoned" }`.

### 8.7 Server restart

All active interviews receive `session-ended { status: "interrupted" }` just before the server goes down. Then the socket disconnects and socket.io reconnects when the server is back. Show the apology and offer a new interview. Don't try to rejoin.

### 8.8 Logout

`POST /api/auth/logout` → `socket.disconnect()` → clear app state → login page. Logging out does **not** end a running interview: it keeps its clock and times out on its own. End it first if that matters.

---

## 9. Limits and timings

| What | Value |
|---|---|
| Interview length | 45 min (server setting `SESSION_TIME_LIMIT_MS`) |
| `timer-sync` interval | 10 s |
| Active interviews per user | 1 |
| Access token / refresh token | 15 min / 7 days |
| Register + login rate limit | 10 per 15 min per IP, shared, successful ones included |
| REST body size | 1 MB |
| Socket message size | 1 MB (socket.io default) |
| Code (`run-code`, `submit-code`, telemetry `code`) | 50,000 characters |
| Telemetry batch | 500 items per array; 50 changes per edit; 10,000 chars per text; 2,000 chars per line |
| Chat message | 1-2,000 characters after trimming |
| Chat rate | 15 free, then 30 s apart, from the 26th 60 s apart |
| Injection cooldown | 5 min |
| Run time limit (incl. compile) | Python, JS: 10 s · Java, C, C++: 15 s |
| Run memory | 256 MB |
| Program output | 1 MB (more = `output_limit`); shown clipped to 5,000 chars |
| Runs at once (whole server) | 4, others queue |
| Runs per interview at once | 1 (`RUN_IN_PROGRESS`) |
| Interviewer reply | ~2-4 s; LLM timeout 10 s per model, then a fallback text |
| Proactive hints | not in the first 90 s; at least 60 s apart; none for 3 min after a hint |
| Evaluation ready after the end | ~3-30 s |
| Session list page size | 1-50, default 20 |

---

## 10. Error code reference

Every `code` the API can return, in one table.

| `code` | HTTP | Where | Meaning | Client should |
|---|---|---|---|---|
| `VALIDATION_FAILED` | 400 | REST, socket | Input broke a rule; `details` per field | Show the messages next to the fields |
| `INVALID_ID` | 400 | `GET /api/questions/:id`, `start-session` | Not an ObjectId | Fix the request |
| `NO_TOKEN` | 401 | 🔒 REST, socket handshake | Not logged in | Login page |
| `TOKEN_EXPIRED` | 401 | 🔒 REST, socket handshake | Access token older than 15 min | `POST /api/auth/refresh`, retry |
| `TOKEN_INVALID` | 401 | 🔒 REST, socket handshake | Tampered token | Login page |
| `INVALID_CREDENTIALS` | 401 | login | Wrong email or password | Show the message |
| `REFRESH_MISSING` | 401 | refresh | No refresh cookie | Login page |
| `REFRESH_INVALID` | 401 | refresh | Refresh token expired or tampered | Login page |
| `REFRESH_REUSED` | 401 | refresh | Refresh token used twice: every session of the user was revoked | Login page; maybe "You were logged out for security reasons" |
| `USER_GONE` | 401 | refresh, me, `start-session` | Account deleted | Log out |
| `FORBIDDEN` | 403 | socket events | Session belongs to another user | Clear the stored `sessionId` |
| `QUESTION_NOT_FOUND` | 404 | questions, `start-session`, `run-code`, `submit-code` | No such question | Back to the list |
| `SESSION_NOT_FOUND` | 404 | sessions, chat, socket events | No such session, not yours (REST), or no longer active (socket) | REST: "not found". Socket: the interview is over, see 8.4 |
| `EMAIL_TAKEN` | 409 | register | Email already registered | Suggest logging in |
| `SESSION_ALREADY_ACTIVE` | 409 | `start-session` | One interview at a time; `details.sessionId` | Offer to resume it |
| `RUN_IN_PROGRESS` | 409 | `run-code`, `submit-code` | A run is still going | Keep buttons disabled until the result |
| `LANGUAGE_UNSUPPORTED` | 400 | `start-session` | No starter code for this language | Pick another language |
| `RATE_LIMITED` | 429 | register, login | Too many attempts | Show the message; wait `Retry-After` seconds |
| *(none)* | 500 | anywhere | Unexpected server error: `"Something went wrong"` | Generic error, allow retry |

---

## 11. Gotchas

1. **Always send credentials** (`credentials: 'include'`, `withCredentials: true`), and serve the frontend from the exact `CORS_ORIGIN`, on the same site as the API.
2. **One refresh at a time.** Two parallel refreshes with the same token log the user out everywhere (`REFRESH_REUSED`).
3. **Register and login share their rate limit**, and successful attempts count. Testing login 10 times in a row locks you out for 15 minutes.
4. **The socket doesn't re-check the token** after connecting. An expired token only matters on the next reconnect.
5. **Don't send `language` with runs.** It's fixed at `start-session`.
6. **Disable Run and Submit while a run is in flight.** A second click gets `RUN_IN_PROGRESS`.
7. **Submit always ends the interview**, even if the code fails to compile. Confirm before sending.
8. **`chat-message` has no direct reply.** Show the candidate's message yourself and wait for `interviewer-message`.
9. **The interviewer doesn't comment on every run.** Silence after a run is normal (same error again, same result again, success after success).
10. **`session-resumed` has no question.** Fetch `GET /api/questions/:questionId`.
11. **Trust `remainingMs`, not the browser clock.** Snap your countdown on every `timer-sync`.
12. **Interviews don't survive a server restart.** You get `session-ended { status: "interrupted" }` first; a later `rejoin-session` returns `SESSION_NOT_FOUND`.
13. **The evaluation is asynchronous.** Poll until `interviewSummary.generatedAt` exists; never for `interrupted`.
14. **Hidden test details are always `null`.** Show them as "Hidden test N: passed/failed".
15. **Someone else's session is a 404**, not a 403, on REST. On sockets it's `FORBIDDEN`.
16. **`fullQuestion` is plain text.** Use `white-space: pre-wrap`; don't parse it as markdown or HTML.
17. **Empty telemetry batches are wasted traffic.** Only send when something changed. But do keep sending `lineUpdates` with metrics while the candidate works: a long silence after activity counts as fully idle.
