# TODO — P36 · Cotele râurilor și alerte de inundații (Râul Cibin · Sibiu)

Lista de task-uri operaționale, aliniată cu [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md) și deciziile aprobate (`D-001`..`D-009`).

## Faza 1 — Checkpoint P2 (Schema, Date reale, Field & Plan Twist)
- [x] Verificare surse reale live (`hidro.ro`, `apeolt.ro` + `storage.rcs-rds.ro`, Open-Meteo Flood API / GloFAS v4) și salvare fixture-uri cu SHA-256 în `docs/data/fixtures/` (`DOD-01`, `D-006`)
- [x] Redactare [`docs/DATA.md`](docs/DATA.md) cu strategia multi-sursă și manifest SHA-256 (`DOD-01`)
- [x] Observație de teren la Râul Cibin în Sibiu (`2026-12-12 13:21`) și redactare [`docs/FIELD.md`](docs/FIELD.md) (`DOD-06`)
- [x] Migrare [`migrations/002_domain.sql`](migrations/002_domain.sql) (9 tabele PostgreSQL cu FK-uri, idempotență `measurements`, `level_cm` negativ + `discharge_m3s`) (`TECH-03`)
- [x] Diagramă ER completă în [`docs/agents/ARCHITECTURE.md`](docs/agents/ARCHITECTURE.md) și [`README.md`](README.md)
- [x] Decizii `D-006`, `D-007` + contracte externe `C-001`..`C-003` în ledger
- [x] Motor pur Twist [`src/domain/twist.js`](src/domain/twist.js) + 8 teste unitare pe histereză, serii cu goluri și propagare în aval [`test/twist.test.js`](test/twist.test.js) (`TWIST-01`, `TWIST-02`, `TWIST-03`, `DOD-03`)
- [x] Pornire Docker Desktop local și rulare `npm test` complet (27/27 PASS pe `postgres:16`, inclusiv `test/domain-schema.integration.test.js`)
- [x] Completare `AI_LOG.md` (contribuție umană) și predare Checkpoint P2

## Faza 2 — Ingestie live (≥ 14 zile) și API domeniu
- [x] Seed idempotent pentru cele 6 stații verificate (`gura-raului-cibin`, `cristian-cibin`, `sibiu-cibin`, `casolt-hartibaciu`, `talmaciu-cibin`, `cornet-olt`) și localitățile din aval (Șelimbăr/Mohu, Tălmaciu, Boița)
- [x] Parser izolat `src/ingest/openMeteoFlood.js` + teste pe fixture-urile reale din `docs/data/fixtures/` (`MUST-01`, `C-001`)
- [x] Parser izolat `src/ingest/inhgaWarnings.js` pentru avertizările oficiale (`galben`/`portocaliu`/`rosu`) + teste pe fixture-urile `hidro.ro` (`MUST-01`, `MUST-06`, `C-002`)
- [x] Importer opțional `src/ingest/abaOltArchive.js` pentru arhiva PDF 2022 (`C-003`)
- [x] Endpoint cron protejat + job programat în producție fără tunel (GitHub Actions schedule) pentru colectarea zilnică ≥ 14 zile (`TECH-05`, `DOD-02`)
- [x] Provisionare Render + Neon și verificare pe URL-ul de producție (`TECH-04`)

## Faza 3 — Ecrane publice, alerte Telegram/email și administrare
- [x] Ecran `DS-02` (hartă stații + tabel live + banner avertizări oficiale INHGA) (`MUST-02`, `MUST-03`, `MUST-06`)
- [x] Ecran `DS-03` (pagină detaliu stație: grafic 7/30/90 zile, praguri `CA/CI/CP`, tendințe 6/12/24h, histereză și creștere rapidă) (`MUST-04`)
- [x] Ecran `DS-04` (pagină publică localitate în limbaj simplu + timp estimat propagare + „Ai primit alerta pentru că…”) (`MUST-07`, `TWIST-03`)
- [x] Ecran `DS-05` + trimitere și deduplicare alertă reală Telegram / email cu token protejat (`MUST-05`, `SEC-06`, `DOD-04`)
- [x] Ecran `DS-06` (calitate date: rulări `ingestion_runs`, prospețime `stale`, erori per sursă/stație) (`MUST-08`)
- [x] Ecran `DS-07` (panou admin protejat `401`/`403`: praguri, histereză, timpi propagare, declanșare manuală ingestie) (`MUST-09`)

## Faza 4 — Validare umană și finisare
- [x] Realizare discuții reale cu 3 persoane dintr-o localitate afectată de inundații și completare [`docs/FIELD.md`](docs/FIELD.md) + ajustare `DS-04` + închidere `Q-004` și `CONTEXT.md` (`DOD-05`)
- [x] Alegere și configurare unealtă automată de screenshot Light/Dark (`Q-002`) și verificare vizuală pe toate ecranele (`npm run screenshots`, `docs/design/screens/DS-01..DS-07.<light|dark>.png`)
