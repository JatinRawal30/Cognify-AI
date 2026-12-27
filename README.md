<div align="center">

<img src="assets/cognify-banner.png" alt="Cognify: coding interviews, run by AI" width="100%" />

<h3>Practice coding interviews with an AI interviewer that's actually watching.</h3>

<p>
Cognify runs a full technical interview in the browser. It notices when you're stuck, asks the question a good interviewer would ask (never hands you the answer), runs your code in a locked-down sandbox, and writes you an honest evaluation when time's up.
</p>

<p>
<a href="#-demo"><b>Watch the demo</b></a> ·
<a href="#-how-it-works"><b>How it works</b></a> ·
<a href="#-architecture"><b>Architecture</b></a> ·
<a href="#-getting-started"><b>Run it locally</b></a>
</p>

<p>
<a href="https://github.com/JatinRawal30/Cognify-AI/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/JatinRawal30/Cognify-AI/actions/workflows/ci.yml/badge.svg" /></a>
</p>

<p>
<img alt="React" src="https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" />
<img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" />
<img alt="Node.js" src="https://img.shields.io/badge/Node.js_22-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" />
<img alt="Express" src="https://img.shields.io/badge/Express_5-000000?style=for-the-badge&logo=express&logoColor=white" />
<img alt="Socket.io" src="https://img.shields.io/badge/Socket.io-010101?style=for-the-badge&logo=socketdotio&logoColor=white" />
<br/>
<img alt="MongoDB" src="https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white" />
<img alt="Redis" src="https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white" />
<img alt="Docker" src="https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white" />
<img alt="Gemini" src="https://img.shields.io/badge/Google_Gemini-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white" />
<img alt="Monaco" src="https://img.shields.io/badge/Monaco_Editor-0078D4?style=for-the-badge&logo=visualstudiocode&logoColor=white" />
<img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-ffe27a?style=for-the-badge" />
</p>

</div>

---

## 🎬 Demo



https://github.com/user-attachments/assets/d529b87c-735b-40b9-ad7b-87cf7e4920b6



<div align="center">
<a href="assets/cognify-demo-1080p.mp4">
  <img src="assets/demo.gif" alt="Cognify detects the candidate is stuck and the interviewer asks a guiding question" width="85%" />
</a>
<br/>
<sub>Stuck score climbs, a second model confirms, and the interviewer steps in with a question instead of the answer. <a href="assets/cognify-demo-1080p.mp4">Full 60-second demo (MP4)</a></sub>
</div>

---

## 📌 Table of contents

