# Cognify client

The browser app for [Cognify](../README.md): the homepage, login, the dashboard, the live interview and the results page. React 19, TypeScript and Vite, styled with CSS Modules.

It talks to the [server](../server/server-README.md) over REST (login, history, results) and Socket.io (the live interview). Every endpoint and event is described in [`server/docs/api.md`](../server/docs/api.md).

## Run it

The server has to be running first; see [Run it locally](../README.md#-getting-started) in the main README.

```bash
cp .env.example .env   # only needed if the server is not on http://localhost:3000
npm install
npm run dev            # http://localhost:5173
```

| Variable | Default | What it's for |
|---|---|---|
| `VITE_API_URL` | `http://localhost:3000` | Base URL of the server (REST and Socket.io), no trailing slash. Vite bakes it in at build time. |

The server only accepts cookies from one origin, its `CORS_ORIGIN`. If the client runs anywhere other than `http://localhost:5173`, set that variable on the server too.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server with hot reload |
| `npm run build` | Type-check (`tsc -b`), then build to `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm run lint` | ESLint |
| `npm run check:telemetry` | Sanity checks for the telemetry maths (runs in CI) |
| `npm run check:replay` | Sanity checks for the replay timeline (runs in CI) |
| `npm run check:dashboard` | Sanity checks for the dashboard statistics |

## Pages

| Path | Page | Login needed |
|---|---|---|
| `/` | Homepage | |
| `/login`, `/register` | Log in, create an account | |
| `/forgot-password`, `/reset-password?token=…` | Ask for a reset link, choose a new password | |
| `/dashboard` | Past interviews, ratings, start or resume an interview | yes |
| `/interview` | The live interview: question, editor, console, interviewer chat | yes |
| `/results/:interviewId` | The interviewer's notes, and a replay of the code with the stuck timeline, runs and conversation | yes |

Routes are in [`src/App.tsx`](src/App.tsx).

## Layout

```
src/
├── App.tsx            routes
├── main.tsx           entry: router and auth provider
├── index.css          design tokens (colours, type, motion) and resets
├── features/          one folder per page, with its components, styles and API calls
│   ├── auth/          login, register, password reset, RequireAuth, the auth context
│   ├── home/          the public homepage
│   ├── dashboard/     stats, rating chart, past interviews, start/resume
│   ├── interview/     editor, console, chat, countdown, telemetry, the socket hook
│   └── results/       the results page and the sessions/interviews API
└── shared/            api.ts (fetch + token refresh), types.ts, Logo, Avatar
```

Two things worth knowing before changing the interview page:

- **[`useInterviewSession.ts`](src/features/interview/useInterviewSession.ts)** owns the socket. It starts or resumes the interview, and resumes again on every reconnect, so a refresh, a dropped connection or a server restart puts the candidate back in the same problem.
- **[`telemetry.ts`](src/features/interview/telemetry.ts)** turns editor events into the batches the server's stuck detection reads. It has no React or DOM in it, which is why `npm run check:telemetry` can run it in plain Node.

Login is two httpOnly cookies set by the server, so there are no tokens in JavaScript. [`shared/api.ts`](src/shared/api.ts) sends them with every request and refreshes an expired login once before giving up.

## Docker

```bash
docker build -t cognify-client --build-arg VITE_API_URL=http://localhost:3000 .
docker run -p 5173:80 cognify-client
```

The image builds the app and serves `dist/` with nginx ([`nginx.conf`](nginx.conf) sends unknown paths to `index.html` for the router). `docker compose up` in the repository root does this for you.
