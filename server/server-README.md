<div align="center">

# ⚙️ Cognify Server

**The real-time backend behind Cognify, an AI technical interviewer.**

It runs candidate code in hardened Docker containers, turns live editor telemetry into a stuck score, decides when an LLM interviewer should step in, and writes the final evaluation. All of this is served to the web client over REST and Socket.io.

<p>
<img alt="Node.js" src="https://img.shields.io/badge/Node.js_22-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" />
<img alt="Express" src="https://img.shields.io/badge/Express_5-000000?style=for-the-badge&logo=express&logoColor=white" />
<img alt="Socket.io" src="https://img.shields.io/badge/Socket.io_4-010101?style=for-the-badge&logo=socketdotio&logoColor=white" />
<img alt="MongoDB" src="https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white" />
<img alt="Redis" src="https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white" />
<br/>
<img alt="Docker" src="https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white" />
<img alt="Gemini" src="https://img.shields.io/badge/Google_Gemini-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white" />
<img alt="Zod" src="https://img.shields.io/badge/Zod_4-3E67B1?style=for-the-badge&logo=zod&logoColor=white" />
<img alt="JWT" src="https://img.shields.io/badge/JWT-000000?style=for-the-badge&logo=jsonwebtokens&logoColor=white" />
</p>

<a href="../README.md">⬅ Back to the project README</a> ·
<a href="docs/api.md">API reference</a> ·
<a href="docs/execution.md">Sandbox internals</a>

</div>

---

## 📌 Contents

