# Contracts — ProiectWeb_2

<!-- graffino-agentic:begin v1 -->
> Promises across a boundary. **Provided:** this repo owns the contract; the text
> lives here only. **Consumed:** a link to the provider's entry plus the fields this
> repo relies on. **External:** what we rely on from a third-party service.
> Changing a provided contract is a PROPOSAL (AGENTS.md → The gate) and the plan
> lists the consumers' files too. Status: `approved` · `proposed` · `superseded-by`.
<!-- graffino-agentic:end -->

## Index
- C-004 · Phase 2 Ingestion and Read-Only Domain HTTP API · provided
- C-005 · Phase 3 Public Views, Station/Locality Detail, Subscriber Alerts & Admin HTTP API · provided
- C-001 · Open-Meteo Flood API (Copernicus EMS GloFAS v4) · external
- C-002 · INHGA (hidro.ro) HTML warnings and daily bulletins · external
- C-003 · ABA Olt historical daily hydro PDF format · external

---

## Provided

### C-004 · Phase 2 Ingestion and Read-Only Domain HTTP API
- **Status:** approved
- **Confirmed:** 2026-12-15
- **Interface:**
  - `POST /api/internal/ingest` — authenticated by `Authorization: Bearer <CRON_SECRET>` or `X-Cron-Secret: <CRON_SECRET>`; optional JSON body `{ sources?: ('open_meteo_flood'|'inhga_hidro')[], pastDays?: 1..92, forecastDays?: 0..16 }`; returns `200` on `ok`/`partial`, `400` on invalid payload, `401` on missing/invalid secret, `503` when `CRON_SECRET` is unconfigured, `502` when all requested sources fail.
  - `GET /api/stations` — public JSON returning active stations ordered upstream→downstream with thresholds (`ca_cm`, `ci_cm`, `cp_cm`), coordinates, `upstream_station_slug`, latest non-forecast measurement, `is_stale` (`> 36 h`), and linked localities.
  - `GET /api/warnings` — public JSON returning `official_warnings` ordered by `ends_at DESC, starts_at DESC` (optional `?active=true` filter) with `is_active` and `affects_olt_cibin` flags.
  - `GET /api/data-quality` — public JSON returning latest and recent `ingestion_runs` per source plus per-station measurement counts (`total_readings`, `historical_days`, `latest_measured_at`, `is_stale`).
- **Evidence:** `src/routes/domain.js`, `.github/workflows/ingest.yml`, `test/ingest.integration.test.js`.

### C-005 · Phase 3 Public Views, Station/Locality Detail, Subscriber Alerts & Admin HTTP API
- **Status:** approved
- **Confirmed:** 2026-12-15
- **Interface:**
  - Public HTML: `GET /` (`DS-02`), `GET /statii/:slug` (`DS-03`), `GET /localitati` & `GET /localitati/:slug` (`DS-04`), `GET /calitate-date` (`DS-06`), `GET /login` (`DS-01`).
  - Protected HTML: `GET /alerte` (`DS-05`, `abonat`/`admin`, redirects to `/login?next=/alerte` if unauthenticated), `GET /admin` (`DS-07`, `admin` only — `401` unauthenticated, `403` `abonat`, `200` `admin`).
  - Public JSON: `GET /api/stations/:slug?days=7|30|90` (station metadata, thresholds, live Twist hysteresis & rapid-rise evaluation, `6h`/`12h`/`24h` trends, measurements, linked localities) and `GET /api/localities` & `GET /api/localities/:slug` (plain-language status, upstream propagation chain, active warnings, emergency contacts; zero subscriber PII).
  - Subscriber JSON (`requireAuth` → `401`, scoped strictly to `req.user`): `GET /api/subscriptions`, `POST /api/subscriptions`, `DELETE /api/subscriptions/:id`, `POST /api/subscriptions/:id/test`, `GET /api/alerts`.
  - Admin JSON (`requireRole('admin')` → `401`/`403`): `PATCH /api/admin/stations/:slug`, `PATCH /api/admin/localities/:slug`, `POST /api/admin/ingest`, `POST /api/admin/alerts/evaluate`.
- **Evidence:** `src/routes/pages.js`, `src/routes/domain.js`, `src/routes/alerts.js`, `src/routes/admin.js`, `test/phase3.integration.test.js`.

## Consumed

## External

### C-001 · Open-Meteo Flood API (Copernicus EMS GloFAS v4)
- **Status:** approved
- **Confirmed:** 2026-12-13
- **Interface:** `GET https://flood-api.open-meteo.com/v1/flood?latitude=<lat>&longitude=<lon>&daily=river_discharge,river_discharge_mean,river_discharge_median,river_discharge_max,river_discharge_min&past_days=<n>&forecast_days=<m>` returning JSON with `latitude`, `longitude`, `daily_units`, and parallel arrays `daily.time[]` (ISO date) and `daily.river_discharge*[]` (`m³/s`).
- **Evidence:** `docs/DATA.md`, `docs/data/fixtures/open-meteo-flood-sibiu-cibin-2026-12-13.json`.

### C-002 · INHGA (hidro.ro) HTML warnings and daily bulletins
- **Status:** approved
- **Confirmed:** 2026-12-13
- **Interface:** Public HTML pages `GET https://www.hidro.ro/avertizari-2/` (links to `/warning/...` with warning number, severity code `galben`/`portocaliu`/`rosu`, validity interval, and affected basins) and `GET https://www.hidro.ro/bulletin_type/buletin-hidrologic-zilnic/` (narrative daily bulletins; WP REST endpoints `/wp-json/wp/v2/bulletin` and `/warning` return `404`).
- **Evidence:** `docs/DATA.md`, `docs/data/fixtures/hidro-avertizari-2026-12-13.html`, `docs/data/fixtures/hidro-warning-latest-2026-12-13.html`, `docs/data/fixtures/hidro-caracterizarea-raurilor-2026-12-11-12.html`.

### C-003 · ABA Olt historical daily hydro PDF format
- **Status:** approved
- **Confirmed:** 2026-12-13
- **Interface:** Archival PDF report *„Raport zilnic date hidro”* (2021–2022 public Digi Storage folders; 2026 links are password-protected) with tabular columns `Cod | Nume | Curs Apa | Data | CA | CI | CP | H | Tend | Prec | Fenomene iarna | Gros Zap`, where `CA/CI/CP/H` are integers in `cm` relative to local gauge zero (`H` may be negative).
- **Evidence:** `docs/DATA.md`, `docs/field/Raport Masuratori Hidro Web08042022.pdf`.
