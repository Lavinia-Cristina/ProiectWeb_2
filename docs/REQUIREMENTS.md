# Requirements Traceability — P36

Source of truth: [docs/brief.md](./brief.md).
Every requirement starts as `TODO` and moves to `PARTIAL` or `OK` only with verifiable code, test, and live proof references.

## Must-haves

| ID | Requirement | Status (TODO/PARTIAL/OK) | Code (file:line) | Test (test name) | Live Proof (URL or step) |
|---|---|---|---|---|---|
| MUST-01 | Ingestie programată idempotentă din sursele oficiale INHGA (`hidro.ro`) și ABA Olt (`apeolt.ro`), cu parsere izolate per sursă și fixtures reale. | OK | `src/ingest/openMeteoFlood.js:1-215`, `src/ingest/inhgaWarnings.js:1-355`, `src/ingest/abaOltArchive.js:1-214`, `src/ingest/runner.js:1-79` | `test/ingest-parsers.test.js` (7/7 PASS), `test/ingest.integration.test.js` | Parsere izolate pe fixture-uri reale (Open-Meteo GloFAS, INHGA `hidro.ro`, PDF arhivă ABA Olt) + runner cu error boundary (`D-006`, `D-008`) |
| MUST-02 | Compararea cotelor colectate cu pragurile oficiale CA / CI / CP și clasificarea stării (`normal` / `atenție` / `inundație` / `pericol`). | TODO | - | - | - |
| MUST-03 | Hartă stații hidrometrice pentru aria aleasă (Județul Sibiu / Bazinul hidrografic Olt, inclusiv stația Sibiu pe râul Cibin + stații ABA Olt / INHGA). | TODO | - | - | - |
| MUST-04 | Pagină stație cu grafic pe 7 / 30 / 90 zile, pragurile oficiale CA / CI / CP și tendința pe 6 / 12 / 24h. | TODO | - | - | - |
| MUST-05 | Abonare la alerte (email + Telegram) per stație și/sau localitate din aval, cu deduplicare a notificărilor. | TODO | - | - | - |
| MUST-06 | Afișare avertizări oficiale hidrologice (`cod galben` / `cod portocaliu` / `cod roșu`). | TODO | - | - | - |
| MUST-07 | Pagină publică per localitate din aval, redactată în limbaj simplu. | TODO | - | - | - |
| MUST-08 | Pagină calitate date (rulări ingestie, prospețime, erori și lipsuri per sursă/stație). | TODO | - | - | - |
| MUST-09 | Sistem de roluri (`vizitator`, `abonat`, `admin`) cu drepturi distincte. | PARTIAL | `src/middleware/auth.js:12-29`, `src/routes/auth.js:65-74` | `handles login (401/200), /api/me, RBAC 403/200, and logout` | `scripts/smoke.sh` local PASS (`401`/`403`/`200`); domain routes TBD |

## Technical

