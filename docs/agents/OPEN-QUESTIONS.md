# Open questions — ProiectWeb_2

<!-- graffino-agentic:begin v1 -->
> Unknowns. Work that depends on an open question is out of scope until it is
> answered. Only the user answers; an agent never answers by guessing. An agent may
> write a `Proposed answer` the evidence supports; the question stays
> `investigating` until the user confirms it.
> Answered entries stay, with the answer and date, and usually become a D- or PATTERN-.
<!-- graffino-agentic:end -->

## Index
- Q-001 · What tech stack, framework, and runtime will this project use? · _answered_
- Q-002 · How do we screenshot this app (light and dark)? · _answered_
- Q-003 · What data sources or external APIs provide river levels and flood alerts? · _answered_
- Q-004 · What are the flood alert threshold levels, domain terms, and user roles? · _answered_
- Q-005 · What is the release and deployment flow (branches, hosting, environments)? · _answered_

---

## Q-001 · What tech stack, framework, and runtime will this project use?
- **Status:** answered
- **Answered:** 2026-12-09 (aligned 2026-12-10) — Node.js (ESM, `>=22`, LTS 22 in Docker/CI) + Express + PostgreSQL 16 (local via Docker Compose). Recorded as `D-001`.
- **Blocks:** Application layout, install/build/run/test/lint commands in AGENTS.md, and ARCHITECTURE.md.
- **Who answers:** Project owner

## Q-002 · How do we screenshot this app (light and dark)?
- **Status:** answered
- **Answered:** 2026-12-16 — Playwright (Chromium headless) in `devDependencies` via `npm run screenshots` (`scripts/screenshots.mjs`), defaulting to `https://coteleraurilor.onrender.com` (with `SCREENSHOT_BASE_URL` override for local runs), saving desktop Light & Dark captures to `docs/design/screens/DS-01..DS-07.<light|dark>.png` and verifying zero horizontal scroll and zero CSP/console errors on mobile (`375px`).
- **Blocks:** Automated UI screenshot verification command in AGENTS.md section 2 and `/build` UI checks.
- **Who answers:** Project owner

## Q-003 · What data sources or external APIs provide river levels and flood alerts?
- **Status:** answered
- **Answered:** 2026-12-13 — Multi-source strategy combining Open-Meteo Flood API (Copernicus EMS GloFAS v4) for daily discharge across 6 verified Sibiu/Cibin/Hârtibaciu/Olt cells, INHGA (`hidro.ro`) HTML parser for official hydrological warnings and narrative bulletins, and ABA Olt (`apeolt.ro` 2021–2022 archive PDFs) solely for verified `CA/CI/CP` thresholds and historical fixtures (2026 links are password-protected). Recorded as `D-006` and `C-001`..`C-003`.
- **Blocks:** Data ingestion architecture, external contracts in `CONTRACTS.md`, and station data model.
- **Who answers:** Project owner

## Q-004 · What are the flood alert threshold levels, domain terms, and user roles?
- **Status:** answered
- **Answered:** 2026-12-15 — Confirmed domain terms and user roles based on `D-005`..`D-007` and the 3 completed real community interviews in `docs/FIELD.md`: threshold codes `CA` / `CI` / `CP`, hydrological states `normal` / `atentie` / `inundatie` / `pericol` / `stale`, gauge units `dm` vs `cm` (`1 dm = 10 cm`) and separate `m³/s`, user roles `vizitator` / `abonat` / `admin`, and notification channels `email` / `telegram`. Recorded in `CONTEXT.md`.
- **Blocks:** Domain vocabulary in `CONTEXT.md` and final wording on `DS-04`.
- **Who answers:** Project owner

## Q-005 · What is the release and deployment flow (branches, hosting, environments)?
- **Status:** answered
- **Answered:** 2026-12-09 — Auto-deploy from `main` to Render Web Service + external persistent PostgreSQL on Neon, with GitHub Actions CI on `push` and `pull_request` using real `postgres:16`. Recorded as `D-002`.
- **Blocks:** Release procedure in AGENTS.md section 5 and deployment architecture.
- **Who answers:** Project owner
