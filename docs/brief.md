# P36 · Cotele râurilor și alerte de inundații pentru județul tău

- **Cod proiect:** P36
- **Categorie:** B — Date publice
- **Dificultate:** ★★★

## 1. Descriere pe scurt
Aplicație web care colectează zilnic (sau mai des) cotele apelor de la stațiile hidrometrice din bazinul ales, le compară cu pragurile oficiale **CA / CI / CP** (`normal` / `atenție` / `inundație` / `pericol`), arată tendințe și trimite alerte localităților din aval.

## 2. Arie și scop ales
- **Focus principal:** **Râul Cibin și afluenții săi din județul Sibiu** (administrativ parte din Bazinul Hidrografic Olt / ABA Olt).
- **Stații vizate (minim 5):** prioritar stații hidrometrice de pe **Râul Cibin** (și afluenții săi din județul Sibiu), completate cu stații vecine din județul Sibiu / bazinul Olt **doar dacă** în datele oficiale reale de pe `apeolt.ro` / `hidro.ro` nu există 5 stații distincte pe Cibin. Lista exactă de stații, pragurile `CA / CI / CP` și timpii de propagare se stabilesc exclusiv după analiza surselor oficiale reale.

## 3. Stack și hosting ales
- **Backend & DB:** Node.js + Express + PostgreSQL.
- **Mediu local:** Docker Compose (`postgres:16`).
- **Producție:** Render (Web Service, deploy automat din branch-ul `main`) + PostgreSQL persistent extern (Neon / Supabase) + declanșare programată fără tunel (aplicația funcționează independent de laptop).

## 4. Contribuție umană (`DATA.md` + `FIELD.md`)
- **Surse oficiale (`DATA.md`):** INHGA (`hidro.ro`) + ABA Olt (`apeolt.ro`).
- **Istoric real:** minim 14 zile de date reale colectate pentru minim 5 stații (prioritar pe Râul Cibin; completare cu stații vecine din județul Sibiu / bazinul Olt doar dacă nu sunt 5 stații distincte pe Cibin în datele oficiale).
- **Fișă de teren (`FIELD.md`):** vizită la stația/mira de pe **râul Cibin în municipiul Sibiu** (nu pe cursul principal al Oltului), cu poză a mirei + comparație între citirea din teren și valoarea publicată oficial.
- **Validare cu comunitatea (`FIELD.md`):** discuție cu 3 oameni dintr-o localitate afectată de inundații.

## 5. Cerințe funcționale obligatorii (Must-haves)
1. **Ingestie programată idempotentă:** colectare periodică din sursele oficiale, cu parsere izolate per sursă și fixtures reale.
2. **Hartă stații:** hartă cu stațiile hidrometrice monitorizate și starea lor curentă față de pragurile CA / CI / CP (`normal` / `atenție` / `inundație` / `pericol`).
3. **Pagină stație:** grafic pe `7 / 30 / 90` zile, pragurile oficiale (`CA`, `CI`, `CP`) marcate și tendința pe `6 / 12 / 24h`.
4. **Abonare alerte:** abonare prin **email + Telegram** per stație și/sau localitate din aval.
5. **Avertizări oficiale:** preluare și afișare avertizări hidrologice oficiale (`cod galben` / `cod portocaliu` / `cod roșu`).
6. **Pagină publică localitate:** pagină publică dedicată fiecărei localități din aval, redactată în limbaj simplu.
7. **Pagină calitate date:** vizibilitate asupra rulărilor de ingestie, prospețimii datelor, erorilor și lipsurilor pe sursă/stație.
8. **Roluri:** `vizitator`, `abonat`, `admin`.

## 6. Reguli tehnice și de securitate (lecții din Proiect I)
- **Mediu local reproductibil:** Docker Compose local cu PostgreSQL (`postgres:16`).
- **Migrări DB:** migrări versionate de bază de date.
- **Model de date:** minim 6 tabele cu relații reale (chei străine și constrângeri de integritate).
- **Autentificare & RBAC server-side:** protecție impusă pe server cu coduri HTTP corecte (`401` pentru neautentificat, `403` pentru neautorizat).
- **Rate limiting persistent:** stocat în baza de date (nu in-memory).
- **Hardening HTTP:** Helmet cu CSP și HSTS configurate.
- **Secrete stricte:** fără secrete de fallback în cod (fără `|| 'dev-secret'` sau echivalente).
- **URL de bază valid:** normalizare și validare `BASE_URL`.
- **Resurse private protejate:** stream-uri și token-uri private securizate.
- **Igienă cod:** fără cod mort (no dead code).
- **CI:** rulat pe instanță reală `postgres:16` + `ledger-lint.py` + `npm audit`.

## 7. Twist (logica de domeniu avansată)
1. **Histereză per stație:** prag `CA` la intrarea în stare de alertă, respectiv `CA - X cm` și/sau `Y ore` pentru ieșirea din alertă, prevenind oscilațiile repetate.
2. **„Creștere rapidă” pe fereastră glisantă:** detecție pe serii cu date neuniforme și găuri, verificată prin minim 6 teste dedicate pe serii cu găuri.
3. **Propagare în aval:** modelarea propagării de la stație către localitățile din aval cu întârzierea estimată și explicație afișată clar în pagina alertei.

## 8. Definition of Done
- Minim 14 zile de date reale colectate live pentru minim 5 stații.
- Minim 6 teste automate pentru histereză + „creștere rapidă” cu găuri în serii.
- Alertă Telegram trimisă și deduplicată.
- Pagina publică a localității validată cu 3 oameni dintr-o localitate afectată de inundații.
- `FIELD.md` completat cu poza mirei și comparația cu valoarea publicată oficial.
