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
- D-006 · Multi-source hydrological data strategy and unit separation
- D-007 · Official station thresholds, gauge units, and Twist rules (hysteresis, gappy rapid-rise, propagation)
- D-008 · Scheduled live ingestion without tunnel, CRON_SECRET auth, and read-only domain APIs
- D-009 · Phase 3 SSR + CSP-safe SVG views, optional Email/Telegram alerts, deduplication, SEC-06 privacy, and INHGA WAF resilience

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

## D-006 · Multi-source hydrological data strategy and unit separation
- **Status:** approved
- **Confirmed:** 2026-12-13
- **Rule:** Collect daily continuous river discharge (`discharge_m3s`, `m³/s`) from Open-Meteo Flood API (Copernicus EMS GloFAS v4) across the 6 verified Sibiu/Cibin/Hârtibaciu/Olt river cells (`gura-raului-cibin`, `cristian-cibin`, `sibiu-cibin`, `casolt-hartibaciu`, `talmaciu-cibin`, `cornet-olt`); ingest official hydrological warnings (`galben` / `portocaliu` / `rosu`) and daily narrative bulletins from INHGA (`hidro.ro`) via an isolated HTML parser; use ABA Olt (`apeolt.ro` / `storage.rcs-rds.ro` 2021–2022 archive PDFs) solely as official reference for `CA / CI / CP` thresholds and historical fixtures without bypassing password-protected 2026 links. Persist `level_cm` (allowing negative integers relative to gauge zero, per ABA Olt `H=-66`) and `discharge_m3s` in separate columns with `UNIQUE (station_id, measured_at, source_code)` idempotency; never fabricate synthetic `m³/s → cm` conversions.
- **Why:** Live verification on 2026-12-13 (`docs/DATA.md`) and field visit on 2026-12-12 (`docs/FIELD.md`) proved ABA Olt 2026 links are password-protected, `gis2.rowater.ro:8989` times out, and `hidro.ro` publishes narrative bulletins without a daily Cibin level table in normal flow; resolves `Q-003`.
- **Evidence:** `docs/DATA.md`, `docs/FIELD.md`, `docs/data/fixtures/`, `docs/field/Raport Masuratori Hidro Web08042022.pdf`, `migrations/002_domain.sql`.

## D-007 · Official station thresholds, gauge units, and Twist rules (hysteresis, gappy rapid-rise, propagation)
- **Status:** approved
- **Confirmed:** 2026-12-13
- **Rule:** Store station thresholds in `cm` relative to local gauge zero (`1 dm = 10 cm` on physical staff gauges, shown with plain-language meter equivalence per `docs/FIELD.md`): `talmaciu-cibin` (`42383 TALMACIU`: `CA=150`, `CI=250`, `CP=300`), `cornet-olt` (`42318 CORNET`: `CA=200`, `CI=350`, `CP=530`), `sibiu-cibin` (`CA=300`, `CI=350` observed on the `25–39 dm` staff gauge; `CP` kept `NULL` until officially documented), and upstream/tributary cells `NULL` until officially confirmed. Apply Twist rules in pure domain functions: (1) **Hysteresis (`TWIST-01`)** — enter `atentie` at `level_cm >= CA` (escalate at `CI` / `CP`), exit to `normal` only when BOTH `level_cm <= CA - X` (default `X=15 cm`) AND held continuously for `>= Y` hours (default `Y=3 h`), resetting on any bounce; (2) **Rapid rise (`TWIST-02`)** — over sliding window `W=6 h` on uneven timestamps, compute `Δlevel / Δt` only for valid pairs with `Δt >= 1 h` and internal consecutive gap `<= 3 h` (flag larger gaps `gapDetected: true`, never linearly interpolate across gaps), triggering at `>= 15 cm/h` or `>= 30 cm` continuous rise in `6 h`; (3) **Downstream propagation (`TWIST-03`)** — model directed upstream→downstream graph via `stations.upstream_station_id` and `localities.propagation_delay_minutes` (explicitly labeled as estimated hydrological travel time, e.g., Sibiu → Mohu/Șelimbăr `45 min`, Sibiu → Tălmaciu `150 min`, Tălmaciu → Boița/Cornet `105 min`) with plain-language Romanian explanation in `alerts.explanation`.
- **Why:** Prevents flapping around `CA`, handles real-world gappy hydrological series honestly without synthetic interpolation, and provides actionable downstream lead times grounded in verified ABA Olt thresholds and the 2026-12-12 Cibin field visit.
- **Evidence:** `docs/DATA.md`, `docs/FIELD.md`, `migrations/002_domain.sql`, `src/domain/twist.js`, `test/twist.test.js`.

