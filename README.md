# Cognify Server

Backend for Cognify's AI-run coding interviews: a candidate solves a question in the browser while the server runs their code in Docker, tracks how stuck they are from editor telemetry, and has a Gemini-backed interviewer chat with them and grade them at the end. It is consumed by the Cognify web client over REST and Socket.io.

## Tech Stack & Architecture

- **Language:** JavaScript (ES modules) on Node.js
- **Framework:** Express 5 (REST) + Socket.io 4 (real-time interview events)
- **Database:** MongoDB via Mongoose 9
- **Cache / store:** Redis (refresh-token allowlist). Live interview state, the interviewer job queue and the event bus are in-process memory.
- **Authentication:** JWT access + refresh tokens in `httpOnly` cookies, passwords hashed with bcrypt, refresh-token rotation with reuse detection, rate-limited login/register
- **Validation:** Zod
- **Code execution:** throwaway Docker containers per run (`python`, `javascript`, `java`, `c`, `cpp`)
- **LLM:** Google Gemini REST API (a fast model for stuck detection, a main model for the interviewer and the final evaluation; each falls back to the other)

```mermaid
flowchart LR
    Client["Web client"]

    subgraph Server["Node.js process"]
        direction TB
        REST["Express REST<br/>cors · cookie-parser · json<br/>rate limit · requireAuth · validate"]
        WS["Socket.io<br/>cookie JWT handshake"]
        Modules["Modules<br/>auth · questions · sessions<br/>execution · interviewer<br/>detection · feedback · evaluation"]
        Mem["In-memory<br/>session store · interviewer queue<br/>event bus"]
        Err["errorHandler"]
        REST --> Modules
        WS --> Modules
        Modules <--> Mem
        REST --> Err
    end

    Mongo[("MongoDB")]
    Redis[("Redis<br/>refresh tokens")]
    Docker["Docker sandbox<br/>one container per run"]
    Gemini["Gemini API"]

    Client -- "HTTP + cookies" --> REST
    Client <-- "WebSocket + cookies" --> WS
    Modules --> Mongo
    Modules --> Redis
    Modules --> Docker
    Modules --> Gemini
```

## Prerequisites

| Requirement | Version / notes |
|---|---|
| Node.js | 22.9 or newer (the npm scripts use `node --env-file-if-exists`) |
| npm | Comes with Node.js |
| MongoDB | Reachable at `MONGODB_URI` |
| Redis | Reachable at `REDIS_URL` |
| Docker | Daemon running and `docker` on the `PATH` of the shell that starts the server. Used to run candidate code. |
| Gemini API key | Needed for the interviewer, stuck detection and evaluation. Without it the server still starts and those features fall back to templates and heuristics. |

Pull the sandbox images once per machine, otherwise the first run waits for a large download:

```bash
docker pull python:3.12-alpine
docker pull node:22-alpine
docker pull eclipse-temurin:21-jdk-alpine
docker pull gcc:14
```

## Local Setup & Running

All commands run from the `server/` directory.

```bash
# 1. Install dependencies
cd server
npm install

# 2. Create your env file and fill in at least the two JWT secrets
cp .env.example .env
# generate a secret:
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

# 3. Start MongoDB and Redis however you prefer, for example with Docker:
docker run -d --name cognify-mongo -p 27017:27017 mongo
docker run -d --name cognify-redis -p 6379:6379 redis

# 4. Seed the question bank (safe to re-run: upserts by title)
npm run seed:questions

# 5. Start the server
npm run dev     # restarts on file changes
# or
npm start
```

The server listens on `http://localhost:3000` by default. Check it with:

```bash
curl http://localhost:3000/health
```

There are no database migrations: Mongoose creates collections and indexes on first use. The only seed is the question bank.

To regenerate `scripts/data/questions.json` from `scripts/questions/bank.js` (needs Docker; runs every reference solution and starter skeleton in all five languages before writing anything):

```bash
npm run build:questions
```

The repository has no Dockerfile or Docker Compose file. The server itself runs directly on Node.js.

## Environment Variables

Read from `server/.env` (see `server/.env.example`) by `src/config/index.js`.

