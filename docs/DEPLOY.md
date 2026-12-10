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
   - `BASE_URL` = `https://<your-service>.onrender.com` (exact HTTPS origin, no trailing slash, no duplicate `https://https://`)
5. Trigger the first deploy. On startup, the container runs `node src/db/migrate.js` (creating `schema_migrations`, `users`, `login_rate_limits`) and then starts `node src/server.js`.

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
