# Decisions — ProiectWeb_2

<!-- graffino-agentic:begin v1 -->
> Constraints the code must obey. Status: `approved` (obey) · `proposed` (do not
> build on it) · `superseded-by <ID>` (kept to explain old code).
> Adding or changing an entry needs the user's OK (AGENTS.md → The gate).
<!-- graffino-agentic:end -->

## Index
- D-001 · Stack and local runtime
- D-002 · Production hosting and CI/CD
- D-003 · Versioned plain SQL migrations
- D-004 · Security baseline (auth, DB rate limit, fail-fast secrets, headers)
- D-005 · Design token system, hydrological semantics, and zero inline CSS/JS

---

## D-001 · Stack and local runtime
- **Status:** approved
- **Confirmed:** 2026-12-10
- **Rule:** Use Node.js (ESM, `>=22`, LTS 22 in Docker and CI) with Express and PostgreSQL 16. Local development runs PostgreSQL 16 (and the web service) via Docker Compose.
- **Why:** Selected in `docs/brief.md` to keep runtime, local setup, and production parity simple and reproducible (and aligned with `package.json` `engines` and `--env-file-if-exists`); resolves `Q-001`.
- **Evidence:** `docs/brief.md`, `package.json`, `docker-compose.yml`, `Dockerfile`.

## D-002 · Production hosting and CI/CD
- **Status:** approved
- **Confirmed:** 2026-12-10
- **Rule:** Deploy production to Render (Web Service, auto-deploy from `main`) backed by external persistent PostgreSQL on Neon. GitHub Actions CI runs on `push` and `pull_request` against a real `postgres:16` service container, executing lint, migrations, integration tests, `ledger-lint.py`, and `npm audit --omit=dev --audit-level=high`.
- **Why:** Ensures the app runs independently of the developer laptop with persistent storage and automated regression/security checks from day 1; resolves `Q-005`.
- **Evidence:** `docs/brief.md`, `.github/workflows/ci.yml`, `docs/DEPLOY.md`, `scripts/smoke.sh`.

## D-003 · Versioned plain SQL migrations
- **Status:** approved
- **Confirmed:** 2026-12-10
- **Rule:** Store schema changes as sequential plain SQL files in `migrations/` (e.g., `001_init.sql`), tracked in `schema_migrations`, and apply them idempotently via `npm run migrate` and before server start/deploy.
- **Why:** Provides deterministic, auditable database evolution without ORM abstraction overhead (`TECH-02`).
- **Evidence:** `migrations/001_init.sql`, `src/db/migrate.js`, `package.json`, `Dockerfile`.

## D-004 · Security baseline (auth, DB rate limit, fail-fast secrets, headers)
- **Status:** approved
- **Confirmed:** 2026-12-10
- **Rule:** Enforce fail-fast env validation (`DATABASE_URL` and `SESSION_SECRET` required with zero fallback secrets; `SESSION_SECRET` >= 32 chars in production; `BASE_URL` normalized and double-protocol URLs rejected). Hash passwords with `crypto.scryptSync` + per-user random salt, sign sessions with HMAC-SHA256 in `HttpOnly; SameSite=Lax` (`Secure` in prod) cookies (`p36_session`), enforce server-side RBAC (`401`/`403`) for `abonat` and `admin`, persist login rate limiting in PostgreSQL (`login_rate_limits`, default 5 failed attempts / 15 min), set `trust proxy = 1`, and use Helmet with strict CSP and HSTS in production.
- **Why:** Incorporates Proiect I security lessons (`SEC-01`..`SEC-05`) from commit 1.
- **Evidence:** `docs/brief.md`, `src/config.js`, `src/auth/password.js`, `src/auth/session.js`, `src/auth/rateLimit.js`, `src/middleware/auth.js`, `src/app.js`.


## D-005 · Design token system, hydrological semantics, and zero inline CSS/JS
- **Status:** approved
- **Confirmed:** 2026-12-10
- **Rule:** All P36 UI mocks and application HTML must use only the approved Light/Dark design tokens in `docs/design/DESIGN.md` (`prefers-color-scheme: dark` + manual `html[data-theme]` toggle, ≥ 4.5:1 text contrast, ≥ 3:1 UI/focus contrast, ≥ 44px `--touch-min` hit targets, tabular numerals, and INHGA/ABA Olt semantic statuses `normal`, `atentie`, `inundatie`, `pericol`, `stale` paired with geometric symbols and Romanian labels). Never write inline `style="..."` attributes, inline `<script>` blocks, or inline event handlers (`onclick=...`); keep all styling in external CSS stylesheets and interactivity in external CSP-safe scripts.
- **Why:** Guarantees accessible hydrological warning readability across Light/Dark themes and mobile/desktop viewports while staying compatible with `D-004` strict Helmet CSP.
- **Evidence:** `docs/design/DESIGN.md`, `docs/design/registry.yaml`, `docs/design/mocks/mock-theme.css`, `docs/design/mocks/mock-preview.js`, `docs/design/mocks/DS-02.html`, `docs/design/mocks/DS-04.html`.