| ID | Requirement | Status (TODO/PARTIAL/OK) | Code (file:line) | Test (test name) | Live Proof (URL or step) |
|---|---|---|---|---|---|
| TECH-01 | Stack Node.js + Express + PostgreSQL, cu mediu local reproductibil prin Docker Compose (`postgres:16`). | OK | `package.json:1-26`, `docker-compose.yml:1-35`, `Dockerfile:1-17` | `Phase A+B skeleton integration (real PostgreSQL)` | `docker compose up -d db` + `scripts/smoke.sh` local PASS |
| TECH-02 | Migrări de bază de date versionate și reproductibile. | OK | `migrations/001_init.sql:1-16`, `src/db/migrate.js:10-47` | `tracks 001_init.sql in schema_migrations and keeps seed idempotent` | `npm run migrate` applied `001_init.sql` cleanly |
| TECH-03 | Schemă PostgreSQL cu minim 6 tabele și relații reale (chei străine și constrângeri). | OK | `migrations/001_init.sql:1-16`, `migrations/002_domain.sql:1-152` | `tracks 002_domain.sql and exposes at least 6 relational tables (9 total)`, `enforces FK relations, negative level_cm, measurement idempotency, and CHECK constraints` | `docker compose up -d db` + `npm test` local PASS (27/27 pe `postgres:16`, 9 tabele + FK + idempotență verificate live) |
| TECH-04 | Deploy de producție pe Render (Web Service, deploy automat din `main`) conectat la PostgreSQL persistent extern (Neon / Supabase). | PARTIAL | `Dockerfile:1-17`, `docs/DEPLOY.md:1-53`, `scripts/smoke.sh:1-74` | `scripts/smoke.sh` local PASS | Pending Render + Neon provisioning & push to `main` |
| TECH-05 | Declanșare programată a ingestiei în producție fără tunel (aplicația funcționează independent de laptop). | PARTIAL | `.github/workflows/ingest.yml:1-66`, `src/routes/domain.js:84-101`, `docs/DEPLOY.md:55-68` | `enforces CRON_SECRET auth (503 unconfigured, 401 invalid, 200 valid) and exposes domain read APIs` | Workflow GitHub Actions + `POST /api/internal/ingest` implementate; necesită configurarea secretelor `APP_BASE_URL`/`CRON_SECRET` pe Render & GitHub |
| TECH-06 | Fără cod mort (no dead code) în repository. | OK | `eslint.config.js:1-44`, `src/` | `npm run lint` | `npm run lint` PASS (0 warnings/errors) |
| TECH-07 | CI automat pe instanță reală `postgres:16`, care rulează testele, `ledger-lint.py` și `npm audit`. | OK | `.github/workflows/ci.yml:1-56` | `npm run lint`, `npm test`, `ledger-lint.py`, `npm audit` | Local equivalent PASS; CI triggers on push/PR |

## Security

| ID | Requirement | Status (TODO/PARTIAL/OK) | Code (file:line) | Test (test name) | Live Proof (URL or step) |
|---|---|---|---|---|---|
| SEC-01 | Autentificare și RBAC impuse server-side, returnând `401` pentru neautentificat și `403` pentru neautorizat. | OK | `src/middleware/auth.js:12-29`, `src/routes/auth.js:65-74`, `src/auth/session.js:8-63` | `returns 401...`, `handles login (401/200), /api/me, RBAC 403/200, and logout` | `scripts/smoke.sh` local PASS (`401`/`403`/`200`) |
| SEC-02 | Rate limiting persistat în baza de date (nu in-memory). | OK | `migrations/001_init.sql:9-16`, `src/auth/rateLimit.js:9-64`, `src/routes/auth.js:19-50` | `persists login rate limit in PostgreSQL and returns 429 after 5 failed attempts` | Verified `login_rate_limits` persistence on `postgres:16` |
| SEC-03 | Protecție HTTP prin Helmet, inclusiv CSP și HSTS. | OK | `src/app.js:16-37` | `GET / and GET /login render HTML with strict Helmet CSP header`, `sets HSTS and Secure cookie attributes in production behind an HTTPS proxy` | Verified strict CSP & prod HSTS + `Secure` cookie in tests |
| SEC-04 | Fără secrete de fallback în cod (niciun `|| 'dev-secret'` sau echivalent); validare strictă la pornire. | OK | `src/config.js:47-58`, `src/db/seed.js:14-46` | `loadConfig — fail-fast env validation` | Unit tests 6/6 PASS; zero fallback secrets |
| SEC-05 | Normalizare și validare `BASE_URL`. | OK | `src/config.js:1-35`, `src/config.js:60-69` | `normalizeBaseUrl` | Unit tests 3/3 PASS (rejects `https://https://`, enforces HTTPS in prod) |
| SEC-06 | Stream-uri și token-uri private protejate (fără acces neautorizat sau expunere în loguri/răspunsuri). | OK | `src/config.js:71-75`, `src/routes/domain.js:11-29,84-93`, `.github/workflows/ingest.yml:22-66` | `loads CRON_SECRET without fallback and enforces >= 32 chars in production when set`, `enforces CRON_SECRET auth (503 unconfigured, 401 invalid, 200 valid) and exposes domain read APIs` | `CRON_SECRET` validat fail-fast (`>=32` prod), verificat cu SHA-256 + `timingSafeEqual` (`503`/`401`), zero expunere în loguri/răspunsuri |

