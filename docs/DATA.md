# DATA.md — Surse de date reale și fixture-uri verificate (P36 · Râul Cibin / Județul Sibiu)

> **Principiu de integritate:** Acest document conține exclusiv surse, URL-uri, răspunsuri HTTP, valori și fișiere reale verificate direct la data de **13 decembrie 2026** (plus arhiva PDF oficială ABA Olt descărcată de autor). Nu conține valori inventate sau extrapolate.

---

## 1. Rezumatul strategiei multi-sursă

Analiza tehnică efectuată la **13.12.2026** a arătat că **nicio sursă unică din România** nu oferă simultan, în 2026, acces public neparolat, praguri oficiale `CA / CI / CP`, avertizări hidrologice oficiale și serii numerice zilnice continue pentru Râul Cibin:

| Sursă | Rol în P36 | Ce oferă real | Limitare verificată la 13.12.2026 |
|---|---|---|---|
| **INHGA (`hidro.ro`)** | Avertizări oficiale (`Cod Galben / Portocaliu / Roșu`) + buletine narative zilnice | Acces public gratuit (`HTTP 200`), pagini HTML structurate pentru avertizări și buletine zilnice | În regim normal de debite, buletinele sunt **narative la nivel național**; nu există tabel zilnic cu cota `H (cm)` pentru stațiile Cibin decât dacă se depășește `CA`. Endpoint-urile WP REST `/wp-json/wp/v2/bulletin` și `/warning` returnează `404`. |
| **ABA Olt (`apeolt.ro` + `storage.rcs-rds.ro`)** | Sursă de referință oficială pentru praguri `CA / CI / CP` și structura raportului operativ | Arhivă publică PDF din 2021–2022 (`Raport zilnic date hidro`) cu praguri oficiale verificate (ex. `42383 TALMACIU \| CIBIN`, `42318 CORNET \| OLT`) | Link-urile curente spre `storage.rcs-rds.ro` cer parolă (`This link is password protected`) sau dau eroare; pagina `situatie-hidrologica/` are PDF-uri directe doar până în iunie 2022, iar `http://gis2.rowater.ro:8989/SituatieHidrologica.html` a dat **timeout (8 s)**. **Nu poate fi interogat automat pentru date curente în 2026.** |
| **Open-Meteo Flood API (Copernicus EMS GloFAS v4)** | Serii numerice zilnice automatizabile (≥ 14 zile istoric + actualizare zilnică live) pentru ≥ 5 puncte pe Cibin / Hârtibaciu / Olt | API JSON public, gratuit, fără API key (`HTTP 200`), `37` zile/apel (`past_days=30&forecast_days=7`), `37/37` valori nenule per stație | Furnizează **debit modelat (`river_discharge`, `m³/s`)** pe grilă de `0.05°` (~5 km), **nu** cotă măsurată direct la miră (`level_cm`, `cm`). Cele două mărimi sunt stocate separat și nu se convertesc artificial. |

---

## 2. Detalierea celor 3 surse reale

### 2.1. Sursa 1 — INHGA (`https://www.hidro.ro/`)

