# FIELD.md — Observație de teren și validare cu comunitatea (P36 · Râul Cibin, Sibiu)

> **Principiu de integritate:** Acest fișier documentează exclusiv observații fizice reale realizate de autor la Râul Cibin (`12.12.2026`), surse oficiale/API verificate la `13.12.2026` și cele 3 răspunsuri reale primite din comunitate la `13.12.2026`. Niciun citat sau detaliu nu este inventat.

---

## 1. Fișă de teren — Stația hidrometrică Râul Cibin (Municipiul Sibiu)

- **Curs de apă:** Râul Cibin (bazinul hidrografic Olt / ABA Olt).
- **Localizare:** Stația hidrometrică de pe malul Râului Cibin din municipiul Sibiu (cabina verde a stației + trepte de acces + șir de mire hidrometrice eșalonate pe mal + pluviometru).
- **Data și ora observației și a fotografiilor:** Sâmbătă, **12 decembrie 2026, ora 13:21** (ora locală, EET / `UTC+2`).
- **Data verificării comparative cu sursele online:** Duminică, **13 decembrie 2026**.

### 1.1. Fotografii realizate la fața locului

| Fișier | Ce se vede verificabil în fotografie | Data & ora | Mărime (B) | SHA-256 |
|---|---|---|---:|---|
| [`docs/field/Mira cu cota.jpeg`](field/Mira%20cu%20cota.jpeg) | Vedere de ansamblu din malul opus: cabina stației hidrometrice, gardul de protecție, scările spre albie și șirul complet de mire eșalonate pe taluz (de la oglinda apei până lângă cabină). | `2026-12-12 13:21` | `350937` | `a5621c104ad07417c008bb79bef2c445152332f6a8d819b862de2f229e8ef89e` |
| [`docs/field/Mire Cibin de aproape.jpeg`](field/Mire%20Cibin%20de%20aproape.jpeg) | Prim-plan pe primele două mire dinspre apă: mira albă inferioară gradată **`20–24 dm`** (`200–240 cm`) și mira verde gradată **`25–39 dm`** (`250–390 cm`), pe care se citesc clar gradațiile **`30 dm` (`300 cm`)** și **`35 dm` (`350 cm`)**. Oglinda apei se află vizibil **sub `20 dm` (`< 200 cm`)**. | `2026-12-12 13:21` | `352454` | `07f6039a71b37ab313bf4c5ba8cd97f222fe3a72e6fd9cfb504081b50f355f75` |
| [`docs/field/Mire Cibin.jpeg`](field/Mire%20Cibin.jpeg) | Perspectivă laterală de lângă cabină și pluviometru spre albia Râului Cibin, mirele inferioare și zidul de sprijin de pe malul opus. Apă curgătoare liberă, fără pod de gheață în secțiune. | `2026-12-12 13:21` | `379654` | `57a5c5bfae29a6fb5e6916b190a2cedec944c37ceff55f51ca3c08a102c4389f` |

### 1.2. Citirea din teren vs. praguri și surse oficiale / API

| Sursă / referință | Valoare / stare observată | Interpretare și comparație directă |
|---|---|---|
| **Citire directă la miră (teren, `12.12.2026 13:21`)** | Nivel apă **sub `20 dm` (`< 200 cm`)**; baza mirei `20–24 dm` complet uscată deasupra apei. | Stare **Normal** (regim scăzut de iarnă). Pe mira verde eșalonată se disting clar gradațiile `30–35 dm` corespunzătoare pragurilor de referință **`CA = 300 cm`** și **`CI = 350 cm`** (marjă de siguranță `> 100 cm` sub `CA`). |
| **INHGA (`hidro.ro`) — buletine `11–13.12.2026` și avertizări** | Buletinul `11.12 07:00 – 12.12 07:00` indică debite **staționare (`30–80%` din mediile multianuale lunare)**; buletinul `12.12 07:00 – 13.12 07:00` menține debite relativ staționare. **Nicio avertizare activă** pe Olt / Cibin (ultima atenționare INHGA: Nr. 111 din `26.11.2026`, Banat). | **Concordant calitativ** cu nivelul scăzut din teren. Totuși, `hidro.ro` **nu publică un tabel numeric zilnic** cu cota `H (cm)` pentru Râul Cibin în regim normal (menționează stații nominal doar când depășesc `CA`, ex. `Urlui – Furculești` în `11–12.12.2026`). |
| **ABA Olt (`apeolt.ro` + `storage.rcs-rds.ro`)** | Link-urile curente pentru 2026 cer parolă (`This link is password protected`); `gis2.rowater.ro:8989` a dat timeout la `13.12.2026`. Arhiva PDF publică din `2022-04-08` ([`Raport Masuratori Hidro Web08042022.pdf`](field/Raport%20Masuratori%20Hidro%20Web08042022.pdf)) conține pe Cibin doar stația **`42383 TALMACIU`** (`CA=150 cm`, `CI=250 cm`, `CP=300 cm`, `H=23 cm` la `2022-04-08`). | **Nu există valoare numerică oficială publică ABA Olt pentru `12.12.2026`**, ceea ce confirmă din teren necesitatea strategiei multi-sursă documentate în [`docs/DATA.md`](DATA.md). De asemenea, arată că pragurile diferă semnificativ între secțiunea urbană îndiguită Sibiu (`CA=300 cm / CI=350 cm` vizibile pe miră) și secțiunea din aval `42383 TALMACIU` (`CA=150 cm / CI=250 cm / CP=300 cm`). |
| **Open-Meteo Flood API (Copernicus GloFAS v4) — celula `sibiu-cibin` (`45.775, 24.175003`)** | `2026-12-12`: **`2.84 m³/s`** (`2026-12-13`: **`2.78 m³/s`**), în treimea inferioară a intervalului de 30 de zile (`1.72 – 9.38 m³/s`). | **Concordant** cu observația de teren (nivel mic, fără viitură, tendință ușor descrescătoare/staționară). Unitatea este debit (`m³/s`), nu cotă la miră (`cm`), motiv pentru care aplicația afișează distinct debitul modelat și cota la miră. |