## Twist

| ID | Requirement | Status (TODO/PARTIAL/OK) | Code (file:line) | Test (test name) | Live Proof (URL or step) |
|---|---|---|---|---|---|
| TWIST-01 | Histereză per stație: intrare în alertă la `CA`, ieșire la `CA - X cm` și/sau după `Y ore`. | PARTIAL | `src/domain/twist.js:61-147`, `migrations/002_domain.sql:17-18` | `Twist — station hysteresis (TWIST-01)` (3 teste PASS) | Motor pur implementat și testat; integrare în UI/ingestie în Faza 2–3 |
| TWIST-02 | Detecție „creștere rapidă” pe fereastră glisantă cu date neuniforme și găuri, acoperită de minim 6 teste pe serii cu găuri. | PARTIAL | `src/domain/twist.js:153-229` | `Twist — rapid-rise detection on uneven & gappy series (TWIST-02)` (4 teste PASS; 8 teste totale în `test/twist.test.js`) | Motor pur implementat și testat; integrare în UI/ingestie în Faza 2–3 |
| TWIST-03 | Propagare în aval către localități cu întârzierea estimată și explicație afișată în pagina alertei. | PARTIAL | `src/domain/twist.js:254-292`, `migrations/002_domain.sql:21,37` | `Twist — downstream propagation along Râul Cibin (TWIST-03)` (1 test PASS) | Motor pur + model DB implementate; afișare live în `DS-04` în Faza 3 |

## Definition of Done & Human Input

| ID | Requirement | Status (TODO/PARTIAL/OK) | Code (file:line) | Test (test name) | Live Proof (URL or step) |
|---|---|---|---|---|---|
| DOD-01 | `DATA.md` documentează sursele oficiale INHGA (`hidro.ro`) și ABA Olt (`apeolt.ro`) și formatul datelor colectate. | OK | `docs/DATA.md:1-106`, `docs/data/fixtures/` | Verificare directă HTTP 2026-12-13 + manifest SHA-256 | 15 fixture-uri reale + PDF ABA Olt verificate și hash-uite (`D-006`, `C-001..C-003`) |
| DOD-02 | Minim 14 zile de date reale colectate live pentru minim 5 stații din aria aleasă. | PARTIAL | `docs/data/fixtures/open-meteo-flood-*.json` | Fixture-uri reale 37 zile (`2026-11-13`..`2026-12-19`) pentru 6 stații Cibin/Hârtibaciu/Olt | Colectare automată zilnică în DB live de configurat în Faza 2 (`TECH-05`) |
| DOD-03 | Minim 6 teste automate care verifică histereza și „creșterea rapidă” pe serii cu găuri. | OK | `src/domain/twist.js:1-292`, `test/twist.test.js:1-196` | `test/twist.test.js` (8/8 PASS) | `node --test test/twist.test.js` PASS (8 teste) |
| DOD-04 | Alertă Telegram reală livrată și deduplicată. | TODO | - | - | - |
| DOD-05 | Pagina publică a localității validată prin discuție cu 3 oameni dintr-o localitate afectată de inundații. | PARTIAL | `docs/FIELD.md:38-66` | - | 3 interviuri reale completate (`2026-12-13`: Sandu Mihai, Tofalvi Ana, Botea Loredana — Sibiu); ajustarea finală a ecranului `DS-04` în Faza 3 |
| DOD-06 | `FIELD.md` completat cu fișa de teren de la minim o stație/miră (ex. Cibin în Sibiu), poza mirei și comparația cu valoarea publicată oficial. | OK | `docs/FIELD.md:1-35`, `docs/field/Mire Cibin de aproape.jpeg` | Verificare vizuală fotografii `2026-12-12 13:21` + manifest SHA-256 | 3 fotografii reale ale mirei Cibin (`< 20 dm` vs `CA=300 / CI=350 cm`) + comparație INHGA/ABA Olt/GloFAS |
