# Architecture — ProiectWeb_2

<!-- graffino-agentic:begin v1 -->
> How this repo is built, generated from the code at backfill and kept current by
> whoever changes the structure. The code wins: when this page is wrong, fix it.
<!-- graffino-agentic:end -->

## Overview
Visual web application for **P36 · Cotele râurilor și alerte de inundații** (Râul Cibin și afluenții săi din Județul Sibiu / Bazinul hidrografic Olt), built with Node.js (ESM), Express, and PostgreSQL 16 (`D-001`). Includes the Phase A+B deployable skeleton (auth, RBAC, DB-backed rate limiting, Helmet CSP/HSTS, migrations, Docker, CI), the 9-table relational domain schema (`migrations/002_domain.sql`, `D-006`, `D-007`), and the pure-function hydrological Twist engine (`src/domain/twist.js`).

## Parts
| Part | Path | Responsibility | Talks to |
|---|---|---|---|
| Config | `src/config.js` | Fail-fast env loading, `BASE_URL` normalization, optional `CRON_SECRET` & notification channel validation | Process env |
| DB Layer | `src/db/pool.js`, `migrate.js`, `seed.js`, `seedDomain.js`, `queries.js`, `migrations/*.sql` | Pool setup, versioned SQL migrations (`001_init.sql`, `002_domain.sql`), idempotent user & domain seeds, shared queries | PostgreSQL 16 |
| Auth & Rate Limit | `src/auth/password.js`, `session.js`, `rateLimit.js`, `src/middleware/auth.js` | `scrypt` password hashing, HMAC cookies, DB rate limit, RBAC (`401`/`403`) | PostgreSQL (`users`, `login_rate_limits`) |
| Hydrological Domain | `src/domain/twist.js`, `src/domain/stationMetrics.js` | Pure hysteresis (`TWIST-01`), uneven/gappy rapid-rise (`TWIST-02`), downstream propagation (`TWIST-03`), 6h/12h/24h trends, pure CSP-safe SVG charts | Pure functions (zero I/O) |
| Live Ingestion | `src/ingest/openMeteoFlood.js`, `inhgaWarnings.js`, `abaOltArchive.js`, `runner.js`, `time.js` | Isolated per-source parsers, `ingestion_runs` audit, Europe/Bucharest UTC conversion | Open-Meteo Flood, INHGA (`hidro.ro`), ABA Olt archive PDFs, PostgreSQL |
| Alert Delivery | `src/alerts/notifier.js`, `src/alerts/evaluator.js` | Twist alert evaluation, atomic `dedup_key` deduplication, Telegram Bot API & Email (Resend/SMTP) dispatch with `SEC-06` redaction | PostgreSQL (`subscriptions`, `alerts`), Telegram API, Resend / SMTP |
| HTTP App & Views | `src/app.js`, `src/server.js`, `src/routes/*`, `src/views/layout.js`, `src/public/*` | Express wiring, Helmet CSP/HSTS, SSR screens (`DS-01`..`DS-07`), public/subscriber/admin APIs (`C-004`, `C-005`) | Auth, Domain, Ingestion, Alerts & DB layers |
| Ops & Verification | `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`, `.github/workflows/ingest.yml`, `scripts/smoke.sh`, `docs/DEPLOY.md` | Local Docker, CI on `postgres:16`, scheduled ingestion without tunnel, Render + Neon deploy | HTTP App, PostgreSQL |

## Entity-Relationship Diagram (PostgreSQL — 9 relational tables)

```mermaid
erDiagram
    users ||--o{ subscriptions : creates
    stations ||--o{ stations : upstream_of
    stations ||--o{ localities : serves
    stations ||--o{ measurements : records
    stations ||--o{ subscriptions : watched_by
    stations ||--o{ alerts : triggers
    localities ||--o{ subscriptions : watched_by
    localities ||--o{ alerts : notifies
    subscriptions ||--o{ alerts : delivers_to
    ingestion_runs ||--o{ measurements : produces
    ingestion_runs ||--o{ official_warnings : produces

    users {
        bigserial id PK
        text username UK
        text password_hash
        text role
        timestamptz created_at
    }

    login_rate_limits {
        text key PK
        integer attempts
        timestamptz window_expires_at
    }

    stations {
        bigserial id PK
        text slug UK
        text external_code UK
        text name
        text river_name
        text county
        text basin
        double latitude
        double longitude
        integer ca_cm
        integer ci_cm
        integer cp_cm
        integer hysteresis_drop_cm
        integer hysteresis_hold_hours
        bigint upstream_station_id FK
    }

    localities {
        bigserial id PK
        text slug UK
        text name
        text county
        text river_name
        bigint reference_station_id FK
        integer propagation_delay_minutes
        jsonb emergency_contacts_json
    }

    ingestion_runs {
        bigserial id PK
        text source_code
        timestamptz started_at
        timestamptz finished_at
        text status
        integer records_fetched
        integer records_upserted
        text fixture_sha256
    }

    measurements {
        bigserial id PK
        bigint station_id FK
        timestamptz measured_at UK
        text source_code UK
        integer level_cm
        numeric discharge_m3s
        boolean is_forecast
        bigint ingestion_run_id FK
    }

    official_warnings {
        bigserial id PK
        text external_id UK
        text source_code
        text severity
        text title
        timestamptz starts_at
        timestamptz ends_at
        bigint ingestion_run_id FK
    }

    subscriptions {
        bigserial id PK
        bigint user_id FK
        bigint station_id FK
        bigint locality_id FK
        text channel
        text destination
        text min_severity
        boolean is_active
    }

    alerts {
        bigserial id PK
        bigint station_id FK
        bigint locality_id FK
        bigint subscription_id FK
        text alert_type
        text severity
        text dedup_key UK
        text explanation
        timestamptz estimated_arrival_at
        text delivery_status
    }
```

