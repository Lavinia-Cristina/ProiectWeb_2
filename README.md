# P36 · Cotele râurilor și alerte de inundații (Râul Cibin · Județul Sibiu)

Aplicație web pentru monitorizarea cotelor și debitelor pe **Râul Cibin și afluenții săi din județul Sibiu** (Bazinul hidrografic Olt), afișarea avertizărilor oficiale INHGA și trimiterea de alerte explicabile localităților din aval.

## Stack tehnic (`D-001`, `D-002`)
- **Runtime & Web:** Node.js (ESM, `>=22`, LTS 22 în Docker/CI) + Express 5 + Helmet (CSP strict, HSTS în producție)
- **Bază de date:** PostgreSQL 16 (migrări plain SQL versionate în `migrations/`, fără ORM)
- **Deploy producție:** Render Web Service (auto-deploy din `main`, live la `https://coteleraurilor.onrender.com`) + PostgreSQL persistent extern (Neon) + ingestie programată prin GitHub Actions (`.github/workflows/ingest.yml`)
- **CI:** GitHub Actions cu serviciu real `postgres:16` (`npm run lint`, `npm test`, `ledger-lint.py`, `npm audit --omit=dev --audit-level=high`)

## Documentație de proiect
- [docs/brief.md](docs/brief.md) — cerințele și scopul P36
- [docs/DATA.md](docs/DATA.md) — sursele reale verificate (`hidro.ro`, `apeolt.ro` arhivă 2021–2022, Open-Meteo Flood API / Copernicus GloFAS v4) + manifest SHA-256 al fixture-urilor reale din `docs/data/fixtures/`
- [docs/FIELD.md](docs/FIELD.md) — fișa de teren la stația hidrometrică Râul Cibin (Sibiu, `12.12.2026 13:21`) cu fotografii verificate și validare cu 3 persoane din comunitate
- [docs/DEPLOY.md](docs/DEPLOY.md) — ghid de deploy Render + Neon, ingestie programată fără tunel și canale de alertare
- [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) — trasabilitate cerințe → cod → teste → dovezi live
- [TODO.md](TODO.md) — backlog prioritizat pe etape
- [docs/agents/ARCHITECTURE.md](docs/agents/ARCHITECTURE.md) — arhitectura aplicației și diagrama ER completă (9 tabele PostgreSQL)
- [docs/agents/DECISIONS.md](docs/agents/DECISIONS.md) & [docs/agents/CONTRACTS.md](docs/agents/CONTRACTS.md) — decizii aprobate (`D-001`..`D-009`) și contracte (`C-001`..`C-005`)

## Schemă bază de date (ER — rezumat)
Migrările [`migrations/001_init.sql`](migrations/001_init.sql) și [`migrations/002_domain.sql`](migrations/002_domain.sql) definesc **9 tabele relaționale** (`users`, `login_rate_limits`, `stations`, `localities`, `ingestion_runs`, `measurements`, `official_warnings`, `subscriptions`, `alerts`), incluzând:
- constrângere unică de idempotență `UNIQUE (station_id, measured_at, source_code)` pe `measurements`;
- stocare separată `level_cm` (întregi relativ la zero miră, inclusiv negativi) și `discharge_m3s` (`m³/s`, Open-Meteo GloFAS);
- graf amonte → aval (`stations.upstream_station_id`), timpi de propagare (`localities.propagation_delay_minutes`) și deduplicare alerte (`alerts.dedup_key`).

Diagrama Mermaid ER completă este menținută în [`docs/agents/ARCHITECTURE.md`](docs/agents/ARCHITECTURE.md).

## Rulare locală
```bash
docker compose up -d db
npm ci
npm run migrate
npm run seed
npm start
```

## Verificări de calitate
```bash
npm run lint
npm test
npm audit --omit=dev --audit-level=high
python3 docs/agents/tools/ledger-lint.py
```
