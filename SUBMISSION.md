# SUBMISSION — P36 · Cotele râurilor și alerte de inundații (Râul Cibin · Județul Sibiu)

- **Cod proiect:** P36 (Categorie B — Date publice · Dificultate ★★★)
- **URL live (producție):** `https://coteleraurilor.onrender.com`
- **Repository GitHub:** `https://github.com/Lavinia-Cristina/ProiectWeb_2`
- **Stack & hosting:** Node.js (ESM, `>=22`) + Express 5 + PostgreSQL 16 (Render Web Service Docker cu auto-deploy din `main` + Neon PostgreSQL persistent + ingestie programată fără tunel prin GitHub Actions [`.github/workflows/ingest.yml`](.github/workflows/ingest.yml))
- **Video demo (3–5 min pe live):** **PARTIAL — de înregistrat și adăugat link-ul înainte de predarea finală (`10 ianuarie 2027`)**

---

## 1. Conturi de test și verificare rapidă pe live

> **Notă de securitate (`AGENTS.md`, `D-004`, `SEC-04`):** Nicio parolă, token sau secret real nu este salvat în repository.

| Rol | Acces & rute verificabile | Credențiale de test |
|---|---|---|
| `vizitator` | Acces public read-only: `/`, `/statii/sibiu-cibin?days=30`, `/localitati`, `/localitati/mohu-selimbar`, `/calitate-date`, `/api/stations`, `/api/warnings`, `/api/data-quality` | Nu necesită autentificare |
| `abonat` | `/alerte`, `/api/subscriptions`, `/api/alerts`; primește `403` pe `/admin` și `/api/admin/*` | Transmise separat la predarea în Classroom |
| `admin` | `/admin`, `PATCH /api/admin/stations/:slug`, `PATCH /api/admin/localities/:slug`, `POST /api/admin/ingest`, `POST /api/admin/alerts/evaluate` | Transmise separat la predarea în Classroom (nu se comit în git) |

Verificare automată pe URL-ul live (`scripts/smoke.sh`):

```bash
SMOKE_SUBSCRIBER_USER="<cont-abonat>" \
SMOKE_SUBSCRIBER_PASS="<parola-abonat>" \
SMOKE_ADMIN_USER="<cont-admin>" \
SMOKE_ADMIN_PASS="<parola-admin>" \
bash scripts/smoke.sh https://coteleraurilor.onrender.com
```

Verificare capturi Light/Dark & responsive (`375px` mobile, zero erori CSP/consolă):

```bash
npm run screenshots
```

---

## 2. Tabel Self-Check (aliniat 1:1 cu `docs/REQUIREMENTS.md`)

### 2.1. Must-haves (`MUST-01`..`MUST-09`)

