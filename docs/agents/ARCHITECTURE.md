# Architecture — ProiectWeb_2

<!-- graffino-agentic:begin v1 -->
> How this repo is built, generated from the code at backfill and kept current by
> whoever changes the structure. The code wins: when this page is wrong, fix it.
<!-- graffino-agentic:end -->

## Overview
Visual web application for **P36 · Cotele râurilor și alerte de inundații** (Județul Sibiu / Bazinul hidrografic Olt), built with Node.js (ESM), Express, and PostgreSQL 16 (`D-001`). Currently implements the Phase A+B deployable skeleton (health check, authentication, RBAC, DB-backed rate limiting, migrations, Docker, and CI).

## Parts
| Part | Path | Responsibility | Talks to |
|---|---|---|---|
| Config | `src/config.js` | Fail-fast env loading, `BASE_URL` normalization | Process env |
| DB Layer | `src/db/pool.js`, `migrate.js`, `seed.js` | Pool setup, versioned SQL migrations, idempotent test seed | PostgreSQL 16 |
| Auth & Rate Limit | `src/auth/password.js`, `session.js`, `rateLimit.js`, `src/middleware/auth.js` | `scrypt` password hashing, HMAC cookies, DB rate limit, RBAC (`401`/`403`) | PostgreSQL (`users`, `login_rate_limits`) |
| HTTP App & Views | `src/app.js`, `src/server.js`, `src/routes/*`, `src/public/*` | Express wiring, Helmet CSP/HSTS, `/health`, `/`, `/login`, `/api/auth/*`, `/api/me`, `/api/admin/ping` | Auth & DB layers |
| Ops & Verification | `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`, `scripts/smoke.sh`, `docs/DEPLOY.md` | Local Docker, CI on `postgres:16`, Render + Neon deploy, live smoke checks | HTTP App, PostgreSQL |

## Data flow
1. HTTP request enters Express (`trust proxy = 1`, Helmet CSP/HSTS).
2. `attachUser` verifies optional HMAC-signed `p36_session` cookie.
3. `GET /health` runs `SELECT 1` on PostgreSQL (`200` or `503`).
4. `POST /api/auth/login` checks `login_rate_limits` in PostgreSQL (`429` if exceeded), validates password via `scryptSync` + `timingSafeEqual`, resets/increments failure row, and sets `HttpOnly; SameSite=Lax` cookie (`Secure` in prod).
5. Protected API routes enforce `requireAuth` (`401`) and `requireRole('admin')` (`403`).

## State and storage
| What | Where | Owner | Notes |
|---|---|---|---|
| Applied migrations | PostgreSQL `schema_migrations` | `src/db/migrate.js` | Tracks `migrations/*.sql` versions |
| User accounts | PostgreSQL `users` | `migrations/001_init.sql` | Roles: `abonat`, `admin`; salted `scrypt` hashes |
| Login rate limits | PostgreSQL `login_rate_limits` | `src/auth/rateLimit.js` | Persisted across restarts (not in-memory) |
| Session token | Browser cookie `p36_session` | `src/auth/session.js` | Stateless HMAC-SHA256 signed payload |

## Configuration
| Name | Where set | Used by | Notes |
|---|---|---|---|
<!-- names only, never values -->
| `NODE_ENV` | Runtime / Docker / Render | `src/config.js`, `src/app.js`, `src/auth/session.js` | Controls prod strictness, HSTS, `Secure` cookie |
| `PORT` | Runtime / Docker / Render | `src/config.js`, `src/server.js` | HTTP listen port (default `3000`) |
| `DATABASE_URL` | `.env` / Render / CI | `src/config.js`, `src/db/pool.js` | Required PostgreSQL connection string |
| `SESSION_SECRET` | `.env` / Render / CI | `src/config.js`, `src/auth/session.js` | Required HMAC key (>=32 chars in prod); no fallback |
| `BASE_URL` | `.env` / Render | `src/config.js` | Normalized external origin; double-protocol rejected |
| `SEED_ADMIN_USER`, `SEED_ADMIN_PASS` | `.env` / one-off seed | `src/db/seed.js` | Optional idempotent admin seed credentials |
| `SEED_SUBSCRIBER_USER`, `SEED_SUBSCRIBER_PASS` | `.env` / one-off seed | `src/db/seed.js` | Optional idempotent subscriber seed credentials |

## Build, deploy, runtime
- Local: `docker compose up -d db`, `npm run migrate`, `npm run seed`, `npm start` (or `docker compose up --build`).
- CI: `.github/workflows/ci.yml` on `push`/`pull_request` with real `postgres:16`.
- Production: Render Web Service (auto-deploy from `main`, runs migrations before start) + Neon PostgreSQL (`D-002`).

## Boundaries
External hydro data ingestion contracts (`INHGA` / `ABA Olt`) are out of scope for Phase A+B and will live in `CONTRACTS.md` once `Q-003` is finalized.