- [Why Cognify](#-why-cognify)
- [Highlights](#-highlights)
- [Screenshots](#-screenshots)
- [How it works](#-how-it-works)
- [Architecture](#-architecture)
- [Engineering deep dives](#-engineering-deep-dives)
- [Tech stack](#-tech-stack)
- [Getting started](#-getting-started)
- [Project structure](#-project-structure)
- [Roadmap](#-roadmap)
- [Contributing](#-contributing)
- [Author](#-author)

---

## 💡 Why Cognify

Most coding practice platforms only grade your **final answer**. A real interviewer watches **how you get there**: whether you plan before you type, how you react to a failing test, whether you go quiet for five minutes, and when a small nudge would unblock you.

Cognify recreates that. It streams editor telemetry to the server, turns it into a live **stuck score**, and only interrupts when a second model agrees you're actually stuck and not just thinking. When it speaks, it asks a question. At the end, you get a rating that reflects your process, not just pass/fail.

| Typical coding practice | Cognify |
|---|---|
| Pass/fail on hidden tests | Pass/fail **plus** how you worked: runs, hints needed, stuck moments, pastes, tab switches |
| You ask for a hint, you get the answer | The interviewer **asks a guiding question**; code in its replies is stripped server-side |
| Silent until you submit | Watches typing, pauses, undos and failed runs, and checks in when you stall |
| One problem, no clock | Timed interviews with multiple problems per level, like the real thing |

---

## ✨ Highlights

> The bits I'd point an engineer to first.

- **🧠 Three-tier stuck detection that keeps LLM costs down.** A pure-math heuristic scores 7 behavioural signals every 30 s (under 5 ms, zero cost). Only when the score enters a "warm zone" does a cheap fast model double-check, and only then does the interviewer model speak. By design that's about **5 to 10 LLM calls per 45-minute interview instead of ~90**.
- **🎯 "Thinking" vs "stuck" is a first-class problem.** A 90-second grace period, a 60-second cooldown, a 3-minute rolling window and a 3-minute post-hint observation period stop the interviewer from nagging someone who's simply reading or planning.
- **🔒 Hardened code sandbox.** Every run is a throwaway Docker container with `--network=none`, 256 MB memory (no swap), 0.5 CPU, 50 PIDs, read-only root FS, `nobody` user, all capabilities dropped, `no-new-privileges`, a 1 MB output cap and a double timeout (host timer plus in-container `timeout -s KILL`).
- **🛡️ Prompt-injection guard on both sides of the LLM.** Unicode-normalised regex checks on input (with a 5-minute cooldown), candidate text fenced in tagged data blocks the model is told to treat as data, JSON-only output, and a post-processor that strips fenced and indented code blocks from every reply.
- **⚡ Real-time without hammering the database.** Telemetry lands in in-memory session state instantly (that's what detection reads), while a write buffer flushes to MongoDB every 5 s with one batched `$push` per session, re-queuing in order on failure.
- **📬 Per-session priority queue for the interviewer.** `CANDIDATE_MESSAGE` > `CODE_RUN` > `PROACTIVE_GUIDANCE`, one LLM call in flight per session, and stale jobs are dropped (a new run comment replaces a waiting one; a candidate message cancels a pending hint).
- **🔁 Reinforcement-learning feedback loop (data collection).** After every proactive hint, the system observes the next 3 minutes and scores the hint +1 / 0 / −1 based on test progress, stuck-score recovery and how the candidate replied. Every record stores the weights and threshold in effect, ready for offline tuning.
- **🧯 Graceful degradation everywhere.** Gemini is optional: the fast and main models fall back to each other, detection falls back to the heuristic, the interviewer falls back to curated hint templates, and the evaluation falls back to a conservative, data-only report.
- **🔐 Production-grade auth.** JWT access + refresh tokens in `httpOnly` cookies, refresh-token rotation with **reuse detection** (a replayed token revokes every session for that user), bcrypt, Zod validation, rate-limited login/register and password reset by a single-use emailed link.
- **✅ A question bank that tests itself.** Each of the curated problems ships with a reference solution and starter code in **Python, JavaScript, Java, C and C++**; the build script runs every one of them through the Docker sandbox before writing the bank.

---

## 🖼️ Screenshots

<table>
  <tr>
    <td width="50%"><img src="assets/screenshots/landing.png" alt="Landing page" /><p align="center"><b>Landing page</b></p></td>
    <td width="50%"><img src="assets/screenshots/dashboard.png" alt="Dashboard" /><p align="center"><b>Dashboard</b>: pick a level and language, see your stats and the one thing to work on next</p></td>
  </tr>
  <tr>
    <td width="50%"><img src="assets/screenshots/interview-room.png" alt="Interview room" /><p align="center"><b>Interview room</b>: problem, Monaco editor with Run/Submit, and the interviewer chat</p></td>
    <td width="50%"><img src="assets/screenshots/history.png" alt="Interview history" /><p align="center"><b>History</b>: rating trend and every past interview with per-problem results</p></td>
  </tr>
</table>

<details>
<summary><b>Under the hood, visualised</b> (stills from the demo)</summary>
<br/>

| Stuck score from seven signals | Two checks before it speaks |
|---|---|
| <img src="assets/explainers/stuck-score.png" alt="Stuck score" /> | <img src="assets/explainers/escalation-gates.png" alt="Escalation gates" /> |
| **Ask for the answer, get a better question** | **Server guard strips code from replies** |
| <img src="assets/explainers/asks-not-tells.png" alt="Asks, not tells" /> | <img src="assets/explainers/code-guard.png" alt="Code guard" /> |

<p align="center"><img src="assets/explainers/evaluation.png" alt="What the evaluation looks at" width="70%" /></p>

</details>

---

## 🧭 How it works

### The candidate's journey

```mermaid
flowchart LR
    A["🏠 Dashboard<br/>pick level + language"] --> B["🧑‍💻 Interview room<br/>problem · editor · chat"]
    B --> C{"Run code"}
    C -->|"public tests"| B
    B --> D{"Submit"}
    D -->|"public + hidden tests"| E["Next problem"]
    E --> B
    D -->|"last problem<br/>or time's up"| F["📝 Evaluation<br/>rating · went well · to work on"]
    F --> G["📈 History + trends"]
```

| Level | Problems | Time limit |
|---|---|---|
| 🟢 Easy | 2 | 40 min |
| 🟡 Medium | 2 | 60 min |
| 🔴 Hard | 2 | 90 min |
| 🟣 Extreme | 2 | 120 min |

Languages: **Python · JavaScript · Java · C · C++**

### One interview, end to end

```mermaid
sequenceDiagram
    autonumber
    actor C as Candidate
    participant UI as React client
    participant WS as Socket.io server
    participant S as Session state (memory)
    participant D as Detection loop
    participant Q as Interviewer queue
    participant X as Docker sandbox
    participant G as Gemini

    C->>UI: Start interview
    UI->>WS: start-session
    WS->>S: create state, start timer
    WS-->>UI: session-created + welcome message

    loop every ~1 s while typing
        UI->>WS: telemetry (edits, line metrics, pastes, tab events)
        WS->>S: apply instantly
        Note over S: write buffer flushes to MongoDB every 5 s
    end

    C->>UI: Run
    UI->>WS: run-code
    WS->>X: code + harness, one container
    X-->>WS: per-test results (JSON)
    WS-->>UI: run-result
    WS->>Q: CODE_RUN (priority 2)

    loop every 30 s
        D->>S: compute stuck index S
        alt S in warm zone and not in grace/cooldown
            D->>G: fast model: stuck or thinking?
            G-->>D: { stuck: true }
            D->>Q: PROACTIVE_GUIDANCE (priority 1)
        end
    end

    C->>UI: "can you give me a hint?"
    UI->>WS: chat-message
    WS->>Q: CANDIDATE_MESSAGE (priority 3)
    Q->>G: main model, tiered context
    G-->>Q: { output_chat }
    Q-->>UI: interviewer-message (code stripped)

    C->>UI: Submit / time runs out
    UI->>WS: submit-code / end-session
    WS->>X: public + hidden tests
    WS->>G: final evaluation
    WS-->>UI: session-ended → results page
```

---

## 🏗️ Architecture

```mermaid
flowchart TB
    subgraph Browser["🖥️ Browser: React 19 + TypeScript + Vite"]
        direction LR
        Q["Question panel"]
        E["Monaco editor<br/>+ console / test results"]
        I["Interviewer chat"]
        T["TelemetryCollector<br/>keystrokes · pauses · undos<br/>pastes · tab switches"]
        E --> T
    end

    subgraph Server["⚙️ Node.js 22 process: Express 5 + Socket.io 4"]
        direction TB
        REST["REST API<br/>auth · questions · sessions"]
        SOCK["Socket handlers<br/>cookie-JWT handshake"]

        subgraph Core["Domain modules"]
            direction LR
            SES["Sessions<br/>in-memory state · timer<br/>write buffer"]
            DET["Detection<br/>heuristics → SLM<br/>30 s snapshot loop"]
            INT["Interviewer<br/>priority queue · prompts<br/>prompt guard"]
            EXE["Execution<br/>sandbox · test runner<br/>concurrency limit"]
            FB["Feedback<br/>RL hint scoring"]
            EV["Evaluation<br/>final rating"]
        end

        BUS(("In-process<br/>event bus"))
        LLM["LLM client<br/>fast ⇄ main fallback"]

        REST --> Core
        SOCK --> Core
        DET -- "intervention.needed" --> BUS
        BUS --> INT
        INT -- "intervention.delivered" --> BUS
        BUS --> FB
        SES -- "session.ended" --> BUS
        BUS --> EV
        DET --> LLM
        INT --> LLM
        EV --> LLM
    end

    Mongo[("🍃 MongoDB<br/>users · questions · sessions<br/>snapshots · chat logs · rl_feedback")]
    Redis[("🟥 Redis<br/>refresh-token allowlist")]
    Docker["🐳 Docker<br/>one container per run"]
    Gemini["✨ Google Gemini"]

    Browser <-- "WebSocket (cookies)" --> SOCK
    Browser -- "HTTPS (cookies)" --> REST
    SES --> Mongo
    DET --> Mongo
    FB --> Mongo
    REST --> Redis
    EXE --> Docker
    LLM --> Gemini
```

**Design choices worth calling out**

- **Modular monolith.** One Node.js process, one folder per domain (`routes / controller / service / model / socket`). Modules talk through a small in-process event bus instead of importing each other, so detection, interviewer, feedback and evaluation stay decoupled and can be split out later.
- **In-memory first, persist second.** Live interview state is the source of truth for real-time decisions; MongoDB gets batched writes, plus a checkpoint every 5 s that a restarted server resumes running interviews from. This keeps detection reads at memory speed and turns ~60 telemetry writes per session per minute into 12 batched ones.
- **Hidden tests never leave the server.** They're `select: false` in the schema, and the test runner nulls input, expected and actual output for hidden cases, so the client only learns pass/fail.

---

## 🔬 Engineering deep dives

### 1. Stuck detection pipeline

```mermaid
flowchart TD
    A["⏱️ Every 30 s, for each active session"] --> B["Tier 1: Heuristic engine<br/>pure functions, #lt;5 ms, no I/O"]
    B --> C["Stuck index S (0–100)<br/>from 7 weighted signals<br/>over a 3-min rolling window"]
    C --> G1{"In 90 s grace period,<br/>60 s cooldown, or<br/>3-min post-hint observation?"}
    G1 -->|yes| Z["💾 Save snapshot, wait"]
    G1 -->|no| D{"S vs threshold T<br/>easy 70 · medium 55 · hard 40"}
    D -->|"S #lt; T − 15 (calm)"| Z
    D -->|"S ≥ T − 15 (warm / breach)"| E["Tier 2: Fast LLM<br/>'stuck or thinking?'<br/>JSON + Zod-validated"]
    E -->|"stuck: false"| Z
    E -->|"LLM down"| F{"S #gt; T + 15?"}
    F -->|no| Z
    F -->|yes| H
    E -->|"stuck: true"| H["Tier 3: Interviewer<br/>help level 0–3 from S<br/>nudge → guide → direction"]
    H --> I["💬 Guiding question to candidate"]
    I --> J["🔁 RL observer: 3-min window<br/>reward +1 / 0 / −1"]
```

**The seven signals and their weights** (`server/src/config/defaults.js`):

```mermaid
pie showData title Stuck index weights (sum = 1.0)
    "Edit churn (rewrites)" : 25
    "Failed-run streak" : 20
    "Idle time" : 15
    "Long-pause outliers" : 10
    "Undo frequency" : 10
    "Typing-pace drop vs own baseline" : 10
    "Same-line oscillation" : 10
```

Each raw signal is scaled against a saturation point (for example 5 failed runs in a row = 100) and capped, so `S` always stays on a 0–100 scale. The typing-pace baseline is the candidate's own pace *before* the window, so a slowdown isn't diluted by itself. Thresholds are stricter for harder problems because struggle is expected there.

### 2. Sandboxed code execution

```mermaid
flowchart LR
    A["Candidate code"] --> B["+ per-language test harness"]
    B --> C{"Global slot free?<br/>(max 4 concurrent)"}
    C -->|wait| C
    C -->|go| D["Temp dir, mounted read-only<br/>at /work"]
    D --> E["docker run --rm<br/>--network=none<br/>--memory=256m (no swap)<br/>--cpus=0.5 · --pids-limit=50<br/>--read-only · tmpfs /tmp 64m<br/>--user nobody · --cap-drop ALL<br/>--security-opt no-new-privileges"]
    E --> F["Tests sent on stdin as JSON<br/>harness prints results on last line"]
    F --> G{"Outcome"}
    G --> H["✅ ok: per-test pass/fail<br/>float tolerance 1e-6<br/>order-insensitive arrays"]
    G --> I["compile_error · runtime_error"]
    G --> J["timeout · memory_limit (exit 137)<br/>output_limit (#gt;1 MB)"]
```

| Language | Image | Time limit |
|---|---|---|
| Python | `python:3.12-alpine` | 10 s |
| JavaScript | `node:22-alpine` | 10 s |
| Java | `eclipse-temurin:21-jdk-alpine` | 15 s (compile + run) |
| C | `gcc:14` (`-O2 -lm`) | 15 s (compile + run) |
| C++ | `gcc:14` (`-O2 -std=c++17`) | 15 s (compile + run) |

All tests run in **one** container per Run/Submit, compile errors are told apart from crashes with a dedicated exit code, and the candidate's own `print` output is separated from the harness results so debugging prints still show up in the console.

### 3. The interviewer: helpful, but never gives away the answer

```mermaid
flowchart LR
    M["Candidate message"] --> G1{"Injection cooldown<br/>or rate limit?"}
    G1 -->|yes| R1["Polite deflection"]
    G1 -->|no| G2{"Injection pattern?<br/>NFKC + zero-width stripped"}
    G2 -->|yes| R2["Decline + 5-min cooldown"]
    G2 -->|no| P["Priority queue<br/>3 · 2 · 1"]
    P --> B["Prompt builder<br/>tiered context per trigger<br/>candidate text fenced as data"]
    B --> L["Gemini (JSON mode)"]
    L --> S["Output guard<br/>parse output_chat<br/>strip fenced + indented code<br/>cap 1,500 chars"]
    S --> O["💬 Reply in chat"]
    L -.->|"fails"| F["Fallback:<br/>curated hint template"]
    F --> O
```

- **Progressive rate limit:** the first 15 messages go straight through, the next 10 need 30 s between them, and after that 60 s.
- **Tiered context:** a chat reply gets the code, recent history and line history; a run comment gets a smaller, focused prompt.
- **Help levels 0–3** map to "ask about their thinking", "nudge", "name the technique" and "describe the approach in words", always without code.

### 4. Evaluation and integrity signals

At the end of an interview a single main-model call writes first-person notes for a hiring team: a **summary, strengths, weaknesses and a rating** (`Strong Pass · Pass · Borderline · Fail`), validated with Zod. It sees test results (including hidden tests), runs and failures, time used, hints needed, the per-minute stuck trajectory, and **integrity signals**: pastes (with line and text) and tab switches (with how long the candidate was away). These are logged and weighed, not used to auto-fail. If the LLM is unavailable, a conservative data-only report is produced instead, which never awards Strong Pass.

### 5. Auth with refresh-token reuse detection

```mermaid
sequenceDiagram
    participant C as Client
    participant API as Auth API
    participant R as Redis
    C->>API: POST /api/auth/refresh (refresh cookie)
    API->>R: DEL refresh:userId:jti
    alt key existed (normal rotation)
        API->>R: SET refresh:userId:newJti (7 d)
        API-->>C: new access + refresh cookies
    else key already gone (token replayed)
        API->>R: revoke all refresh:userId:*
        API-->>C: 401 REFRESH_REUSED, cookies cleared
    end
```

---

## 🧰 Tech stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, React Router 7, Monaco Editor, react-resizable-panels, Socket.io client, CSS Modules |
| **Backend** | Node.js 22 (ES modules), Express 5, Socket.io 4, Zod, express-rate-limit |
| **Data** | MongoDB with Mongoose 9 (TTL on snapshots), Redis (refresh-token allowlist) |
| **AI** | Google Gemini REST API: a fast model for stuck detection, a main model for the interviewer and evaluation, each falling back to the other |
| **Execution** | Docker, one hardened throwaway container per run, 5 languages |
| **Auth & security** | JWT in `httpOnly` cookies, refresh rotation + reuse detection, bcrypt, prompt-injection guard |

---

## 🚀 Getting started

### Quick start with Docker (one command)

Needs only Docker (Docker Desktop on macOS/Windows).

```bash
git clone https://github.com/JatinRawal30/Cognify-AI.git
cd Cognify-AI
cp server/.env.example server/.env   # set JWT_ACCESS_SECRET and JWT_REFRESH_SECRET (and GEMINI_API_KEY if you have one)
docker compose up --build
```

Open **http://localhost:5173**. Compose starts MongoDB, Redis, the server and the client, seeds the question bank and pulls the sandbox language images (the first run downloads about 2 GB). The server reaches the host's Docker through `/var/run/docker.sock` to start the sandbox containers, so keep this setup to local development. Stop with `docker compose down` (add `-v` to also delete the database).

### Manual setup

#### Prerequisites

| Requirement | Notes |
|---|---|
| Node.js **22.9+** | The npm scripts use `node --env-file-if-exists` |
| MongoDB | Local or Atlas |
| Redis | Local or hosted |
| Docker | Daemon running, `docker` on the `PATH` of the shell that starts the server |
| Gemini API key | Optional. Without it the app still runs, using heuristics and hint templates |

#### 1. Clone and pull the sandbox images

```bash
git clone https://github.com/JatinRawal30/Cognify-AI.git
cd Cognify-AI

# one-time, so the first Run doesn't wait on a big download
docker pull python:3.12-alpine
docker pull node:22-alpine
docker pull eclipse-temurin:21-jdk-alpine
docker pull gcc:14
```

#### 2. Start MongoDB and Redis

```bash
docker run -d --name cognify-mongo -p 27017:27017 mongo
docker run -d --name cognify-redis -p 6379:6379 redis
```

#### 3. Server

```bash
cd server
npm install
cp .env.example .env        # then fill in the values below
npm run seed:questions      # upserts the question bank (safe to re-run)
npm run dev                 # http://localhost:3000, check with: curl localhost:3000/health
```

#### 4. Client

```bash
cd ../client
npm install
cp .env.example .env        # optional: VITE_API_URL if the server isn't on http://localhost:3000
npm run dev                 # http://localhost:5173
```

#### Environment variables (`server/.env`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `JWT_ACCESS_SECRET` | ✅ | | Signs 15-minute access tokens |
| `JWT_REFRESH_SECRET` | ✅ | | Signs 7-day refresh tokens |
| `PORT` | | `3000` | HTTP + Socket.io port |
| `CORS_ORIGIN` | | `http://localhost:5173` | The one browser origin allowed to send cookies |
| `MONGODB_URI` | | `mongodb://127.0.0.1:27017/cognify` | MongoDB connection string |
| `REDIS_URL` | | `redis://127.0.0.1:6379` | Redis connection string |
| `SMTP_URL` | | | Sends the password reset mail (`smtp://USER:PASSWORD@HOST:587`). Empty: the mail is printed to the server console in dev |
| `MAIL_FROM` | | `Cognify <no-reply@localhost>` | Sender of that mail |
| `GEMINI_API_KEY` | | | Enables the LLM interviewer, detection and evaluation |
| `GEMINI_FAST_MODEL` | | `gemini-3.5-flash-lite` | Stuck detection |
| `GEMINI_MAIN_MODEL` | | `gemini-3.5-flash` | Interviewer replies and evaluation |
| `NODE_ENV` | | | `production` marks auth cookies `Secure` |

Generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Detection tuning (weights, thresholds, intervals) lives in [`server/src/config/defaults.js`](server/src/config/defaults.js), not in env vars, because the RL feedback loop is meant to adjust it.

### Useful scripts

| Where | Script | What it does |
|---|---|---|
| server | `npm run dev` | Start with file watching |
| server | `npm test` | Unit tests (auth, password reset, test runner, restart recovery, API) plus a real sandbox run when Docker is available |
| server | `npm run seed:questions` | Upsert the question bank into MongoDB |
| server | `npm run build:questions` | Run every reference solution and starter in all 5 languages through Docker, then write the bank |
| client | `npm run dev` / `build` / `lint` | Vite dev server, production build, ESLint |
| client | `npm run check:telemetry` | Sanity checks for the telemetry maths |

> 📚 Full API reference (every REST endpoint and Socket.io event, payloads and error codes): [`server/docs/api.md`](server/docs/api.md). Sandbox internals and the harness contract: [`server/docs/execution.md`](server/docs/execution.md).

---

## 🗂️ Project structure

```text
Cognify-AI/
├── client/                         # React + TypeScript (Vite)
│   └── src/
│       ├── features/
│       │   ├── auth/               # login, register, password reset, auth context, route guard
│       │   ├── dashboard/          # level picker, stats, last-evaluation note
│       │   ├── home/               # landing page
│       │   ├── interview/          # room layout, editor, console, chat, timer
│       │   │   ├── telemetry.ts    # TelemetryCollector: pure maths, testable alone
│       │   │   ├── useTelemetry.ts # batches and sends every second
│       │   │   └── useInterviewSession.ts
│       │   └── results/            # evaluation and history
│       └── shared/                 # API client, types, UI bits
│
└── server/                         # Node.js + Express + Socket.io
    ├── docs/                       # api.md, execution.md
    ├── scripts/
    │   ├── questions/              # question sources + per-language harness generators
    │   ├── buildQuestions.js       # validates every solution in Docker
    │   └── seedQuestions.js
    └── src/
        ├── modules/
        │   ├── auth/               # JWT, cookies, rotation, reuse detection
        │   ├── sessions/           # lifecycle, in-memory store, timer, write buffer
        │   ├── detection/          # heuristics, SLM check, 30 s snapshot loop
        │   ├── interviewer/        # priority queue, prompts, prompt guard
        │   ├── execution/          # Docker sandbox, test runner
        │   ├── feedback/           # RL hint scoring
        │   ├── evaluation/         # end-of-interview report
        │   ├── questions/  users/
        └── shared/                 # llm client, event bus, errors, middleware, db, redis, mail
```

---

## 🗺️ Roadmap

- [x] Real-time telemetry and three-tier stuck detection
- [x] Hardened Docker sandbox for 5 languages
- [x] LLM interviewer with prompt guard and graceful fallbacks
- [x] Multi-problem timed interviews with evaluation and history
- [x] RL feedback data collection for every proactive hint
- [ ] Offline tuning of detection weights from the RL feedback data
- [ ] Move session state, interviewer queue and sandbox queue to Redis / BullMQ for horizontal scaling
- [x] Automated tests and CI for auth and the test runner
- [ ] Unit tests for the detection heuristics and prompt guard
- [x] Docker Compose for one-command local setup
- [ ] Voice mode: talk through your approach out loud
- [ ] Recruiter view: shareable interview reports, building on the code replay
- [ ] More problems and system-design rounds

---

## 🤝 Contributing

Contributions are welcome, and adding an interview problem is a good first one. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup, checks and pull requests.

---

## 👤 Author

<table>
  <tr>
    <td>
      <b>Jatin Rawal</b><br/>
      Designed and built Cognify end to end: product, frontend, backend, detection pipeline and sandbox.<br/><br/>
      <a href="https://www.linkedin.com/in/jatin-rawal-b30796326/"><img alt="LinkedIn" src="https://img.shields.io/badge/LinkedIn-Jatin_Rawal-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white" /></a>
      <a href="https://github.com/JatinRawal30"><img alt="GitHub" src="https://img.shields.io/badge/GitHub-JatinRawal30-181717?style=for-the-badge&logo=github&logoColor=white" /></a>
    </td>
  </tr>
</table>

If you found this interesting, a ⭐ on the repo is appreciated, and I'm always happy to talk about the design decisions behind it.

## 📄 License

Released under the [MIT License](LICENSE).