| ID | Cerință | Status | Cod (`file:line`) | Test | Dovadă live / pas de verificare |
|---|---|---|---|---|---|
| MUST-01 | Ingestie programată idempotentă din surse oficiale cu parsere izolate și fixture-uri reale | OK | `src/ingest/openMeteoFlood.js:1-235`, `src/ingest/inhgaWarnings.js:1-442`, `src/ingest/abaOltArchive.js:1-246`, `src/ingest/runner.js:1-101` | `test/ingest-parsers.test.js` (8/8 PASS), `test/ingest.integration.test.js` | `https://coteleraurilor.onrender.com/api/data-quality` + `.github/workflows/ingest.yml` |
| MUST-02 | Comparare cote cu `CA / CI / CP` și clasificare stare (`normal` / `atentie` / `inundatie` / `pericol` / `stale`) | OK | `src/domain/twist.js:52-163`, `src/domain/stationMetrics.js:124-176`, `src/routes/pages.js:157-311` | `evaluates station hydrological status with Twist hysteresis, rapid-rise, and stale window` | `https://coteleraurilor.onrender.com/` și `GET /api/stations` |
| MUST-03 | Hartă stații hidrometrice (Râul Cibin, Hârtibaciu, Olt — Jud. Sibiu) | OK | `src/routes/pages.js:57-151`, `src/public/styles.css`, `src/public/login.js:115-152` | `renders DS-02, DS-03, DS-04, DS-06 with strict CSP, zero inline style, and live detail JSON APIs` | `https://coteleraurilor.onrender.com/` (hartă schematică interactivă cu 6 stații) |
| MUST-04 | Pagină stație cu grafic `7 / 30 / 90` zile, praguri `CA / CI / CP` și tendințe `6 / 12 / 24h` | OK | `src/domain/stationMetrics.js:200-334`, `src/routes/pages.js:314-484`, `src/routes/domain.js:115-123` | `renders pure CSP-safe SVG charts with CA/CI/CP lines and zero inline style attributes` | `https://coteleraurilor.onrender.com/statii/sibiu-cibin?days=30` |
| MUST-05 | Abonare alerte Email + Telegram per stație/localitate, cu deduplicare | OK | `src/alerts/notifier.js:1-162`, `src/alerts/evaluator.js:1-223`, `src/routes/alerts.js:1-218`, `src/routes/pages.js:841-1025` | `enforces subscriber auth, owner isolation, Twist alert deduplication & SEC-06 privacy (DS-05)` | `https://coteleraurilor.onrender.com/alerte` (necesită login `abonat`/`admin`) |
| MUST-06 | Preluare și afișare avertizări oficiale INHGA (`galben` / `portocaliu` / `rosu`) | OK | `src/ingest/inhgaWarnings.js:1-442`, `src/views/layout.js:99-144`, `src/routes/domain.js:142-150` | `parses warning detail nr. 111 as galben (ignoring legend COD ROSU footer)` | Banner pe `https://coteleraurilor.onrender.com/` și `GET /api/warnings` |
| MUST-07 | Pagină publică per localitate din aval în limbaj simplu | OK | `src/routes/pages.js:487-732`, `src/db/queries.js:315-414` | `renders DS-02, DS-03, DS-04, DS-06 with strict CSP, zero inline style, and live detail JSON APIs` | `https://coteleraurilor.onrender.com/localitati/mohu-selimbar` |
| MUST-08 | Pagină calitate date (rulări ingestie, prospețime, erori per sursă/stație) | OK | `src/routes/pages.js:735-839`, `src/db/queries.js:416-461` | `renders DS-02, DS-03, DS-04, DS-06 with strict CSP, zero inline style, and live detail JSON APIs` | `https://coteleraurilor.onrender.com/calitate-date` |
| MUST-09 | Sistem de roluri (`vizitator`, `abonat`, `admin`) cu drepturi distincte | OK | `src/middleware/auth.js:12-29`, `src/routes/alerts.js:1-218`, `src/routes/admin.js:1-169`, `src/routes/pages.js:841-1161` | `enforces strict server-side Admin RBAC (401/403/200) and persists threshold & propagation updates (DS-07)` | `401` neautentificat / `403` `abonat` / `200` `admin` pe `/admin` și `/api/admin/*` |

### 2.2. Cerințe tehnice & securitate (`TECH-01`..`TECH-07`, `SEC-01`..`SEC-06`)

| ID | Cerință | Status | Cod (`file:line`) | Test | Dovadă live / pas de verificare |
|---|---|---|---|---|---|
| TECH-01 | Node.js + Express + PostgreSQL 16 + Docker Compose local | OK | `package.json:1-30`, `docker-compose.yml:1-35`, `Dockerfile:1-17` | `Phase A+B skeleton integration (real PostgreSQL)` | `docker compose up -d db` + live pe Render |
| TECH-02 | Migrări SQL versionate și idempotente | OK | `migrations/001_init.sql`, `migrations/002_domain.sql`, `src/db/migrate.js:10-47` | `tracks 001_init.sql in schema_migrations and keeps seed idempotent` | Rulate automat la startup în `Dockerfile` |
| TECH-03 | Schemă PostgreSQL cu ≥ 6 tabele relaționale (9 tabele cu FK și constrângeri) | OK | `migrations/001_init.sql`, `migrations/002_domain.sql:1-152` | `test/domain-schema.integration.test.js` | 9 tabele active în Neon PostgreSQL |
| TECH-04 | Deploy producție Render (auto-deploy `main`) + Neon PostgreSQL persistent | OK | `Dockerfile:1-17`, `docs/DEPLOY.md:1-78`, `scripts/smoke.sh:1-74` | `scripts/smoke.sh` | Live pe `https://coteleraurilor.onrender.com/health` (`200`) |
| TECH-05 | Ingestie programată în producție fără tunel | OK | `.github/workflows/ingest.yml:1-78`, `src/routes/domain.js:82-104` | `enforces CRON_SECRET auth (503 unconfigured, 401 invalid, 200 valid)...` | Secrete `APP_BASE_URL` + `CRON_SECRET` active pe Render & GitHub Actions |
| TECH-06 | Fără cod mort (no dead code) | OK | `eslint.config.js:1-46`, `src/` | `npm run lint` | `npm run lint` PASS (0 erori/warning-uri) |
| TECH-07 | CI automat pe `postgres:16` (`lint`, `test`, `ledger-lint.py`, `npm audit`) | OK | `.github/workflows/ci.yml:1-56` | GitHub Actions `ci.yml` | Rulat automat pe fiecare `push` și `pull_request` |
| SEC-01 | Autentificare & RBAC server-side (`401` / `403`) | OK | `src/middleware/auth.js:12-29`, `src/auth/session.js:8-63` | `test/app.integration.test.js`, `test/phase3.integration.test.js` | Verificabil prin `scripts/smoke.sh https://coteleraurilor.onrender.com` |
| SEC-02 | Rate limiting login persistent în PostgreSQL (`login_rate_limits`) | OK | `migrations/001_init.sql:9-16`, `src/auth/rateLimit.js:9-64` | `persists login rate limit in PostgreSQL and returns 429 after 5 failed attempts` | `429` + `Retry-After` persistat în PostgreSQL |
| SEC-03 | Helmet cu CSP strict (zero `unsafe-inline`) și HSTS în producție | OK | `src/app.js:31-49` | `sets HSTS and Secure cookie attributes in production behind an HTTPS proxy` | Header-e CSP + HSTS active pe `https://coteleraurilor.onrender.com` |
| SEC-04 | Zero secrete de fallback; validare fail-fast la pornire | OK | `src/config.js:47-85`, `src/db/seed.js:14-46` | `test/config.test.js` (11/11 PASS) | `DATABASE_URL` și `SESSION_SECRET` obligatorii la pornire |
| SEC-05 | Normalizare și validare `BASE_URL` (respingere `https://https://`) | OK | `src/config.js:1-35` | `normalizeBaseUrl` (3/3 PASS) | Unit tests + config producție |
| SEC-06 | Token-uri și destinații private protejate (fără expunere publică sau în loguri) | OK | `src/routes/domain.js:13-34`, `src/alerts/notifier.js`, `src/routes/alerts.js` | `dispatches Telegram & Email without leaking secrets...`, `test/phase3.integration.test.js` | `CRON_SECRET` cu `timingSafeEqual`; destinații mascate și izolate per owner |