- **Operator:** Institutul Național de Hidrologie și Gospodărire a Apelor (INHGA), București.
- **Statut acces și licență:** Acces public fără autentificare; informații de interes public (Legea nr. 544/2001). Atribuire obligatorie în aplicație: *„Sursa: INHGA (hidro.ro)”*.
- **Endpoint-uri testate la `2026-12-13`:**
  1. `https://www.hidro.ro/avertizari-2/` → `HTTP 200` (`531 996 B`) — arhiva avertizărilor și atenționărilor hidrologice. Ultimul document publicat la `13.12.2026` era `https://www.hidro.ro/warning/atentionare-hidrologica-nr-111-din-26-11-2026/` (`HTTP 200`, `95 251 B`, *Cod Galben* pentru bazinul Banat în `26–27.11.2026`), confirmând **absența avertizărilor active pentru bazinul Olt / Râul Cibin** la `12–13.12.2026`.
  2. `https://www.hidro.ro/bulletin_type/buletin-hidrologic-zilnic/` → `HTTP 200` (`119 457 B`) — indexul buletinelor zilnice și de medie durată.
  3. `https://www.hidro.ro/bulletin/prognoza-medie-durata-rauri-in-intervalul-13-12-2026-ora-07-00-19-12-2026-ora-07-00/` → `HTTP 200` (`89 519 B`) — buletinul de prognoză valabil din `13.12.2026 ora 07:00`: *„Debitele medii zilnice vor fi, în general, relativ staționare...”*.
  4. `https://www.hidro.ro/bulletin/prognoza-hidrologica-pentru-rauri-in-intervalul-12-12-2026-ora-07-00-13-12-2026-ora-07-00/` → `HTTP 200` (`89 966 B`) — buletinul care acoperă ziua vizitei de teren (`12.12.2026`): *„Debitele vor fi, în general, relativ staționare...”*.
  5. `https://www.hidro.ro/bulletin/caracterizarea-starii-raurilor-in-intervalul-11-12-2026-ora-07-00-12-12-2026-ora-07-00/` → `HTTP 200` (`90 184 B`) — confirmă debite în general staționare la `30–80%` din mediile multianuale lunare și enumeră explicit doar stațiile care depășesc `CA` (în acel interval: doar `Urlui – Furculești (150+11), jud. TR`; **Râul Cibin / Sibiu / Tălmaciu nu apar peste CA**).
  6. `https://www.hidro.ro/wp-json/wp/v2/bulletin` și `.../warning` → `HTTP 404` (custom post types neexpuse în REST API).
- **Rol în ingestia P36:** Parser izolat HTML pe `avertizari-2/` (și paginile de detaliu `/warning/...`) pentru popularea tabelului `official_warnings` (`cod galben` / `cod portocaliu` / `cod roșu`, interval de valabilitate, bazine vizate, link oficial) + monitorizarea buletinelor zilnice pentru mențiuni explicite ale bazinului Olt / Cibin.

### 2.2. Sursa 2 — ABA Olt (`https://apeolt.ro/` și arhiva `storage.rcs-rds.ro`)

- **Operator:** Administrația Bazinală de Apă Olt (A.N. „Apele Române”).
- **Statut acces și blocaj real verificat la `2026-12-13`:**
  1. Pagina `https://apeolt.ro/activitatea-institutiei/structuri/managementul-situatiilor-de-urgenta/situatie-hidrologica/` (`HTTP 200`, `599 074 B`) publică legături directe spre PDF-uri **doar din decembrie 2021 – iunie 2022** (`wp-content/uploads/2021/12` .. `2022/06`).
  2. Legătura oficială către portalul ANAR de situație hidrologică în timp real (`http://gis2.rowater.ro:8989/SituatieHidrologica.html?idUnitateA=1&waterDomain=Rauri&limba=Romana`) a eșuat cu **timeout după 8 secunde** la testul direct din `13.12.2026`.
  3. Majoritatea link-urilor ABA Olt către `storage.rcs-rds.ro` (Digi Storage) pentru anii recenți / 2026 sunt protejate cu parolă (`This link is password protected`) sau returnează eroare. În conformitate cu bunele practici de securitate și acces legitim, aplicația **nu încearcă ocolirea parolelor** și nu poate face polling automat pe `apeolt.ro` în 2026.
  4. Singurele 2 link-uri publice Digi Storage identificate și verificate la `13.12.2026`:
     - `https://storage.rcs-rds.ro/links/63f1c127-ed12-49e1-7110-95d1050073c2?path=%2FAPR` → `HTTP 200` (`6 333 B`, titlu pagină: `Digi Storage - Download link for 2022`, `Shared folder 2022`).
     - `https://storage.rcs-rds.ro/links/73d8f721-eabb-4b1a-619e-a78585c44e9c` → `HTTP 200` (`6 333 B`, titlu pagină: `Digi Storage - Download link for 2021`, `Shared folder 2021`).
