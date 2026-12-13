# Contracts — ProiectWeb_2

<!-- graffino-agentic:begin v1 -->
> Promises across a boundary. **Provided:** this repo owns the contract; the text
> lives here only. **Consumed:** a link to the provider's entry plus the fields this
> repo relies on. **External:** what we rely on from a third-party service.
> Changing a provided contract is a PROPOSAL (AGENTS.md → The gate) and the plan
> lists the consumers' files too. Status: `approved` · `proposed` · `superseded-by`.
<!-- graffino-agentic:end -->

## Index
- C-001 · Open-Meteo Flood API (Copernicus EMS GloFAS v4) · external
- C-002 · INHGA (hidro.ro) HTML warnings and daily bulletins · external
- C-003 · ABA Olt historical daily hydro PDF format · external

---

## Provided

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