### 2.3. Twist (`TWIST-01`..`TWIST-03`)

| ID | Cerință | Status | Cod (`file:line`) | Test | Dovadă live / pas de verificare |
|---|---|---|---|---|---|
| TWIST-01 | Histereză per stație (`CA` la intrare; `CA - X cm` și `Y ore` la ieșire) | OK | `src/domain/twist.js:70-163`, `src/domain/stationMetrics.js:141-149`, `src/routes/admin.js` | `Twist — station hysteresis (TWIST-01)` (3 teste PASS) | Vizibil pe `/statii/sibiu-cibin` și configurabil din `/admin` |
| TWIST-02 | Detecție „creștere rapidă” pe fereastră glisantă cu serii neuniforme și găuri | OK | `src/domain/twist.js:169-255`, `src/alerts/evaluator.js:133-141` | `Twist — rapid-rise detection on uneven & gappy series (TWIST-02)` (4 teste PASS) | Vizibil pe `/statii/sibiu-cibin` + `GET /api/stations/sibiu-cibin` |
| TWIST-03 | Propagare în aval cu întârziere estimată și explicație în limbaj simplu | OK | `src/domain/twist.js:277-320`, `src/db/queries.js:358-385`, `src/routes/pages.js:640-683` | `Twist — downstream propagation along Râul Cibin (TWIST-03)` + `test/phase3.integration.test.js` | Vizibil pe `/localitati/mohu-selimbar`, `/localitati/talmaciu`, `/localitati/boita` |

---

## 3. Tabel Definition of Done (`DOD-01`..`DOD-06`)