- **Fixture oficial PDF salvat în repo:** [`docs/field/Raport Masuratori Hidro Web08042022.pdf`](field/Raport%20Masuratori%20Hidro%20Web08042022.pdf) (*Administrația Națională Apele Române — Raport zilnic date hidro, Data 2022-04-08, flux operativ ora 06:00*).
  - **Coloane exacte:** `Cod | Nume | Curs Apa | Data | CA | CI | CP | H | Tend | Prec | Fenomene iarna | Gros Zap`.
  - **Stații relevante pentru P36 verificate în PDF:**

| Cod | Nume stație | Curs apă | Data | CA (cm) | CI (cm) | CP (cm) | H (cm) | Tend | Prec (mm) |
|---|---|---|---|---:|---:|---:|---:|:---:|---:|
| `42383` | `TALMACIU` | `CIBIN` | `2022-04-08 06:00` | `150` | `250` | `300` | `23` | `=` | `0.8` |
| `42318` | `CORNET` | `OLT` | `2022-04-08 06:00` | `200` | `350` | `530` | `-66` | `-` | `1.7` |

  - **Observații tehnice esențiale extrase din PDF:**
    - Cota `H (cm)` este exprimată relativ la „zero miră” și **poate lua valori negative** (ex. `SINCRAIENI H=-2`, `CORNET H=-66`, `BALS H=-23`). Schema DB (`measurements.level_cm`) **trebuie să permită întregi negativi**.
    - În tabelul operativ sumar al ABA Olt apar doar 9 stații reprezentative din tot bazinul Olt; pe Râul Cibin apare `42383 TALMACIU`, iar stația fizică din municipiul Sibiu (observată în `FIELD.md`) nu apare în acest tabel sumar.

### 2.3. Sursa 3 — Open-Meteo Flood API (Copernicus EMS GloFAS v4)

- **Endpoint:** `https://flood-api.open-meteo.com/v1/flood`
- **Operator & date sursă:** Open-Meteo API servind setul **Copernicus Emergency Management Service — GloFAS v4** (ECMWF / European Commission).
- **Statut acces și licență:** Public, gratuit, fără API key, JSON UTF-8 (`CC BY 4.0` pentru uz necomercial/academic, cu atribuire *„Copernicus EMS GloFAS via Open-Meteo”*).
- **Parametri folosiți la verificarea din `2026-12-13`:**
  - `daily=river_discharge,river_discharge_mean,river_discharge_median,river_discharge_max,river_discharge_min`
  - `past_days=30&forecast_days=7` → returnează **37 de zile** (`2026-11-13` .. `2026-12-19`, incluzând **31 zile istorice + ziua curentă** și 6 zile de prognoză), unitate `m³/s`, `timezone=GMT`.
- **Cele 6 puncte reale monitorizate pe rețeaua Cibin – Hârtibaciu – Olt (jud. Sibiu):**
  Fiecare punct a fost verificat că se aliniază pe o **celulă distinctă activă de râu** în grila GloFAS (`0.05°`), cu debit crescător coerent din amonte spre aval:

| Slug stație | Nume & curs de apă | Coordonate cerute (lat, lon) | Celulă GloFAS reală (lat, lon) | Debit `2026-12-12` (`m³/s`) | Debit `2026-12-13` (`m³/s`) | Min / Max 37 zile (`m³/s`) | Valori nenule |
|---|---|---|---|---:|---:|---:|---:|
| `gura-raului-cibin` | Gura Râului — Râul Cibin (amonte) | `45.730, 23.975` | `45.725006, 23.975006` | `0.25` | `0.25` | `0.16 / 0.68` | `37 / 37` |
| `cristian-cibin` | Cristian / Orlat — Râul Cibin | `45.783, 24.028` | `45.775, 24.02501` | `1.74` | `1.73` | `1.03 / 5.50` | `37 / 37` |
| `sibiu-cibin` | Sibiu — Râul Cibin *(stația din FIELD.md)* | `45.798, 24.151` | `45.775, 24.175003` | `2.84` | `2.78` | `1.72 / 9.38` | `37 / 37` |
| `casolt-hartibaciu` | Cașolț / Cornățel — Râul Hârtibaciu *(afluent Cibin)* | `45.775, 24.275` | `45.775, 24.27501` | `0.08` | `0.08` | `0.06 / 1.86` | `37 / 37` |
| `talmaciu-cibin` | Tălmaciu — Râul Cibin *(ABA Olt `42383`)* | `45.675, 24.225` | `45.675003, 24.225006` | `4.94` | `4.81` | `3.12 / 16.30` | `37 / 37` |
| `cornet-olt` | Cornet — Râul Olt *(aval confluență, ABA Olt `42318`)* | `45.425, 24.225` | `45.425003, 24.225006` | `14.63` | `13.83` | `9.89 / 70.94` | `37 / 37` |

