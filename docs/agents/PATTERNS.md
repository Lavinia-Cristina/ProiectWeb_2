# Patterns — ProiectWeb_2

<!-- graffino-agentic:begin v1 -->
> How we build things here. Copy only `approved` entries. `candidate` = seen once or
> not yet confirmed; agents add these freely. Promotion needs the user's OK.
<!-- graffino-agentic:end -->

## Index
- PATTERN-001 · Fail-fast env config with normalized BASE_URL · candidate
- PATTERN-002 · Transactional SQL migrations and opt-in idempotent seed · candidate
- PATTERN-003 · PostgreSQL-backed login rate limit with Retry-After · candidate
- PATTERN-004 · Pure-function hydrological Twist engine for gappy uneven time series · candidate

---

## PATTERN-001 · Fail-fast env config with normalized BASE_URL
- **Status:** candidate
- **How:** Validate all required environment variables at startup through a pure `loadConfig(env)` function (no fallback secrets, explicit production length/HTTPS checks, reject double-protocol `BASE_URL` strings and strip trailing slashes). Pass the resulting `config` object into `createApp({ pool, config })` so unit and integration tests stay isolated from `process.env`.
- **Example:** `src/config.js`, `src/app.js`, `test/config.test.js`

## PATTERN-002 · Transactional SQL migrations and opt-in idempotent seed
- **Status:** candidate
- **How:** Execute numbered `.sql` files from `migrations/` in lexicographical order inside per-file `BEGIN`/`COMMIT` transactions tracked in `schema_migrations`. Keep seed scripts opt-in via `SEED_*` environment variables with `ON CONFLICT DO NOTHING` so re-runs are safe and no credentials are hardcoded.
- **Example:** `migrations/001_init.sql`, `src/db/migrate.js`, `src/db/seed.js`

## PATTERN-003 · PostgreSQL-backed login rate limit with Retry-After
- **Status:** candidate
- **How:** Persist failed authentication counts and expiry windows in PostgreSQL (`login_rate_limits`) using atomic `INSERT ... ON CONFLICT DO UPDATE` upserts, return `429` with a `Retry-After` header once the threshold is reached, and delete the row on successful login.
- **Example:** `src/auth/rateLimit.js`, `src/routes/auth.js`, `test/app.integration.test.js`

## PATTERN-004 · Pure-function hydrological Twist engine for gappy uneven time series
- **Status:** candidate
- **How:** Keep hydrological alert logic (station hysteresis, rapid-rise detection on uneven timestamps with gap awareness, and upstream-to-downstream propagation timing/explanations) as pure, deterministic functions with explicit millisecond timestamps and zero DB/HTTP I/O so edge cases on gappy series are exhaustively unit-tested without mocking.
- **Example:** `src/domain/twist.js`, `test/twist.test.js`
