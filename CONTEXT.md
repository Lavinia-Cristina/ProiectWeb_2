# CONTEXT — ProiectWeb_2 vocabulary

<!-- graffino-agentic:begin v1 -->
> The approved terms for this project. Use each term exactly as defined, in the part
> of speech given. Never swap in a synonym; never use a word on an _Avoid_ line.
<!-- graffino-agentic:end -->

Approved via `Q-004` (`2026-12-15`), grounded in `D-005`, `D-006`, `D-007`, and `docs/FIELD.md`.

## Hydrological thresholds
- **`CA`** (noun — *Cota de atenție*): first official river-level threshold in `cm` relative to local gauge zero; entering `level_cm >= CA` moves a station into `atentie`. _Avoid:_ "prag galben", "nivel de avertizare".
- **`CI`** (noun — *Cota de inundație*): second official river-level threshold in `cm`; entering `level_cm >= CI` moves a station into `inundatie`. _Avoid:_ "prag portocaliu".
- **`CP`** (noun — *Cota de pericol*): third official river-level threshold in `cm`; entering `level_cm >= CP` moves a station into `pericol`. _Avoid:_ "prag roșu", "cotă critică".

## Hydrological states
- **`normal`** (status code; Romanian UI label: *Normal*): water level below `CA` (and outside an active hysteresis hold window).
- **`atentie`** (status code; Romanian UI label: *Atenție*): water level at or above `CA` (or held in hysteresis before dropping to `CA - X` for `Y` hours).
- **`inundatie`** (status code; Romanian UI label: *Inundație*): water level at or above `CI`.
- **`pericol`** (status code; Romanian UI label: *Pericol*): water level at or above `CP`.
- **`stale`** (status code; Romanian UI label: *Fără date recente*): station without a fresh non-forecast reading within the source's expected freshness window (e.g. `> 36 h` for daily Open-Meteo GloFAS). _Avoid:_ "offline", "inactiv".

## Measurement units
- **`dm`** (unit — decimetre): graduation printed on physical staff gauges along Râul Cibin (`1 dm = 10 cm`, e.g. `30 dm = 300 cm = 3,0 m`).
- **`cm`** (unit — centimetre): official storage and threshold unit for `stations.ca_cm / ci_cm / cp_cm` and `measurements.level_cm` relative to local gauge zero (negative integers allowed, e.g. `-66 cm` at `42318 CORNET`). Show plain-language meter equivalence on public pages (`DS-04`).
- **`m³/s`** (unit — cubic metres per second): modeled river discharge stored strictly in `measurements.discharge_m3s*` (Open-Meteo GloFAS v4). Never convert synthetically to `cm`. _Avoid:_ mixing `m³/s` values into `level_cm`.

## User roles
- **`vizitator`** (noun): unauthenticated public user with read-only access to station maps, station details, warnings, locality pages, and data quality. _Avoid:_ "guest", "anonim".
- **`abonat`** (noun): authenticated resident/subscriber who manages personal alert subscriptions (`email` / `telegram`). _Avoid:_ "user", "client", "member".
- **`admin`** (noun): authenticated administrator who manages station thresholds, hysteresis/propagation parameters, and manual operational triggers (`401`/`403` enforced server-side).

## Notification channels
- **`email`** (channel code): email alert delivery channel (`subscriptions.channel = 'email'`).
- **`telegram`** (channel code): Telegram instant alert delivery channel (`subscriptions.channel = 'telegram'`).