- **Verificare hidrologică:** Debit crescător consecvent de-a lungul Râului Cibin (`0.25` → `1.73` → `2.78` → `4.81 m³/s` la Tălmaciu, după aportul afluenților inclusiv Hârtibaciu), urmat de creșterea la confluența cu Oltul spre Cornet (`13.83 m³/s`).

---

## 3. Manifest fixture-uri reale și fișiere primare (SHA-256)

Toate fixture-urile web/API au fost descărcate live la **2026-12-13** (interval `11:57–12:01 UTC`, respectiv `13:57–14:01 EET`). Fotografiile de teren au fost realizate la **2026-12-12, ora 13:21 EET**, iar PDF-ul ABA Olt a fost salvat de autor în `docs/field/`.

### 3.1. Fixture-uri web și API (`docs/data/fixtures/`)

| Fișier | Sursă / URL | Data descărcării (UTC) | Mărime (B) | SHA-256 |
|---|---|---|---:|---|
| [`hidro-avertizari-2026-12-13.html`](data/fixtures/hidro-avertizari-2026-12-13.html) | `https://www.hidro.ro/avertizari-2/` | `2026-12-13` | `531996` | `79c31dfb8a2cbc90c244ef88504caf4437d63aa31ac5685c68d1f27ec6929291` |
| [`hidro-warning-latest-2026-12-13.html`](data/fixtures/hidro-warning-latest-2026-12-13.html) | `https://www.hidro.ro/warning/atentionare-hidrologica-nr-111-din-26-11-2026/` | `2026-12-13` | `95251` | `fa3cdc8f449bbc1e0fb841f4d948ed297cda1bcb06dd3515b0af19289b80807e` |
| [`hidro-buletin-zilnic-list-2026-12-13.html`](data/fixtures/hidro-buletin-zilnic-list-2026-12-13.html) | `https://www.hidro.ro/bulletin_type/buletin-hidrologic-zilnic/` | `2026-12-13` | `119457` | `bcb0ffc30e0da01fbe0a5ce83d834a88713e2a297992a1648f98b8007158681c` |
| [`hidro-prognoza-medie-2026-12-13.html`](data/fixtures/hidro-prognoza-medie-2026-12-13.html) | `https://www.hidro.ro/bulletin/prognoza-medie-durata-rauri-in-intervalul-13-12-2026-ora-07-00-19-12-2026-ora-07-00/` | `2026-12-13` | `89519` | `99c999ea1f76be8d22fffc4c8578d5cea3ed028ba38d68fab6ca926de58c1456` |
| [`hidro-prognoza-rauri-2026-12-12-13.html`](data/fixtures/hidro-prognoza-rauri-2026-12-12-13.html) | `https://www.hidro.ro/bulletin/prognoza-hidrologica-pentru-rauri-in-intervalul-12-12-2026-ora-07-00-13-12-2026-ora-07-00/` | `2026-12-13` | `89966` | `3f8b80f35ee2187aa03acd2650d748e162fd12cc532a3e23133ad32a8092de73` |
| [`hidro-caracterizarea-raurilor-2026-12-11-12.html`](data/fixtures/hidro-caracterizarea-raurilor-2026-12-11-12.html) | `https://www.hidro.ro/bulletin/caracterizarea-starii-raurilor-in-intervalul-11-12-2026-ora-07-00-12-12-2026-ora-07-00/` | `2026-12-13` | `90184` | `f048fa3317ac8ec241b792d88f312421f5a92d24d9222085f1c1f56bb02e858a` |
| [`apeolt-situatie-hidrologica-2026-12-13.html`](data/fixtures/apeolt-situatie-hidrologica-2026-12-13.html) | `https://apeolt.ro/activitatea-institutiei/structuri/managementul-situatiilor-de-urgenta/situatie-hidrologica/` | `2026-12-13` | `599074` | `57cf0faac3d411b49f91e46e68eae2673b2dd7741f4ca8ee56fb97b75231a51d` |
| [`apeolt-storage-apr-2026-12-13.html`](data/fixtures/apeolt-storage-apr-2026-12-13.html) | `https://storage.rcs-rds.ro/links/63f1c127-ed12-49e1-7110-95d1050073c2?path=%2FAPR` | `2026-12-13` | `6333` | `91a38ee213627eea84ee881b8bfb3a5315466d914bbdc207ebef957115da4f3e` |
| [`apeolt-storage-2022-2026-12-13.html`](data/fixtures/apeolt-storage-2022-2026-12-13.html) | `https://storage.rcs-rds.ro/links/73d8f721-eabb-4b1a-619e-a78585c44e9c` | `2026-12-13` | `6333` | `f8f6b10a5d44c75cb4097d8d3a0e1489e808cdd586343d76b5b25776ec52c521` |
| [`open-meteo-flood-gura-raului-cibin-2026-12-13.json`](data/fixtures/open-meteo-flood-gura-raului-cibin-2026-12-13.json) | `https://flood-api.open-meteo.com/v1/flood?latitude=45.73&longitude=23.975&daily=river_discharge,river_discharge_mean,river_discharge_median,river_discharge_max,river_discharge_min&past_days=30&forecast_days=7` | `2026-12-13` | `1899` | `ec4097da9eaf7c4618418294ecb6e2f34e4e075cc6b713096f4dd712f0367cb1` |
| [`open-meteo-flood-cristian-cibin-2026-12-13.json`](data/fixtures/open-meteo-flood-cristian-cibin-2026-12-13.json) | `https://flood-api.open-meteo.com/v1/flood?latitude=45.783&longitude=24.028&daily=river_discharge,river_discharge_mean,river_discharge_median,river_discharge_max,river_discharge_min&past_days=30&forecast_days=7` | `2026-12-13` | `1895` | `6f5553dd07e198d956455bed93832b23c847fdc001627cc23e1072ddf7de9719` |
| [`open-meteo-flood-sibiu-cibin-2026-12-13.json`](data/fixtures/open-meteo-flood-sibiu-cibin-2026-12-13.json) | `https://flood-api.open-meteo.com/v1/flood?latitude=45.798&longitude=24.151&daily=river_discharge,river_discharge_mean,river_discharge_median,river_discharge_max,river_discharge_min&past_days=30&forecast_days=7` | `2026-12-13` | `1900` | `bf5edaffd174aee9cc5db61e2cc0d1cfe2ca1ca0886238cb2b60386b2ce82cfa` |
| [`open-meteo-flood-casolt-hartibaciu-2026-12-13.json`](data/fixtures/open-meteo-flood-casolt-hartibaciu-2026-12-13.json) | `https://flood-api.open-meteo.com/v1/flood?latitude=45.775&longitude=24.275&daily=river_discharge,river_discharge_mean,river_discharge_median,river_discharge_max,river_discharge_min&past_days=30&forecast_days=7` | `2026-12-13` | `1895` | `0162daac633ccba6d081313a350e0bbd7d353e43e0a33bb7d4e03d38805ad34d` |
| [`open-meteo-flood-talmaciu-cibin-2026-12-13.json`](data/fixtures/open-meteo-flood-talmaciu-cibin-2026-12-13.json) | `https://flood-api.open-meteo.com/v1/flood?latitude=45.675&longitude=24.225&daily=river_discharge,river_discharge_mean,river_discharge_median,river_discharge_max,river_discharge_min&past_days=30&forecast_days=7` | `2026-12-13` | `1999` | `11eb333d973d0fb25405bdf014f322775ed7d5ffd8f38e65775384f7c515c1f4` |
| [`open-meteo-flood-cornet-olt-2026-12-13.json`](data/fixtures/open-meteo-flood-cornet-olt-2026-12-13.json) | `https://flood-api.open-meteo.com/v1/flood?latitude=45.425&longitude=24.225&daily=river_discharge,river_discharge_mean,river_discharge_median,river_discharge_max,river_discharge_min&past_days=30&forecast_days=7` | `2026-12-13` | `2082` | `c9c91a4c2b1bc3c65be3912bd0dca3242e456ba196d3f4c76c1cd4b24b3b2737` |

