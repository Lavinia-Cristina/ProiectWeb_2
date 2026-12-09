# Requirements Traceability — P36

Source of truth: [docs/brief.md](./brief.md).
Every requirement starts as `TODO` and moves to `PARTIAL` or `OK` only with verifiable code, test, and live proof references.

## Must-haves

| ID | Requirement | Status (TODO/PARTIAL/OK) | Code (file:line) | Test (test name) | Live Proof (URL or step) |
|---|---|---|---|---|---|
| MUST-01 | Ingestie programată idempotentă din sursele oficiale INHGA (`hidro.ro`) și ABA Olt (`apeolt.ro`), cu parsere izolate per sursă și fixtures reale. | TODO | - | - | - |
| MUST-02 | Compararea cotelor colectate cu pragurile oficiale CA / CI / CP și clasificarea stării (`normal` / `atenție` / `inundație` / `pericol`). | TODO | - | - | - |
| MUST-03 | Hartă stații hidrometrice pentru aria aleasă (Județul Sibiu / Bazinul hidrografic Olt, inclusiv stația Sibiu pe râul Cibin + stații ABA Olt / INHGA). | TODO | - | - | - |
| MUST-04 | Pagină stație cu grafic pe 7 / 30 / 90 zile, pragurile oficiale CA / CI / CP și tendința pe 6 / 12 / 24h. | TODO | - | - | - |
| MUST-05 | Abonare la alerte (email + Telegram) per stație și/sau localitate din aval, cu deduplicare a notificărilor. | TODO | - | - | - |
| MUST-06 | Afișare avertizări oficiale hidrologice (`cod galben` / `cod portocaliu` / `cod roșu`). | TODO | - | - | - |
| MUST-07 | Pagină publică per localitate din aval, redactată în limbaj simplu. | TODO | - | - | - |
| MUST-08 | Pagină calitate date (rulări ingestie, prospețime, erori și lipsuri per sursă/stație). | TODO | - | - | - |
| MUST-09 | Sistem de roluri (`vizitator`, `abonat`, `admin`) cu drepturi distincte. | TODO | - | - | - |

## Technical

| ID | Requirement | Status (TODO/PARTIAL/OK) | Code (file:line) | Test (test name) | Live Proof (URL or step) |
|---|---|---|---|---|---|
| TECH-01 | Stack Node.js + Express + PostgreSQL, cu mediu local reproductibil prin Docker Compose (`postgres:16`). | TODO | - | - | - |
| TECH-02 | Migrări de bază de date versionate și reproductibile. | TODO | - | - | - |
| TECH-03 | Schemă PostgreSQL cu minim 6 tabele și relații reale (chei străine și constrângeri). | TODO | - | - | - |
| TECH-04 | Deploy de producție pe Render (Web Service, deploy automat din `main`) conectat la PostgreSQL persistent extern (Neon / Supabase). | TODO | - | - | - |
| TECH-05 | Declanșare programată a ingestiei în producție fără tunel (aplicația funcționează independent de laptop). | TODO | - | - | - |
| TECH-06 | Fără cod mort (no dead code) în repository. | TODO | - | - | - |
| TECH-07 | CI automat pe instanță reală `postgres:16`, care rulează testele, `ledger-lint.py` și `npm audit`. | TODO | - | - | - |

## Security

| ID | Requirement | Status (TODO/PARTIAL/OK) | Code (file:line) | Test (test name) | Live Proof (URL or step) |
|---|---|---|---|---|---|
| SEC-01 | Autentificare și RBAC impuse server-side, returnând `401` pentru neautentificat și `403` pentru neautorizat. | TODO | - | - | - |
| SEC-02 | Rate limiting persistat în baza de date (nu in-memory). | TODO | - | - | - |
| SEC-03 | Protecție HTTP prin Helmet, inclusiv CSP și HSTS. | TODO | - | - | - |
| SEC-04 | Fără secrete de fallback în cod (niciun `|| 'dev-secret'` sau echivalent); validare strictă la pornire. | TODO | - | - | - |
| SEC-05 | Normalizare și validare `BASE_URL`. | TODO | - | - | - |
| SEC-06 | Stream-uri și token-uri private protejate (fără acces neautorizat sau expunere în loguri/răspunsuri). | TODO | - | - | - |

## Twist

| ID | Requirement | Status (TODO/PARTIAL/OK) | Code (file:line) | Test (test name) | Live Proof (URL or step) |
|---|---|---|---|---|---|
| TWIST-01 | Histereză per stație: intrare în alertă la `CA`, ieșire la `CA - X cm` și/sau după `Y ore`. | TODO | - | - | - |
| TWIST-02 | Detecție „creștere rapidă” pe fereastră glisantă cu date neuniforme și găuri, acoperită de minim 6 teste pe serii cu găuri. | TODO | - | - | - |
| TWIST-03 | Propagare în aval către localități cu întârzierea estimată și explicație afișată în pagina alertei. | TODO | - | - | - |

## Definition of Done & Human Input

| ID | Requirement | Status (TODO/PARTIAL/OK) | Code (file:line) | Test (test name) | Live Proof (URL or step) |
|---|---|---|---|---|---|
| DOD-01 | `DATA.md` documentează sursele oficiale INHGA (`hidro.ro`) și ABA Olt (`apeolt.ro`) și formatul datelor colectate. | TODO | - | - | - |
| DOD-02 | Minim 14 zile de date reale colectate live pentru minim 5 stații din aria aleasă. | TODO | - | - | - |
| DOD-03 | Minim 6 teste automate care verifică histereza și „creșterea rapidă” pe serii cu găuri. | TODO | - | - | - |
| DOD-04 | Alertă Telegram reală livrată și deduplicată. | TODO | - | - | - |
| DOD-05 | Pagina publică a localității validată prin discuție cu 3 oameni dintr-o localitate afectată de inundații. | TODO | - | - | - |
| DOD-06 | `FIELD.md` completat cu fișa de teren de la minim o stație/miră (ex. Cibin în Sibiu), poza mirei și comparația cu valoarea publicată oficial. | TODO | - | - | - |
