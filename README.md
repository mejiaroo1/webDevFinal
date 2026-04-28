# Clinic Appointment System

Production-shaped full-stack clinic scheduling website.

## Project layout

- `backend/`: Node.js + Express API
- `frontend/clinic-frontend/`: Angular frontend
- `db/`: PostgreSQL schema and seed SQL

## Prerequisites

- Node.js 22+
- PostgreSQL 14+ (local or hosted)

## Environment setup

Copy `backend/.env.example` to `backend/.env` and set at least:

- `DATABASE_URL=postgres://USER:PASSWORD@HOST:5432/DBNAME`
- `JWT_SECRET=<long-random-secret>`
- `FRONTEND_ORIGIN=http://localhost:4200` (for local Angular dev server only)

Optional:

- `DATABASE_SSL=true` for hosted Postgres setups that require SSL
- `JWT_EXPIRES_IN=7d`
- `JWT_COOKIE_MAX_AGE_MS=<milliseconds>` to override cookie lifetime
- `OPENAI_API_KEY=<your-openai-key>` to enable chatbot responses
- `OPENAI_MODEL=gpt-4o-mini` (or another chat-completions model)

## Local development (frontend + backend)

1) Install dependencies

```bash
cd backend && npm install
cd ../frontend/clinic-frontend && npm install
```

2) Initialize the database

```bash
cd backend
npm run db:setup
```

3) Run backend API

```bash
cd backend
npm run dev
```

4) Run Angular frontend

```bash
cd frontend/clinic-frontend
npm start
```

Local URLs:

- Frontend: `http://localhost:4200`
- API health: `http://localhost:4000/health`

## Production-style single-domain run

This project supports serving the Angular build from Express so the website and API are on one origin.

```bash
cd backend
npm run start:prod:build
```

What `start:prod:build` does:

- Builds Angular frontend (`frontend/clinic-frontend`)
- Starts Express in production mode
- Serves static frontend build + SPA fallback
- Keeps API routes under `/api/*`

If frontend build already exists and you only want to start the server:

```bash
cd backend
npm run start:prod
```

## Auth and routing behavior

- `/` redirects to `/login`
- `/register` creates a real patient account
- `/home` redirects authenticated users to their role dashboard
- Role dashboards:
  - `/admin`
  - `/doctor`
  - `/patient`
- Chatbot:
  - Patient chat uses `POST /api/chat`
  - If `OPENAI_API_KEY` is set, backend calls OpenAI chat completions
  - Chatbot can answer live operational questions via backend tools (for example doctor availability today)
  - Chatbot can read the logged-in patient's own appointments (upcoming, past, today, all)
  - Chatbot supports SESMag-aware persona mode: send `persona: "dav"` for plain-language, low-risk guidance
  - If not set (or provider call fails), backend returns a safe clinic fallback reply

## Security notes

- Authentication uses `httpOnly` session cookies with JWT.
- In production same-origin mode, cookies use `SameSite=Lax` and `Secure`.
- Keep `.env` local and never commit secrets (`backend/.gitignore` ignores `.env`).
- Rotate any previously exposed keys before deployment.

## Troubleshooting

- `db:setup` fails: verify `DATABASE_URL`, DB existence, and permissions.
- Frontend cannot reach API in dev: ensure backend is on `:4000` and Angular proxy is active.
- Hosted Postgres TLS errors: set `DATABASE_SSL=true`.
- `esbuild` platform mismatch (`win32-x64` vs `linux-x64`): run `npm install` inside `frontend/clinic-frontend` in the same environment (Windows terminal vs WSL) you use to build.