### 3.2. Arhivă PDF ABA Olt și fotografii primare de teren (`docs/field/`)

| Fișier | Descriere | Data | Mărime (B) | SHA-256 |
|---|---|---|---:|---|
| [`Raport Masuratori Hidro Web08042022.pdf`](field/Raport%20Masuratori%20Hidro%20Web08042022.pdf) | PDF oficial ABA Olt „Raport zilnic date hidro” (Data `2022-04-08`, ora `06:00`) din arhiva publică `storage.rcs-rds.ro` | `2022-04-08` (salvat `2026-12-13`) | `102458` | `8494969d19f4512b706d3e212ea600a2f84c61832d7591e440185354dd49da45` |
| [`Mira cu cota.jpeg`](field/Mira%20cu%20cota.jpeg) | Ansamblu stație hidrometrică Râul Cibin (Sibiu), cabină și șirul de mire eșalonate | `2026-12-12 13:21` | `350937` | `a5621c104ad07417c008bb79bef2c445152332f6a8d819b862de2f229e8ef89e` |
| [`Mire Cibin de aproape.jpeg`](field/Mire%20Cibin%20de%20aproape.jpeg) | Prim-plan mire hidrometrice Cibin (`20–24 dm` și `25–39 dm`, marcaje `30 dm` / `35 dm`) | `2026-12-12 13:21` | `352454` | `07f6039a71b37ab313bf4c5ba8cd97f222fe3a72e6fd9cfb504081b50f355f75` |
| [`Mire Cibin.jpeg`](field/Mire%20Cibin.jpeg) | Perspectivă laterală stație hidrometrică Cibin, pluviometru și albie | `2026-12-12 13:21` | `379654` | `57a5c5bfae29a6fb5e6916b190a2cedec944c37ceff55f51ca3c08a102c4389f` |