| ID | Criteriu DoD | Status | Dovadă verificabilă |
|---|---|---|---|
| DOD-01 | `DATA.md` documentează sursele oficiale INHGA (`hidro.ro`), ABA Olt (`apeolt.ro`) și Open-Meteo GloFAS cu fixture-uri reale | OK | [`docs/DATA.md`](docs/DATA.md) + 15 fixture-uri cu manifest SHA-256 în `docs/data/fixtures/` + PDF oficial ABA Olt (`docs/field/Raport Masuratori Hidro Web08042022.pdf`) |
| DOD-02 | Minim 14 zile de date reale colectate live pentru minim 5 stații | OK | `https://coteleraurilor.onrender.com/api/data-quality`: `37` citiri/stație și `31` zile istorice reale actualizate până la `2026-12-16` pentru toate cele 6 stații |
| DOD-03 | Minim 6 teste automate pentru histereză și „creștere rapidă” pe serii cu găuri | OK | [`test/twist.test.js`](test/twist.test.js) (8/8 PASS: 3 teste histereză, 4 teste creștere rapidă cu găuri și timestamp-uri neuniforme, 1 test propagare) |
| DOD-04 | Alertă Telegram reală livrată și deduplicată | **PARTIAL** | Codul (`src/alerts/notifier.js`, `src/alerts/evaluator.js`) și deduplicarea atomică (`alerts.dedup_key`) sunt verificate în `test/alerts.test.js` și `test/phase3.integration.test.js`; lipsește configurarea `TELEGRAM_BOT_TOKEN` pe Render și dovada unei livrări live pe telefon |
| DOD-05 | Pagina publică a localității validată cu 3 persoane dintr-o localitate afectată de inundații | OK | [`docs/FIELD.md`](docs/FIELD.md) — 3 interviuri reale (`Sandu Mihai`, `Tofalvi Ana`, `Botea Loredana`, Sibiu, `2026-12-13`) reflectate în `/localitati/:slug` (`DS-04`) |
| DOD-06 | `FIELD.md` completat cu fișa de teren, poza mirei și comparația cu valoarea oficială | OK | [`docs/FIELD.md`](docs/FIELD.md) + 3 fotografii reale ale mirei Râul Cibin din `2026-12-12 13:21` în `docs/field/` + comparație cu INHGA, ABA Olt și GloFAS |

---

## 4. Cum verifici Twist-ul

1. **Verificare automată (funcții pure, zero mock-uri externe):**
   ```bash
   node --test test/twist.test.js test/alerts.test.js
   ```
   - `TWIST-01`: verifică intrarea la `level_cm >= CA`, escaladarea la `CI`/`CP`, suprimarea oscilațiilor în banda `(CA - X, CA)`, resetarea cronometrului la revenire și ieșirea la `normal` abia după `<= CA - X cm` menținut continuu `>= Y ore`.
   - `TWIST-02`: verifică detecția pe timestamp-uri neuniforme, semnalarea golurilor `> 3h` (`gapDetected: true`) **fără** interpolare artificială peste gol, ignorarea vârfurilor sub `1h` și tratarea în siguranță a seriilor cu `level_cm = null` sau valori negative.
   - `TWIST-03`: verifică calculul orei estimate de sosire în aval și generarea explicației în limbaj simplu în română.
2. **Verificare integrată pe PostgreSQL 16 (inclusiv deduplicare alerte și persistare parametri din `/admin`):**
   ```bash
   docker compose up -d db
   npm test
   ```
3. **Verificare pe aplicația live (`https://coteleraurilor.onrender.com`):**
   - Deschide `https://coteleraurilor.onrender.com/statii/sibiu-cibin?days=30` (secțiunile *Histereză activă* și *Detecție creștere rapidă*, plus `GET /api/stations/sibiu-cibin?days=30`).
   - Deschide `https://coteleraurilor.onrender.com/localitati/mohu-selimbar` (secțiunile *Ai primit alerta pentru că…* și *Timp estimat de propagare din amonte*: `+45 min` de la Sibiu; `+150 min` pentru `/localitati/talmaciu`; `+105 min` pentru `/localitati/boita`).
   - Ca `admin` pe `/admin`: modifică parametrii `Histereză X (cm)`, `Histereză Y (ore)`, `Creștere rapidă (cm/h)` sau `Întârziere propagare (minute)`, salvează și verifică actualizarea imediată pe paginile publice.

---

## 5. Ce nu am terminat (stare onestă la `2026-12-16`)

1. **`DOD-04` (Alertă Telegram live pe producție) — `PARTIAL`:** adaptorul Telegram Bot API și deduplicarea `dedup_key` sunt implementate și testate automat, dar necesită setarea variabilei `TELEGRAM_BOT_TOKEN` în Render și trimiterea unei notificări reale de test din `/alerte`.
2. **Video demo (3–5 minute pe URL-ul live):** de înregistrat cu voce pe `https://coteleraurilor.onrender.com` (flux principal + Twist) și de adăugat link-ul în acest fișier înainte de predarea finală (`10 ianuarie 2027`).
3. **Intrări finale în `AI_LOG.md`:** de completat manual de autor cu sesiunile din Faza 2, Faza 3 și Faza 4 (și `RESPONSE.md` după raportul AI).
4. **Sincronizare deploy live & re-verificare capturi pe Render:** toate cele 14 capturi Light/Dark (`docs/design/screens/DS-01..DS-07.<light|dark>.png`) au fost generate și verificate local pe codul actualizat (`2026-12-16`, `7/7 PASS`, `375px` mobile OK); după push pe `main` (auto-deploy Render), se poate rula opțional `npm run screenshots` direct pe `https://coteleraurilor.onrender.com`.
