# Deployment Guide — Render + Neon PostgreSQL (`P36`)

Production architecture (`D-002`):
- **Web Service:** Render (Docker runtime, auto-deploy from `main`)
- **Database:** Neon PostgreSQL (external persistent PostgreSQL 16 with TLS)
- **Migrations:** Executed automatically before server startup by `Dockerfile` (`node src/db/migrate.js && exec node src/server.js`)

## 1. Provision Neon PostgreSQL
1. Sign in to [Neon](https://neon.tech) and create a project (PostgreSQL 16, region close to EU/Render, e.g. `eu-central-1`).
2. Create or use the default database (e.g. `p36_hidro` / `neondb`).
3. Copy the PostgreSQL connection string (it must include `sslmode=require`, e.g. `postgresql://USER:PASS@HOST/DB?sslmode=require`).

## 2. Create Render Web Service
1. Sign in to [Render](https://render.com) → **New +** → **Web Service**.
2. Connect GitHub repository `Lavinia-Cristina/ProiectWeb_2`.
3. Configure service settings:
   - **Branch:** `main`
   - **Auto-Deploy:** `Yes` (every push to `main` redeploys automatically)
   - **Runtime:** `Docker` (uses the root `Dockerfile`)
   - **Health Check Path:** `/health`
4. Configure **Environment Variables** (never commit secrets):
   - `NODE_ENV` = `production`
   - `DATABASE_URL` = `<Neon connection string with ?sslmode=require>`
   - `SESSION_SECRET` = `<random secret of at least 32 chars, e.g. generated with openssl rand -hex 32>`
   - `CRON_SECRET` = `<random secret of at least 32 chars for POST /api/internal/ingest, generated with openssl rand -hex 32>`
   - `BASE_URL` = `https://<your-service>.onrender.com` (exact HTTPS origin, no trailing slash, no duplicate `https://https://`)
5. Trigger the first deploy. On startup, the container runs `node src/db/migrate.js` (creating `schema_migrations`, auth tables, and the 7 hydrological domain tables from `002_domain.sql`) and then starts `node src/server.js`.

## 3. Seed Test Accounts (One-Off, Idempotent)
Never hardcode passwords in code. Seed `abonat` and `admin` accounts once against the Neon database (either from Render Shell or locally with `DATABASE_URL` pointing to Neon):

```bash
DATABASE_URL="<neon-url>" \
SEED_ADMIN_USER="admin@p36.ro" \
SEED_ADMIN_PASS="<strong-admin-password>" \
SEED_SUBSCRIBER_USER="abonat@p36.ro" \
SEED_SUBSCRIBER_PASS="<strong-subscriber-password>" \
npm run seed
```

`npm run seed` is idempotent (`ON CONFLICT (username) DO NOTHING`) and skips accounts when `SEED_*` variables are not provided.

## 4. Verify Live Deployment (`scripts/smoke.sh`)
Run the smoke script against the live Render URL:

```bash
SMOKE_SUBSCRIBER_USER="abonat@p36.ro" \
SMOKE_SUBSCRIBER_PASS="<strong-subscriber-password>" \
SMOKE_ADMIN_USER="admin@p36.ro" \
SMOKE_ADMIN_PASS="<strong-admin-password>" \
bash scripts/smoke.sh https://<your-service>.onrender.com
```

Expected output: every check prints `PASS` (`/health` 200, `/login` 200, `/api/me` 401, `/api/admin/ping` 403 for `abonat` and 200 for `admin`).

## 5. Scheduled Live Ingestion Without Tunnel (`D-008`, `TECH-05`)
Live ingestion runs twice daily via GitHub Actions (`.github/workflows/ingest.yml`) against the Render Web Service without requiring the developer laptop:

1. In GitHub repository **Settings → Secrets and variables → Actions**, add:
   - `APP_BASE_URL` = `https://<your-service>.onrender.com`
   - `CRON_SECRET` = `<exact same >= 32-char secret configured on Render>`
2. Optionally seed the 6 verified Sibiu/Cibin/Hârtibaciu/Olt stations and 3 downstream localities once (`npm run seed:domain`), or trigger **Actions → Scheduled Hydrological Ingestion → Run workflow** (first run seeds stations automatically and backfills `pastDays=30` + `forecastDays=7` from Open-Meteo GloFAS plus INHGA warnings).
3. Verify read-only public endpoints:
   - `GET https://<your-service>.onrender.com/api/stations`
   - `GET https://<your-service>.onrender.com/api/warnings`
   - `GET https://<your-service>.onrender.com/api/data-quality`

## 6. Optional Alert Notification Channels (`D-009`, `DOD-04`, `SEC-06`)
Notification secrets are optional at boot and have zero fallbacks. Configure them only in Render **Environment Variables** (never commit values):

- **Telegram (`telegram` channel):**
  - `TELEGRAM_BOT_TOKEN` = `<bot token from @BotFather>`
- **Email (`email` channel — choose HTTPS API or SMTP):**
  - `ALERT_FROM_EMAIL` = `alerte@<your-domain>` (required when either email provider is set)
  - `RESEND_API_KEY` = `<Resend API key>` *(recommended on Render Free if outbound SMTP ports are restricted)*
  - `SMTP_URL` = `smtps://<user>:<pass>@<smtp-host>:465` *(or `smtp://...` for STARTTLS on port `587`)*

Verify delivery from `/alerte` (authenticated as `abonat` or `admin`) by adding a subscription and clicking **Trimite test**.