---

## 4. Calitate, prospețime și reguli de ingestie

1. **Separarea unităților (`level_cm` vs. `discharge_m3s`):** Măsurătorile din surse cu miră/PDF (ABA Olt / observații de teren / eventuale depășiri raportate de INHGA) se stochează în `level_cm` (întregi în cm, inclusiv negativi); seriile zilnice din Open-Meteo GloFAS se stochează în `discharge_m3s` (`NUMERIC`, `m³/s`). Nicio valoare nu este „convertită” fictiv între cele două unități.
2. **Idempotență:** Fiecare citire este identificată unic prin `(station_id, measured_at, source_code)`, astfel încât rulările repetate ale cron-ului zilnic actualizează sau ignoră fără duplicate.
3. **Parsere izolate per sursă:** `src/ingest/openMeteoFlood.js`, `src/ingest/inhgaWarnings.js` și `src/ingest/abaOltArchive.js` rulează independent și loghează fiecare execuție în `ingestion_runs` (`ok` / `partial` / `error`, număr rânduri, mesaj eroare). Eșecul unei surse nu blochează colectarea celorlalte.
4. **Prospețime (`stale`):** O stație fără citire nouă în fereastra așteptată a sursei (ex. > 36 h pentru sursa zilnică Open-Meteo sau > 24 h pentru flux operativ) este marcată `stale` (*Fără date recente*) în pagina de calitate a datelor și pe badge-ul de stare (`D-005`).