## Data flow
1. HTTP request enters Express (`trust proxy = 1`, Helmet CSP/HSTS).
2. `attachUser` verifies optional HMAC-signed `p36_session` cookie.
3. `GET /health` runs `SELECT 1` on PostgreSQL (`200` or `503`).
4. `POST /api/auth/login` checks `login_rate_limits` in PostgreSQL (`429` if exceeded), validates password via `scryptSync` + `timingSafeEqual`, resets/increments failure row, and sets `HttpOnly; SameSite=Lax` cookie (`Secure` in prod).
5. Protected API routes enforce `requireAuth` (`401`) and `requireRole('admin')` (`403`).
6. Hydrological evaluation runs through pure functions in `src/domain/twist.js` (`evaluateHysteresisState`, `detectRapidRise`, `computeDownstreamPropagation`) without mutating inputs or interpolating across large data gaps.

## State and storage
| What | Where | Owner | Notes |
|---|---|---|---|
| Applied migrations | PostgreSQL `schema_migrations` | `src/db/migrate.js` | Tracks `001_init.sql`, `002_domain.sql` |
| User accounts & rate limits | PostgreSQL `users`, `login_rate_limits` | `migrations/001_init.sql` | Roles: `abonat`, `admin`; persistent rate limit |
| Stations & localities | PostgreSQL `stations`, `localities` | `migrations/002_domain.sql` | Upstream→downstream graph, `CA/CI/CP`, hysteresis & propagation params |
| Measurements & ingestion audit | PostgreSQL `measurements`, `ingestion_runs` | `migrations/002_domain.sql` | Separate `level_cm` (negatives allowed) & `discharge_m3s`; `UNIQUE (station_id, measured_at, source_code)` |
| Official warnings | PostgreSQL `official_warnings` | `migrations/002_domain.sql` | INHGA `galben` / `portocaliu` / `rosu` warnings (`C-002`) |
| Subscriptions & alerts | PostgreSQL `subscriptions`, `alerts` | `migrations/002_domain.sql` | Email/Telegram targets, `dedup_key` uniqueness, propagation explanations |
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
| `CRON_SECRET` | Render / GitHub Actions Secrets | `src/config.js`, `src/routes/domain.js` | Optional at boot (`>=32` chars in prod when set); protects `POST /api/internal/ingest` |
| `TELEGRAM_BOT_TOKEN` | Render / `.env` | `src/config.js`, `src/alerts/notifier.js` | Optional Telegram Bot API token; never logged or exposed (`SEC-06`) |
| `RESEND_API_KEY`, `SMTP_URL`, `ALERT_FROM_EMAIL` | Render / `.env` | `src/config.js`, `src/alerts/notifier.js` | Optional email alert delivery credentials (`ALERT_FROM_EMAIL` required when a provider is set) |

## Build, deploy, runtime
- Local: `docker compose up -d db`, `npm run migrate`, `npm run seed`, `npm start` (or `docker compose up --build`).
- CI: `.github/workflows/ci.yml` on `push`/`pull_request` with real `postgres:16`.
- Production: Render Web Service (auto-deploy from `main`, runs migrations before start) + Neon PostgreSQL (`D-002`).

## Boundaries
Provided and external contracts are formally tracked in `docs/agents/CONTRACTS.md`:
- `C-001` — Open-Meteo Flood API (Copernicus EMS GloFAS v4, daily `m³/s` across 6 verified Sibiu/Cibin/Hârtibaciu/Olt cells).
- `C-002` — INHGA (`hidro.ro`) HTML warnings and daily narrative bulletins.
- `C-003` — ABA Olt historical daily hydro PDF format (`Raport zilnic date hidro`, archival reference for `CA/CI/CP`).
- `C-004` — Phase 2 ingestion trigger (`POST /api/internal/ingest`) and read-only domain APIs (`/api/stations`, `/api/warnings`, `/api/data-quality`).
- `C-005` — Phase 3 SSR screens (`DS-01`..`DS-07`), station/locality detail APIs, subscriber alerts/subscriptions APIs, and admin APIs.