| Variable | Description | Required | Default |
|---|---|---|---|
| `JWT_ACCESS_SECRET` | Secret for signing 15-minute access tokens | Yes (server refuses to start) | none |
| `JWT_REFRESH_SECRET` | Secret for signing 7-day refresh tokens | Yes (server refuses to start) | none |
| `PORT` | HTTP and Socket.io port | No | `3000` |
| `CORS_ORIGIN` | The one browser origin allowed to call the API with cookies. Cannot be `*`. | No | `http://localhost:5173` |
| `MONGODB_URI` | MongoDB connection string | No | `mongodb://127.0.0.1:27017/cognify` |
| `REDIS_URL` | Redis connection string | No | `redis://127.0.0.1:6379` |
| `GEMINI_API_KEY` | Google Gemini API key | No (LLM features fall back without it) | none |
| `GEMINI_FAST_MODEL` | Model for stuck detection; fallback for the main model | No | `gemini-3.5-flash-lite` |
| `GEMINI_MAIN_MODEL` | Model for interviewer replies and evaluation; fallback for the fast model | No | `gemini-3.5-flash` |
| `NODE_ENV` | `production` marks auth cookies `Secure` (HTTPS only) | No | unset |

Detection tuning (weights, thresholds, intervals) is not configured through env vars. It lives in `src/config/defaults.js`.

## Authentication & Request Flow

Clients never send an `Authorization` header. Auth uses two `httpOnly`, `SameSite=Lax` cookies set by `register`, `login` and `refresh`:

| Cookie | Lifetime | Path | Contents |
|---|---|---|---|
| `accessToken` | 15 min | `/` | JWT `{ sub: userId, role }` |
| `refreshToken` | 7 days | `/api/auth` | JWT with a `jti`; the `jti` is stored in Redis as `refresh:<userId>:<jti>` |

- **REST:** `requireAuth` (`src/modules/auth/auth.middleware.js`) verifies `accessToken` and sets `req.user = { id, role }`. Failures return `401` with code `NO_TOKEN`, `TOKEN_EXPIRED` or `TOKEN_INVALID`. `requireRole(...roles)` exists for role checks (`candidate`, `admin`).
- **Socket.io:** the same cookie is verified once on the handshake (`src/socket.js`). Rejections arrive as `connect_error` with the same three codes.
- **Refresh:** `POST /api/auth/refresh` deletes the old `jti` from Redis and issues a new pair. If a refresh token is presented whose `jti` is already gone (reuse, likely theft), every refresh token for that user is revoked.
- **Rate limit:** `register` and `login` share a limit of 10 requests per 15 minutes per IP (in-memory, resets on restart). `trust proxy` is set to `1`, so behind one reverse proxy the limit is per client IP.
- Browsers must send requests with credentials (`fetch(..., { credentials: 'include' })`, `io(url, { withCredentials: true })`).

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant A as Express (requireAuth)
    participant S as Auth service
    participant R as Redis
    participant M as MongoDB

    C->>S: POST /api/auth/login {email, password}
    S->>M: find user, bcrypt compare
    S->>R: SET refresh:userId:jti (EX 7d)
    S-->>C: 200 {user} + Set-Cookie accessToken, refreshToken

    C->>A: GET /api/auth/me (cookie accessToken)
    A->>A: jwt.verify(accessToken)
    alt token valid
        A-->>C: 200 {user}
    else token expired
        A-->>C: 401 TOKEN_EXPIRED
        C->>S: POST /api/auth/refresh (cookie refreshToken)
        S->>R: DEL refresh:userId:jti
        alt key existed
            S->>R: SET refresh:userId:newJti
            S-->>C: 200 {user} + new cookies
            C->>A: retry original request
        else key already gone (reuse)
            S->>R: delete all refresh:userId:*
            S-->>C: 401 REFRESH_REUSED, cookies cleared
        end
    end