## D-008 · Scheduled live ingestion without tunnel, CRON_SECRET auth, and read-only domain APIs
- **Status:** approved
- **Confirmed:** 2026-12-15
- **Rule:** Run scheduled live ingestion strictly for public unauthenticated sources (`open_meteo_flood`, `inhga_hidro`) inside isolated per-source error boundaries, logging every execution to `ingestion_runs` (`ok` / `partial` / `error`); keep `aba_olt_archive` strictly on-demand/CLI against archival PDFs (`C-003`) without polling password-protected 2026 URLs. Protect `POST /api/internal/ingest` with `CRON_SECRET` (zero fallback secret; optional at server boot, validated fail-fast `>= 32` chars in production when set; returns `503` when unconfigured and `401` on missing/invalid `Authorization: Bearer` or `X-Cron-Secret` via SHA-256 + `crypto.timingSafeEqual`; never log or echo secret values). Trigger production schedules (`TECH-05`) via GitHub Actions `.github/workflows/ingest.yml` (`schedule` twice daily + `workflow_dispatch`), waking Render Free with `/health` retries before calling `POST /api/internal/ingest`. Expose public read-only JSON endpoints `GET /api/stations`, `GET /api/warnings`, and `GET /api/data-quality`.
- **Why:** Guarantees continuous >= 14-day multi-source collection (`DOD-02`) independent of the developer laptop (`TECH-05`) while staying resilient to Render Free sleep cycles and upholding `D-004` secret hygiene.
- **Evidence:** `src/config.js`, `src/ingest/runner.js`, `src/routes/domain.js`, `.github/workflows/ingest.yml`, `docs/DEPLOY.md`, `test/ingest.integration.test.js`.

## D-009 · Phase 3 SSR + CSP-safe SVG views, optional Email/Telegram alerts, deduplication, SEC-06 privacy, and INHGA WAF resilience
- **Status:** approved
- **Confirmed:** 2026-12-15
- **Rule:** Render all Phase 3 screens (`DS-01`..`DS-07`) as server-rendered HTML styled exclusively via approved `D-005` tokens in `src/public/styles.css`, progressive enhancement in external `src/public/login.js` / `src/public/app.js`, and pure SVG charts/maps styled with CSS classes (zero external CDN, zero inline `style="..."`, zero inline `<script>` / `onclick`). Make notification providers optional at boot with zero fallback secrets (`TELEGRAM_BOT_TOKEN` via native `fetch` to Telegram Bot API; email via `SMTP_URL` using `nodemailer` and/or `RESEND_API_KEY` over HTTPS with `ALERT_FROM_EMAIL`). Deduplicate all generated alerts via deterministic `alerts.dedup_key` (`UNIQUE`, `ON CONFLICT DO NOTHING`). Enforce `SEC-06`: never log or echo notification tokens/URLs and never expose subscriber `destination` on public routes or HTML; scope `/api/subscriptions` and `/api/alerts` strictly to the authenticated owner. Send standard browser-like HTTP headers (`User-Agent`, `Accept`, `Accept-Language`, `Referer`) to `hidro.ro` and record a clear diagnostic message on `HTTP 403` (WAF/cloud IP block) without impacting `open_meteo_flood`.
- **Why:** Delivers full Phase 3 public/subscriber/admin workflows (`MUST-02`..`MUST-09`, `DOD-04`, `SEC-06`) under strict Helmet CSP (`D-004`) while keeping production resilient to INHGA cloud-IP WAF filtering.
- **Evidence:** `src/config.js`, `src/ingest/inhgaWarnings.js`, `src/domain/stationMetrics.js`, `src/alerts/notifier.js`, `src/alerts/evaluator.js`, `src/routes/alerts.js`, `src/routes/admin.js`, `src/routes/pages.js`, `test/phase3.integration.test.js`.