- [What the server does](#-what-the-server-does)
- [Backend highlights](#-backend-highlights)
- [Architecture](#-architecture)
- [Interview lifecycle](#-interview-lifecycle)
- [Core subsystems](#-core-subsystems)
- [Authentication](#-authentication)
- [Data model](#-data-model)
- [API at a glance](#-api-at-a-glance)
- [Getting started](#-getting-started)
- [Configuration](#-configuration)
- [Operations and limits](#-operations-and-limits)
- [Project structure](#-project-structure)
- [Testing](#-testing)
- [Roadmap](#-roadmap)

---

## 🎯 What the server does

| Responsibility | How |
|---|---|
| **Runs untrusted code safely** | One throwaway, locked-down Docker container per Run/Submit, in Python, JavaScript, Java, C or C++ |
| **Watches how the candidate works** | Ingests editor telemetry about once a second and keeps live interview state in memory |
| **Decides when to help** | A 30-second loop scores 7 signals, asks a fast LLM to confirm, then lets the interviewer speak |
| **Talks like an interviewer** | Gemini-backed chat behind a per-session priority queue and a two-sided prompt guard |
| **Grades the interview** | Public + hidden tests, then one LLM evaluation: summary, strengths, weaknesses and a rating |
| **Learns from its hints** | Scores every proactive hint +1 / 0 / −1 over the next 3 minutes for offline tuning |
| **Keeps accounts secure** | JWT cookies, refresh-token rotation with reuse detection, bcrypt, rate limiting |

---

## ✨ Backend highlights

- **LLM cost control by design.** A zero-cost heuristic gate means about **5 to 10 LLM calls per 45-minute interview instead of ~90** if every 30-second check went to a model.
- **Defence-in-depth sandbox.** `--network=none`, 256 MB (no swap), 0.5 CPU, 50 PIDs, read-only root, `nobody` user, `--cap-drop ALL`, `no-new-privileges`, a 1 MB output cap, a double timeout and a global concurrency limit.
- **Prompt-injection guard on input and output.** Unicode-normalised pattern checks with a 5-minute cooldown, candidate text fenced as data, JSON-only replies, and code stripped from every interviewer message.
- **Memory-first state, batched persistence.** Detection reads live state at memory speed, while MongoDB receives one batched `$push` per session every 5 seconds, re-queued in order on failure.
- **Every LLM path can fail safely.** Fast and main models fall back to each other, then to heuristics, curated hint templates or a data-only evaluation. The server runs without a Gemini key.
- **Hidden tests never leave the server.** `select: false` in the schema, and the runner redacts input, expected and actual output for hidden cases.
- **Interviews survive a restart.** Live state is checkpointed to MongoDB every 5 s and on `SIGTERM`/`SIGINT`; the next start loads every running interview back, with its clock, and the browsers reconnect into it.
- **Validated at every edge.** Zod schemas on every REST body and socket payload, with size caps so one client can't fill memory or MongoDB.
- **Self-testing question bank.** `npm run build:questions` runs every reference solution and starter skeleton in all five languages through the sandbox before writing the bank.

---

## 🏗️ Architecture

A **modular monolith**: one Node.js process, one folder per domain, and an in-process event bus so modules react to each other without importing each other.

```mermaid
flowchart TB
    Client["🖥️ Web client"]

    subgraph Process["Node.js 22 process"]
        direction TB
        REST["Express 5 REST<br/>json 1mb · cookie-parser · cors<br/>rate limit · requireAuth · Zod validate"]
        WS["Socket.io 4<br/>cookie-JWT handshake · safe() wrapper"]

        subgraph Modules["Domain modules"]
            direction LR
            AUTH["auth"]
            QST["questions"]
            SES["sessions<br/>store · timer · write buffer"]
            EXE["execution<br/>sandbox · test runner"]
            DET["detection<br/>heuristics · SLM · loop"]
            INT["interviewer<br/>queue · prompts · guard"]
            FB["feedback<br/>RL scoring"]
            EV["evaluation"]
        end

        BUS(("event bus"))
        LLM["shared/llm<br/>Gemini client"]
        ERR["errorHandler"]

        REST --> Modules
        WS --> Modules
        REST --> ERR
    end

    Mongo[("🍃 MongoDB")]
    Redis[("🟥 Redis<br/>refresh tokens")]
    Docker["🐳 Docker"]
    Gemini["✨ Gemini API"]

    Client -- "HTTP + cookies" --> REST
    Client <-- "WebSocket + cookies" --> WS
    Modules --> Mongo
    AUTH --> Redis
    EXE --> Docker
    DET & INT & EV --> LLM
    LLM --> Gemini
```

### Events between modules

```mermaid
flowchart LR
    DET["detection"] -- "intervention.needed<br/>{ helpLevel, stuckIndex, reasoning }" --> INT["interviewer"]
    EXE["execution"] -- "code.ran<br/>{ run, prevRun, prevFailureStreak }" --> INT
    INT -- "intervention.delivered<br/>{ text, helpLevel, stuckIndex }" --> FB["feedback"]
    SES["sessions"] -- "session.ended<br/>{ status, state, finalResults }" --> FB
    SES -- "session.ended" --> EV["evaluation"]
```

The bus is a Node `EventEmitter` with `captureRejections`, so a failing async listener is logged instead of crashing the process.

---

## 🔄 Interview lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant REST as REST API
    participant WS as Socket.io
    participant S as Session store
    participant X as Sandbox
    participant Q as Interviewer queue

    C->>REST: POST /api/auth/login
    REST-->>C: Set-Cookie accessToken, refreshToken
    C->>REST: GET /api/questions
    C->>WS: connect (cookie sent automatically)
    C->>WS: start-interview { level, language }
    WS->>S: create state + server-side timer
    WS-->>C: session-created
    loop every 10 s
        WS-->>C: timer-sync { remainingMs }
    end
    loop every ~1 s
        C->>WS: telemetry (no reply)
    end
    C->>WS: run-code
    WS->>X: public tests
    WS-->>C: run-result
    WS->>Q: CODE_RUN
    Q-->>C: interviewer-message (sometimes)
    C->>WS: chat-message
    Q-->>C: interviewer-message
    C->>WS: submit-code
    WS->>X: public + hidden tests
    WS-->>C: submit-result, session-ended
    C->>REST: GET /api/sessions/:id (poll until the evaluation is ready)
```

### Session states

```mermaid
stateDiagram-v2
    [*] --> active: start-interview, or the previous problem was submitted
    active --> active: resume-interview (reconnect)
    active --> submitted: submit-code
    active --> active: server restart (restored from MongoDB)
    active --> timeout: timer runs out (the code in the editor is graded)
    active --> abandoned: end-session
    active --> interrupted: lost in a crash, or the next problem failed to start
    submitted --> [*]
    timeout --> [*]
    abandoned --> [*]
    interrupted --> [*]
```

Every terminal state flushes buffered telemetry, emits `session.ended`, resolves any hint still being observed and triggers the evaluation.

---

## 🧩 Core subsystems

### 1. Stuck detection (`modules/detection`)

```mermaid
flowchart TD
    A["⏱️ Snapshot loop, every 30 s<br/>skips sessions still in flight"] --> B["Tier 1: heuristics<br/>pure functions, no I/O"]
    B --> C["Stuck index S, 0–100<br/>7 weighted signals, 3-min window"]
    C --> G{"Grace 90 s · cooldown 60 s<br/>· post-hint observation 3 min?"}
    G -->|blocked| Z["💾 Snapshot saved with blockedBy"]
    G -->|clear| D{"Zone vs threshold T<br/>easy 70 · medium 55 · hard 40"}
    D -->|"calm: S #lt; T − 15"| Z
    D -->|"warm or breach"| E["Tier 2: fast model<br/>stuck or thinking? JSON + Zod"]
    E -->|"stuck: false"| Z
    E -->|"model unavailable"| F{"S #gt; T + 15?"}
    F -->|no| Z
    F -->|yes| H
    E -->|"stuck: true"| H["emit intervention.needed<br/>helpLevel 0–3"]
    H --> Z
```

| Signal | Weight | Counts as 100 at |
|---|---|---|
| Edit churn (characters rewritten per character kept) | 0.25 | ratio 3 |
| Failed runs in a row | 0.20 | 5 |
| Idle time in the window | 0.15 | 50 % |
| Long-pause outliers | 0.10 | 50 % of edits |
| Undos | 0.10 | 10 |
| Typing-pace drop vs the candidate's own earlier pace | 0.10 | 100 % |
| Lines edited 4+ times (oscillation) | 0.10 | 5 lines |

All tuning lives in [`src/config/defaults.js`](src/config/defaults.js). Every cycle is saved as a `Snapshot`, including the SLM prompt and reasoning, so each decision can be explained later. Snapshots expire after 30 days through a TTL index.

### 2. Code execution (`modules/execution`)

```mermaid
flowchart LR
    A["run-code / submit-code"] --> B{"Session busy?<br/>(one run per session)"}
    B -->|yes| R["409 RUN_IN_PROGRESS"]
    B -->|no| C["code + language harness<br/>tests as JSON on stdin"]
    C --> D{"Global slot<br/>(max 4)"}
    D --> E["docker run --rm<br/>locked-down container"]
    E --> F["Last stdout line = results JSON<br/>lines above = candidate prints"]
    F --> G["Compare: float tolerance 1e-6,<br/>optional order-insensitive arrays"]
    G --> H["Hidden cases redacted<br/>→ run-result / submit-result"]
```

| Language | Image | Limit |
|---|---|---|
| Python | `python:3.12-alpine` | 10 s |
| JavaScript | `node:22-alpine` | 10 s |
| Java | `eclipse-temurin:21-jdk-alpine` | 15 s (compile + run) |
| C | `gcc:14`, `-O2 -lm` | 15 s (compile + run) |
| C++ | `gcc:14`, `-O2 -std=c++17` | 15 s (compile + run) |

Statuses: `ok`, `compile_error`, `runtime_error`, `timeout`, `memory_limit`, `output_limit`. Compile errors are told apart from crashes by a dedicated exit code from the shell wrapper. The full step-by-step flow is in [`docs/execution.md`](docs/execution.md).

### 3. The interviewer (`modules/interviewer`)

```mermaid
flowchart LR
    M["chat-message"] --> G1{"In injection cooldown<br/>or rate-limited?"}
    G1 -->|yes| D1["Polite deflection"]
    G1 -->|no| G2{"Injection pattern?<br/>NFKC + zero-width removed"}
    G2 -->|yes| D2["Decline + 5-min cooldown"]
    G2 -->|no| Q["Per-session priority queue<br/>CANDIDATE_MESSAGE 3<br/>CODE_RUN 2<br/>PROACTIVE_GUIDANCE 1"]
    Q --> P["Prompt builder<br/>tiered context, data fenced in tags"]
    P --> L["Gemini main model, JSON"]
    L --> O["Output guard<br/>extract output_chat · strip code · 1,500 chars"]
    O --> E["interviewer-message + ChatLog"]
    L -.->|failure| F["Fallback: apology or curated hint"]
    F --> E
```

- **One LLM call in flight per session.** A new run comment replaces a waiting one, and a candidate message cancels a pending proactive hint, so replies are never stale.
- **Progressive chat limit.** The first 15 messages go straight through, the next 10 need 30 s between them, and after that 60 s.
- **Help levels 0–3** go from "ask about their thinking" to "describe the approach in words", always without code.
- **Every call is logged** to `chat_logs` with the prompt, raw response, trigger, help level and whether a fallback or code strip happened.

### 4. Feedback and evaluation (`modules/feedback`, `modules/evaluation`)

- **RL feedback.** After each proactive hint, the server watches for 3 minutes. Progress (higher pass rate, or the stuck score dropping out of the warm zone) scores **+1**. Still stuck but talking scores **0**. Still stuck and silent scores **−1**. Each record stores the weights and threshold that were in effect.
- **Evaluation.** One main-model call per interview (30 s timeout, off the live path) produces a Zod-validated `summary`, `strengths`, `weaknesses` and `rating` (`Strong Pass · Pass · Borderline · Fail`). It also sees the per-minute stuck trajectory, hints given, and integrity signals (pastes and tab switches). If the model fails, a conservative data-only report is written that never awards Strong Pass. Sessions with no attempt skip the LLM entirely.

---

## 🔐 Authentication

Clients never send an `Authorization` header. Auth uses two `httpOnly`, `SameSite=Lax` cookies.

| Cookie | Lifetime | Path | Contents |
|---|---|---|---|
| `accessToken` | 15 min | `/` | JWT `{ sub: userId, role }` |
| `refreshToken` | 7 days | `/api/auth` | JWT with a `jti`, stored in Redis as `refresh:<userId>:<jti>` |

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant A as requireAuth
    participant S as Auth service
    participant R as Redis
    participant M as MongoDB

    C->>S: POST /api/auth/login
    S->>M: find user, bcrypt compare
    S->>R: SET refresh:userId:jti (EX 7d)
    S-->>C: 200 + Set-Cookie (access, refresh)

    C->>A: GET /api/auth/me
    alt access token valid
        A-->>C: 200 { user }
    else expired
        A-->>C: 401 TOKEN_EXPIRED
        C->>S: POST /api/auth/refresh
        S->>R: DEL refresh:userId:jti
        alt key existed
            S->>R: SET refresh:userId:newJti
            S-->>C: 200 + new cookies
        else already gone (token reuse)
            S->>R: revoke all refresh:userId:*
            S-->>C: 401 REFRESH_REUSED, cookies cleared
        end
    end
```

- **Socket.io** verifies the same access cookie once, on the handshake. Rejections arrive as `connect_error` with `NO_TOKEN`, `TOKEN_EXPIRED` or `TOKEN_INVALID`.
- **Password reset:** `forgot-password` mails a link with a random token (stored hashed in Redis, valid once, for 30 minutes) and answers the same whether or not the account exists. `reset-password` sets the new password and revokes every refresh token of the user.
- **Rate limit:** register, login and the two password reset routes share 10 requests per 15 minutes per IP. `trust proxy` is `1`, so behind one reverse proxy the limit is per real client IP.
- **Roles:** `candidate` and `admin`, enforced with `requireRole(...)`.
- Browsers must send credentials: `fetch(url, { credentials: 'include' })` and `io(url, { withCredentials: true })`.

---

## 🗄️ Data model

MongoDB collections are defined in `src/modules/*/*.model.js`. Mongoose creates collections and indexes on first use, so there are no migrations. `snapshots`, `chat_logs` and `rl_feedback` link to a session by its UUID `sessionId`.

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : "takes"
    QUESTIONS ||--o{ SESSIONS : "asked in"
    SESSIONS ||--o{ SNAPSHOTS : "analysed every 30s"
    SESSIONS ||--o{ CHAT_LOGS : "interviewer LLM calls"
    SESSIONS ||--o{ RL_FEEDBACK : "proactive hints"
    QUESTIONS ||--o{ RL_FEEDBACK : "problemId"

    USERS {
        ObjectId _id PK
        string name
        string email UK
        string passwordHash
        string role "candidate | admin"
    }
    QUESTIONS {
        ObjectId _id PK
        string title UK
        string fullQuestion
        object difficulty
        object canonicalSkeleton
        array publicTests
        array hiddenTests "select false"
        object testHarness "select false"
        array hintTemplates "select false"
    }
    SESSIONS {
        string sessionId UK "uuid"
        ObjectId userId FK
        ObjectId questionId FK
        string language
        string status "active | submitted | timeout | abandoned | interrupted"
        number startTime
        number timeLimit
        array events
        map lineHistory
        array allSubmissions
        object finalResults
        object interviewSummary
    }
    SNAPSHOTS {
        string sessionId FK
        object metrics
        string zone "calm | warm | breach"
        number helpLevel
        boolean shouldCallLlm
        date createdAt "TTL 30 days"
    }
    CHAT_LOGS {
        string sessionId FK
        string trigger "CANDIDATE_MESSAGE | CODE_RUN | PROACTIVE_GUIDANCE"
        string userMessage
        object extractedJson
        boolean fallbackUsed
    }
    RL_FEEDBACK {
        string sessionId FK
        ObjectId problemId FK
        number stuckIndex
        number helpLevel
        string candidateResponse
        number reward "-1 | 0 | 1"
    }
```

---

## 📡 API at a glance

### REST

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `GET` | `/health` | Liveness check | |
| `POST` | `/api/auth/register` | Create a candidate account and log in | rate-limited |
| `POST` | `/api/auth/login` | Log in, set auth cookies | rate-limited |
| `POST` | `/api/auth/forgot-password` | Mail a password reset link | rate-limited |
| `POST` | `/api/auth/reset-password` | Set a new password with the mailed token | rate-limited |
| `POST` | `/api/auth/refresh` | Rotate the refresh token | refresh cookie |
| `POST` | `/api/auth/logout` | Revoke this refresh token, clear cookies | |
| `POST` | `/api/auth/logout-all` | Revoke every refresh token of the user | 🔒 |
| `GET` | `/api/auth/me` | Current user | 🔒 |
| `GET` | `/api/questions` | Question catalogue, easiest first | |
| `GET` | `/api/questions/:id` | One question (no hidden tests or harnesses) | |
| `GET` | `/api/sessions` | The user's interviews, newest first (`?page=&limit=`) | 🔒 |
| `GET` | `/api/sessions/:sessionId` | One interview with submissions and evaluation | 🔒 |
| `GET` | `/api/chat/:sessionId` | Interviewer transcript for an interview | 🔒 |
| `GET` | `/api/replay/:sessionId` | Code and stuck index every 30 s, for the replay | 🔒 |

### Socket.io

| Client → server | Server → client |
|---|---|
| `start-interview` · `resume-interview` | `session-created` · `session-resumed` |
| `telemetry` (no reply) | `timer-sync` (every 10 s) |
| `run-code` | `run-result` |
| `submit-code` | `submit-result` |
| `chat-message` | `interviewer-message` |
| `end-session` | `session-ended` |
| | `interview-ended` (the whole interview is over) |
| | `event-error` (one channel for every handler failure) |

### Errors

One shape everywhere: `{ "error": "message", "code": "MACHINE_CODE", "details": ... }`, with `details` only on validation errors. Unexpected 5xx errors return `{ "error": "Something went wrong" }` and are logged server-side.

```bash
# register and keep the cookies
curl -i -c cookies.txt -X POST http://localhost:3000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Ada Lovelace","email":"ada@example.com","password":"engines1843"}'

# call an authenticated route with them
curl -b cookies.txt http://localhost:3000/api/auth/me
```

> 📚 Every endpoint and event with payloads, error codes and flows: [`docs/api.md`](docs/api.md)

---

## 🚀 Getting started

### Prerequisites

| Requirement | Notes |
|---|---|
| Node.js **22.9+** | The npm scripts use `node --env-file-if-exists` |
| MongoDB | Reachable at `MONGODB_URI` |
| Redis | Reachable at `REDIS_URL` |
| Docker | Daemon running and `docker` on the `PATH` of the shell that starts the server |
| Gemini API key | Optional: without it, LLM features fall back to heuristics and templates |

### Run it

```bash
# from the repo root
cd server
npm install

# 1. environment: fill in at least the two JWT secrets
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

# 2. databases (or point the env vars at hosted ones)
docker run -d --name cognify-mongo -p 27017:27017 mongo
docker run -d --name cognify-redis -p 6379:6379 redis

# 3. sandbox images, once per machine
docker pull python:3.12-alpine
docker pull node:22-alpine
docker pull eclipse-temurin:21-jdk-alpine
docker pull gcc:14

# 4. seed the question bank (safe to re-run: upserts by title)
npm run seed:questions

# 5. start
npm run dev        # restarts on file changes
# or
npm start
```

Check it's up:

```bash
curl http://localhost:3000/health   # {"status":"ok"}
```

### Scripts

| Script | What it does |
|---|---|
| `npm start` | `node --env-file-if-exists=.env index.js` |
| `npm run dev` | Same, with `--watch` |
| `npm run seed:questions` | Upsert `scripts/data/questions.json` into MongoDB |
| `npm run build:questions` | Run every reference solution and starter in all 5 languages through Docker, then write `scripts/data/questions.json` |

---

## 🔧 Configuration

Environment variables are read from `server/.env` by [`src/config/index.js`](src/config/index.js). The server refuses to start without the two JWT secrets.

| Variable | Required | Default | Description |
|---|---|---|---|
| `JWT_ACCESS_SECRET` | ✅ | | Signs 15-minute access tokens |
| `JWT_REFRESH_SECRET` | ✅ | | Signs 7-day refresh tokens |
| `PORT` | | `3000` | HTTP and Socket.io port |
| `CORS_ORIGIN` | | `http://localhost:5173` | The one browser origin allowed to send cookies (can't be `*`) |
| `MONGODB_URI` | | `mongodb://127.0.0.1:27017/cognify` | MongoDB connection string |
| `REDIS_URL` | | `redis://127.0.0.1:6379` | Redis connection string |
| `SMTP_URL` | | | Sends the password reset mail (`smtp://USER:PASSWORD@HOST:587`). Empty: the mail is printed to the server console in dev |
| `MAIL_FROM` | | `Cognify <no-reply@localhost>` | Sender of that mail |
| `GEMINI_API_KEY` | | | Enables the interviewer, stuck detection and evaluation |
| `GEMINI_FAST_MODEL` | | `gemini-3.5-flash-lite` | Stuck detection; fallback for the main model |
| `GEMINI_MAIN_MODEL` | | `gemini-3.5-flash` | Interviewer and evaluation; fallback for the fast model |
| `NODE_ENV` | | | `production` marks auth cookies `Secure` |

Detection tuning (weights, thresholds, intervals, observation window) is deliberately **not** in env vars. It lives in [`src/config/defaults.js`](src/config/defaults.js) because the RL feedback loop is meant to adjust it.

---

## 📏 Operations and limits

| Limit | Value | Where |
|---|---|---|
| JSON body | 1 MB | `app.js` |
| Code per payload | 50,000 chars | `sessions.validation.js` |
| Telemetry items per batch | 500 per array | `sessions.validation.js` |
| Concurrent sandbox runs | 4 per server | `execution.sandbox.js` |
| Runs per session at a time | 1 | `execution.socket.js` |
| Program output | 1 MB | `execution.sandbox.js` |
| Message shown to the candidate | 5,000 chars (errors) · 1,500 chars (interviewer) | test runner · guard |
| LLM timeout | 10 s per model (30 s for evaluation) | `shared/llm/client.js` |
| Login/register/password reset | 10 per 15 min per IP | `auth.routes.js` |

**Restarts.** Interview state lives in memory, with a copy in MongoDB: the write buffer stores telemetry, and every 5 seconds a checkpoint stores the rest (current code, counters, recent chat) in the session's `live` field. On `SIGTERM` or `SIGINT` the server writes both one last time, closes Socket.io and the HTTP server, then disconnects MongoDB and Redis. A 15-second guard forces an exit if anything hangs. On the next start `resumeInterviews` loads every active interview and its current problem back and restarts the timer; the clock is not paused, so a problem whose time ran out during the downtime ends as `timeout` right away. After a crash at most the last 5 seconds of state are missing. A problem that can't be restored ends as `interrupted`.

**Scaling notes.** Live session state, the interviewer queue, the sandbox concurrency limit and the event bus are in-process by design, which keeps a single instance simple and cheap. Running several instances means moving them to Redis (and the sandbox queue to BullMQ). These spots are marked as `shortcut:` comments in the code.

---

## 🗂️ Project structure

```text
server/
├── index.js                  # entry: Mongo + Redis, background loops, resume after a restart, HTTP server, graceful shutdown
├── .env.example
├── docs/
│   ├── api.md                # REST + Socket.io reference
│   └── execution.md          # Docker sandbox internals and harness contract
├── scripts/
│   ├── seedQuestions.js      # npm run seed:questions
│   ├── buildQuestions.js     # npm run build:questions
│   ├── data/questions.json   # generated question bank
│   └── questions/            # problem sources, type coverage, per-language harness generators
└── src/
    ├── app.js                # Express app: middleware and routes
    ├── socket.js             # Socket.io server and handshake auth
    ├── config/
    │   ├── index.js          # env vars
    │   └── defaults.js       # detection tuning
    ├── modules/              # one folder per domain: *.routes / *.controller / *.service / *.model / *.socket
    │   ├── auth/             # register, login, password reset, tokens, cookies, requireAuth / requireRole
    │   ├── users/            # User model and lookups
    │   ├── questions/        # question catalogue
    │   ├── sessions/         # lifecycle, in-memory store, timer, telemetry write buffer, restart checkpoints
    │   ├── execution/        # Docker sandbox and test runner
    │   ├── interviewer/      # priority queue, prompts, prompt guard, transcript
    │   ├── detection/        # heuristics, SLM check, 30 s snapshot loop, trajectory
    │   ├── feedback/         # RL scoring of proactive hints
    │   └── evaluation/       # end-of-interview summary and rating
    └── shared/
        ├── db/  redis/       # connections
        ├── llm/              # Gemini client with model fallback
        ├── mail/             # SMTP sender for the password reset mail
        ├── events/           # in-process event bus
        ├── errors/           # AppError and subclasses
        ├── middleware/       # validate (Zod), errorHandler
        └── socket/           # safe() wrapper for socket handlers
```

---

## 🧪 Testing

```bash
npm test
```

Uses Node's built-in test runner, no extra dependencies. The suite covers:

- **Auth**: input validation, access-token signing and verification, the `requireAuth` / `requireRole` middleware (missing, expired and forged tokens), bcrypt hashing.
- **Password reset**: the token works once and is not stored in the clear; the new password follows the register rules. Redis is replaced by a fake here.
- **Restart and timeout**: a running problem is restored from its MongoDB document with its clock, a clock that ran out during the downtime fires at once, and a timeout grades the code in the editor. MongoDB and the test runner are replaced by fakes here.
- **Test runner**: output comparison (float tolerance, order-insensitive arrays), hidden-test redaction and the mapping of every sandbox failure to a status. The Docker sandbox is replaced by a fake here.
- **API**: `/health`, request validation and CORS, through the real Express app.
- **Sandbox integration**: a real Two Sum solution run against the question bank's harness in Docker. Skipped when Docker or `python:3.12-alpine` isn't available.

CI runs the suite on every push (see `.github/workflows/ci.yml`). The question build is still the strongest end-to-end check, since it runs every reference solution and starter skeleton in all five languages through the real sandbox:

```bash
npm run build:questions
```

---

## 🗺️ Roadmap

- [x] Tests for auth and the test runner, plus CI
- [ ] Unit tests for the detection heuristics and prompt guard
- [ ] Offline tuning of detection weights from `rl_feedback`
- [ ] Session state, interviewer queue and event bus on Redis; sandbox queue on BullMQ
- [x] Dockerfile and Docker Compose for one-command setup
- [ ] OpenAPI spec generated from the Zod schemas
- [ ] Structured logging and metrics (LLM latency, fallback rate, sandbox queue depth)

---

<div align="center">

Built by **Jatin Rawal** ·
<a href="https://www.linkedin.com/in/jatin-rawal-b30796326/">LinkedIn</a> ·
<a href="https://github.com/JatinRawal30">GitHub</a>

Released under the [MIT License](../LICENSE).

</div>