### 1.3. Concluzii de produs derivate din vizita de teren

1. **Gradațiile fizice sunt în decimetri (`dm`), iar pragurile oficiale în centimetri (`cm`):** pe miră scrie `20`, `25`, `30`, `35` (decimetri), în timp ce rapoartele ABA Olt și avertizările INHGA exprimă `CA / CI / CP` în centimetri (`200`, `250`, `300`, `350 cm`). Pagina stației și pagina localității trebuie să explice simplu această corespondență (ex. *„300 cm = 3,0 m pe mira de la mal”*).
2. **Nevoia de context clar când nu există date oficiale zilnice publice de la ABA Olt:** un locuitor din Sibiu sau Tălmaciu nu poate verifica astăzi cota Cibinului pe `apeolt.ro` (link-uri parolate) și nici pe `hidro.ro` (doar text narativ național). Afișarea transparentă a sursei active (debit zilnic Copernicus GloFAS + avertizări oficiale INHGA + praguri de referință ABA Olt) rezolvă o problemă reală de acces la informație.

---

## 2. Validare cu comunitatea (3 persoane dintr-o localitate afectată de inundații)

> **Status curent (`2026-12-13`):** Completat cu cele **3 răspunsuri reale** primite la `2026-12-13` (rămâne de completat de către autor doar câmpul de profil/localitate/acord acolo unde este marcat `[COMPLETEAZĂ TU: ...]`).

### Protocol de discuție (validare alerte și pagina `DS-04`)
1. Când și cum ați vrea să fiți notificat dacă crește nivelul râului?
2. Cât de devreme și pe ce canal preferați alerta?
3. Cât de clari vă sunt termenii oficiali `CA` (cota de atenție), `CI` (cota de inundație), `CP` (cota de pericol)?

### Persoana 1
- **Profil / localitate / acord:** `[COMPLETEAZĂ TU: prenume/inițiale + localitate + acord da]`
- **Data discuției:** `2026-12-13`
- **Citat exact (fapte reale):**
  - Întrebarea 1 (când vrea alertă): *„Aș vrea să fiu notificat/să știu când crește peste limitele lui normale mai întâi, iar dacă are o creștere alarmantă să știu că e risc de pericol.”*
  - Întrebarea 2 (cât de devreme / canal): *„Ar fi «comod» să fie proporțional: dacă creșterea e lentă, să știu cu o zi înainte, iar dacă e rapidă, să știu cât mai repede se poate.”*
  - Întrebarea 3 (termeni CA/CI/CP): *„Ca și om de rând, consider că niciunul din termeni nu îmi este foarte clar, deoarece niciuna din instituțiile publice nu are campanii de înștiințare. Deci, mi-ar plăcea ca, măcar o aplicație pe care o folosesc, să îmi explice puțin termenii și să pot să mă ghidez să știu când e pericol.”*
- **Ce schimbăm în aplicație pe baza feedback-ului:** prag de atenție înainte de pericol + alertare imediată pentru creșteri rapide (regula Twist) vs. avertizare cu ~24h înainte la creșteri lente (prognoză), plus ghid clar pe `DS-04` care explică în limbaj simplu ce înseamnă `CA` / `CI` / `CP` și când există risc real.

### Persoana 2
- **Profil / localitate / acord:** `[COMPLETEAZĂ TU: prenume/inițiale + localitate + acord da]`
- **Data discuției:** `2026-12-13`
- **Citat exact (fapte reale):** *„1. Alertă la telefon ! 2. Depinde de caz: 5 minute, 30 minute, 0 oră, o zi ! 3. este ok”*
- **Ce schimbăm în aplicație pe baza feedback-ului:** prioritate pe notificări directe pe telefon (Telegram / email), cu timp de alertare adaptat urgenței (câteva minute – 30 min în situații critice/rapide vs. 1h–1 zi în evoluție treptată).

### Persoana 3
- **Profil / localitate / acord:** `[COMPLETEAZĂ TU: prenume/inițiale + localitate + acord da]`
- **Data discuției:** `2026-12-13`
- **Citat exact (fapte reale):** *„1. Ca sa supraviețuiesc, notificare. 2. 30 minute în Telegram 3. cota de atentie”*
- **Ce schimbăm în aplicație pe baza feedback-ului:** confirmarea canalului Telegram ca opțiune principală de notificare rapidă (~30 min) și evidențierea „Cotei de atenție” ca punct de reper de bază în `DS-04`, explicând alături și treptele următoare (`CI`, `CP`).
