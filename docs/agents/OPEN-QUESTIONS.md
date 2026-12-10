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
- Q-002 · How do we screenshot this app (light and dark)?
- Q-003 · What data sources or external APIs provide river levels and flood alerts?
- Q-004 · What are the flood alert threshold levels, domain terms, and user roles? · _investigating_
- Q-005 · What is the release and deployment flow (branches, hosting, environments)? · _answered_

---

## Q-001 · What tech stack, framework, and runtime will this project use?
- **Status:** answered
- **Answered:** 2026-12-09 (aligned 2026-12-10) — Node.js (ESM, `>=22`, LTS 22 in Docker/CI) + Express + PostgreSQL 16 (local via Docker Compose). Recorded as `D-001`.
- **Blocks:** Application layout, install/build/run/test/lint commands in AGENTS.md, and ARCHITECTURE.md.
- **Who answers:** Project owner

## Q-002 · How do we screenshot this app (light and dark)?
- **Status:** open
- **Blocks:** Automated UI screenshot verification command in AGENTS.md section 2 and `/build` UI checks (Phase A+B skeleton checked manually in browser; tool to be chosen before visual domain screens).
- **Who answers:** Project owner

## Q-003 · What data sources or external APIs provide river levels and flood alerts?
- **Status:** open
- **Proposed answer:** Official sources INHGA (`hidro.ro`) and ABA Olt (`apeolt.ro`) per `docs/brief.md`; exact endpoints/HTML schemas to be confirmed when building `DATA.md` and parsers.
- **Blocks:** Data ingestion architecture, external contracts in `CONTRACTS.md`, and station data model.
- **Who answers:** Project owner

## Q-004 · What are the flood alert threshold levels, domain terms, and user roles?
- **Status:** investigating
- **Proposed answer:** User roles settled (`vizitator`, `abonat`, `admin`) and threshold codes (`CA`, `CI`, `CP` → `normal`, `atenție`, `inundație`, `pericol`) from `docs/brief.md`; per-station hysteresis values (`X cm` / `Y ore`) and final community vocabulary remain TBD until official Sibiu/Olt data analysis and field interviews.
- **Blocks:** Domain vocabulary in `CONTEXT.md`, alert rules, and UI screens in `docs/design/registry.yaml`.
- **Who answers:** Project owner

## Q-005 · What is the release and deployment flow (branches, hosting, environments)?
- **Status:** answered
- **Answered:** 2026-12-09 — Auto-deploy from `main` to Render Web Service + external persistent PostgreSQL on Neon, with GitHub Actions CI on `push` and `pull_request` using real `postgres:16`. Recorded as `D-002`.
- **Blocks:** Release procedure in AGENTS.md section 5 and deployment architecture.
- **Who answers:** Project owner