```

## API Endpoints

| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| GET | `/health` | Liveness check | No |
| POST | `/api/auth/register` | Create a candidate account and log in | No (rate-limited) |
| POST | `/api/auth/login` | Log in, set auth cookies | No (rate-limited) |
| POST | `/api/auth/refresh` | Rotate the refresh token, set new cookies | Refresh cookie |
| POST | `/api/auth/logout` | Revoke this refresh token, clear cookies | No |
| POST | `/api/auth/logout-all` | Revoke every refresh token of the user | Yes |
| GET | `/api/auth/me` | Current user | Yes |
| GET | `/api/questions` | Question catalogue, easy first | No |
| GET | `/api/questions/:id` | One question (no hidden tests or harnesses) | No |
| GET | `/api/interviews` | The user's interviews, newest first (`?page=&limit=`) | Yes |
| GET | `/api/interviews/:interviewId` | One interview with each problem's submissions and evaluation | Yes |
| GET | `/api/sessions` | The user's problem sessions, newest first (`?page=&limit=`) | Yes |
| GET | `/api/sessions/:sessionId` | One problem session with submissions and evaluation | Yes |
| GET | `/api/chat/:sessionId` | Interviewer chat transcript for one problem | Yes |

The interview itself runs over Socket.io on the same host and port. An interview is 2 problems on one clock, picked by level (easy 40 min, medium 1 h, hard 1.5 h, extreme 2 h) from questions the user hasn't solved yet; each problem is its own session. Client events: `start-interview`, `resume-interview`, `telemetry`, `run-code`, `submit-code`, `chat-message`, `end-session`. Server events: `session-created`, `session-resumed`, `timer-sync`, `run-result`, `submit-result`, `interviewer-message`, `session-ended`, `interview-ended`, `event-error`.

Errors use one shape: `{ "error": "message", "code": "MACHINE_CODE", "details": ... }` (`details` only on validation errors). 5xx errors return `{ "error": "Something went wrong" }`.

### Examples

Register (stores cookies in `cookies.txt`):

```bash
curl -i -c cookies.txt -X POST http://localhost:3000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Ada Lovelace","email":"ada@example.com","password":"engines1843"}'
```

```json
{
  "user": { "id": "6740f1c2a9e3b5d7f8c01234", "name": "Ada Lovelace", "email": "ada@example.com", "role": "candidate" }
}
```

Current user (sends the cookies back):

```bash
curl -b cookies.txt http://localhost:3000/api/auth/me
```

```json
{
  "user": { "id": "6740f1c2a9e3b5d7f8c01234", "name": "Ada Lovelace", "email": "ada@example.com", "role": "candidate" }
}
```

Question catalogue:

```bash
curl http://localhost:3000/api/questions
```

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

### Further documentation

There is no Swagger or `/docs` route. The full reference lives in the repo:

- [`server/docs/api.md`](server/docs/api.md): every REST endpoint and Socket.io event, payloads, error codes, flows and limits
- [`server/docs/execution.md`](server/docs/execution.md): how code runs in the Docker sandbox, limits and the harness contract

## Database Schema

MongoDB collections defined in `src/modules/*/*.model.js`. `snapshots`, `chat_logs` and `rl_feedback` link to a session by its UUID `sessionId` string, not by ObjectId. Snapshots expire after 30 days.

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

## Testing & Linting

There are no tests and no linter configured yet. The `test` script in `server/package.json` is the npm placeholder:

```bash
npm test   # prints "Error: no test specified" and exits 1
```

The closest thing to a test suite is the question build, which runs every reference solution and starter skeleton through the Docker sandbox and fails if any check fails:

```bash
npm run build:questions
```

Available scripts (`server/package.json`):

| Script | Command |
|---|---|
| `npm start` | `node --env-file-if-exists=.env index.js` |
| `npm run dev` | Same, with `--watch` |
| `npm run seed:questions` | Upsert `scripts/data/questions.json` into MongoDB |
| `npm run build:questions` | Validate the question bank in Docker and write `scripts/data/questions.json` |
| `npm test` | Placeholder, exits 1 |

## Project Structure

```text
server/
├── index.js                  # entry: connects Mongo + Redis, starts loops, HTTP server, graceful shutdown
├── .env.example
├── docs/
│   ├── api.md                # REST + Socket.io reference
│   └── execution.md          # Docker sandbox internals
├── scripts/
│   ├── seedQuestions.js      # npm run seed:questions
│   ├── buildQuestions.js     # npm run build:questions
│   ├── data/questions.json   # generated question bank
│   └── questions/            # question sources, type coverage, per-language harness generators
└── src/
    ├── app.js                # Express app: middleware and route mounting
    ├── socket.js             # Socket.io server and handshake auth
    ├── config/
    │   ├── index.js          # env vars
    │   └── defaults.js       # detection tuning
    ├── modules/              # one folder per domain: *.routes / *.controller / *.service / *.model / *.socket
    │   ├── auth/             # register, login, tokens, cookies, requireAuth / requireRole
    │   ├── users/            # User model and lookups
    │   ├── questions/        # question catalogue
    │   ├── sessions/         # interview lifecycle, in-memory store, timer, telemetry write buffer
    │   ├── execution/        # Docker sandbox and test runner
    │   ├── interviewer/      # LLM interviewer: priority queue, guard, prompts, chat transcript
    │   ├── detection/        # stuck index heuristics, SLM check, 30s snapshot loop
    │   ├── feedback/         # records whether proactive hints helped (RL feedback)
    │   └── evaluation/       # end-of-interview summary and rating
    └── shared/
        ├── db/               # Mongo connection
        ├── redis/            # Redis client
        ├── llm/              # Gemini client with model fallback
        ├── events/           # in-process event bus
        ├── errors/           # AppError and subclasses
        ├── middleware/       # validate (Zod), errorHandler
        ├── socket/           # safe() wrapper for socket handlers
        └── utils/            # logger
```
