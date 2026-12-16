# Patterns — ProiectWeb_2

<!-- graffino-agentic:begin v1 -->
> How we build things here. Copy only `approved` entries. `candidate` = seen once or
> not yet confirmed; agents add these freely. Promotion needs the user's OK.
<!-- graffino-agentic:end -->

## Index
- PATTERN-001 · Fail-fast env config with normalized BASE_URL · approved
- PATTERN-002 · Transactional SQL migrations and opt-in idempotent seed · approved
- PATTERN-003 · PostgreSQL-backed login rate limit with Retry-After · approved
- PATTERN-004 · Pure-function hydrological Twist engine for gappy uneven time series · approved
- PATTERN-005 · Isolated per-source ingestion with timing-safe CRON_SECRET auth · approved
- PATTERN-006 · SSR HTML and CSS-class pure SVG charts under strict Helmet CSP · approved

---

## PATTERN-001 · Fail-fast env config with normalized BASE_URL
- **Status:** approved
- **Confirmed:** 2026-12-15
- **How:** Validate all required environment variables at startup through a pure `loadConfig(env)` function (no fallback secrets, explicit production length/HTTPS checks, reject double-protocol `BASE_URL` strings and strip trailing slashes). Pass the resulting `config` object into `createApp({ pool, config })` so unit and integration tests stay isolated from `process.env`.
- **Example:** `src/config.js`, `src/app.js`, `test/config.test.js`

## PATTERN-002 · Transactional SQL migrations and opt-in idempotent seed
- **Status:** approved
- **Confirmed:** 2026-12-15
- **How:** Execute numbered `.sql` files from `migrations/` in lexicographical order inside per-file `BEGIN`/`COMMIT` transactions tracked in `schema_migrations`. Keep credential seed scripts opt-in via `SEED_*` environment variables with `ON CONFLICT DO NOTHING` and keep domain reference seeds idempotent with `ON CONFLICT (slug) DO UPDATE` so re-runs are safe and no credentials are hardcoded.
- **Example:** `migrations/001_init.sql`, `src/db/migrate.js`, `src/db/seed.js`, `src/db/seedDomain.js`

## PATTERN-003 · PostgreSQL-backed login rate limit with Retry-After
- **Status:** approved
- **Confirmed:** 2026-12-16
- **How:** Persist failed authentication counts and expiry windows in PostgreSQL (`login_rate_limits`) using atomic `INSERT ... ON CONFLICT DO UPDATE` upserts, return `429` with a `Retry-After` header once the threshold is reached, and delete the row on successful login.
- **Example:** `src/auth/rateLimit.js`, `src/routes/auth.js`, `test/app.integration.test.js`

## PATTERN-004 · Pure-function hydrological Twist engine for gappy uneven time series
- **Status:** approved
- **Confirmed:** 2026-12-15
- **How:** Keep hydrological alert logic (station hysteresis, rapid-rise detection on uneven timestamps with gap awareness, and upstream-to-downstream propagation timing/explanations) as pure, deterministic functions with explicit millisecond timestamps and zero DB/HTTP I/O so edge cases on gappy series are exhaustively unit-tested without mocking.
- **Example:** `src/domain/twist.js`, `test/twist.test.js`

## PATTERN-005 · Isolated per-source ingestion with timing-safe CRON_SECRET auth
- **Status:** approved
- **Confirmed:** 2026-12-15
- **How:** Run each public data source (`open_meteo_flood`, `inhga_hidro`) inside its own error boundary that records `ingestion_runs` (`ok` / `partial` / `error`) without blocking sibling sources, and guard `POST /api/internal/ingest` with `CRON_SECRET` verified via SHA-256 + `crypto.timingSafeEqual` (`503` when unconfigured, `401` on mismatch, never logging secret values).
- **Example:** `src/ingest/runner.js`, `src/routes/domain.js`, `test/ingest.integration.test.js`

## PATTERN-006 · SSR HTML and CSS-class pure SVG charts under strict Helmet CSP
- **Status:** approved
- **Confirmed:** 2026-12-16
- **How:** Render interactive hydrological pages and data visualizations (schematic maps, threshold history charts) server-side as semantic HTML + pure `<svg>` styled strictly via external design-token CSS classes (`src/public/styles.css`) and enhanced via external defer scripts (`src/public/login.js`), eliminating inline `style="..."`, inline `<script>`, and external chart/map CDNs while keeping automated HTML regex assertions (`/\bstyle=/i`) in integration tests.
- **Example:** `src/domain/stationMetrics.js`, `src/views/layout.js`, `src/routes/pages.js`, `test/phase3.integration.test.js`
