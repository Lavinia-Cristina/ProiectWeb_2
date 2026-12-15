import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPool } from './pool.js';
import { runMigrations } from './migrate.js';

const __filename = fileURLToPath(import.meta.url);

// Verified 6-station network along Cibin -> Hartibaciu -> Olt (D-006, D-007, docs/DATA.md)
export const SEED_STATIONS = [
  {
    slug: 'gura-raului-cibin',
    externalCode: null,
    name: 'Gura Râului — Râul Cibin',
    riverName: 'Cibin',
    county: 'Sibiu',
    basin: 'Olt',
    latitude: 45.73,
    longitude: 23.975,
    glofasLat: 45.725006,
    glofasLon: 23.975006,
    caCm: null,
    ciCm: null,
    cpCm: null,
    upstreamSlug: null,
  },
  {
    slug: 'cristian-cibin',
    externalCode: null,
    name: 'Cristian / Orlat — Râul Cibin',
    riverName: 'Cibin',
    county: 'Sibiu',
    basin: 'Olt',
    latitude: 45.783,
    longitude: 24.028,
    glofasLat: 45.775,
    glofasLon: 24.02501,
    caCm: null,
    ciCm: null,
    cpCm: null,
    upstreamSlug: 'gura-raului-cibin',
  },
  {
    slug: 'sibiu-cibin',
    externalCode: null,
    name: 'Sibiu — Râul Cibin',
    riverName: 'Cibin',
    county: 'Sibiu',
    basin: 'Olt',
    latitude: 45.798,
    longitude: 24.151,
    glofasLat: 45.775,
    glofasLon: 24.175003,
    caCm: 300,
    ciCm: 350,
    cpCm: null,
    upstreamSlug: 'cristian-cibin',
  },
  {
    slug: 'casolt-hartibaciu',
    externalCode: null,
    name: 'Cașolț / Cornățel — Râul Hârtibaciu',
    riverName: 'Hârtibaciu',
    county: 'Sibiu',
    basin: 'Olt',
    latitude: 45.775,
    longitude: 24.275,
    glofasLat: 45.775,
    glofasLon: 24.27501,
    caCm: null,
    ciCm: null,
    cpCm: null,
    upstreamSlug: null,
  },
  {
    slug: 'talmaciu-cibin',
    externalCode: '42383',
    name: 'Tălmaciu — Râul Cibin',
    riverName: 'Cibin',
    county: 'Sibiu',
    basin: 'Olt',
    latitude: 45.675,
    longitude: 24.225,
    glofasLat: 45.675003,
    glofasLon: 24.225006,
    caCm: 150,
    ciCm: 250,
    cpCm: 300,
    upstreamSlug: 'sibiu-cibin',
  },
  {
    slug: 'cornet-olt',
    externalCode: '42318',
    name: 'Cornet — Râul Olt',
    riverName: 'Olt',
    county: 'Vâlcea',
    basin: 'Olt',
    latitude: 45.425,
    longitude: 24.225,
    glofasLat: 45.425003,
    glofasLon: 24.225006,
    caCm: 200,
    ciCm: 350,
    cpCm: 530,
    upstreamSlug: 'talmaciu-cibin',
  },
];

// Downstream localities with estimated hydrological travel times (D-007, TWIST-03)
export const SEED_LOCALITIES = [
  {
    slug: 'mohu-selimbar',
    name: 'Mohu / Șelimbăr',
    county: 'Sibiu',
    riverName: 'Cibin',
    referenceStationSlug: 'sibiu-cibin',
    propagationDelayMinutes: 45,
    plainLanguageSummary:
      'Localitate situată pe Râul Cibin imediat în aval de municipiul Sibiu. Timp estimat de propagare a undei de viitură de la stația Sibiu: aproximativ 45 de minute.',
    emergencyContacts: [
      { label: 'Număr unic de urgență', phone: '112' },
      { label: 'ISU Sibiu', phone: '0269 211 212' },
    ],
  },
  {
    slug: 'talmaciu',
    name: 'Tălmaciu',
    county: 'Sibiu',
    riverName: 'Cibin',
    referenceStationSlug: 'sibiu-cibin',
    propagationDelayMinutes: 150,
    plainLanguageSummary:
      'Localitate situată pe Râul Cibin în aval de Sibiu, aproape de confluența cu Râul Olt. Timp estimat de propagare de la stația Sibiu: aproximativ 150 de minute (2 ore și 30 de minute).',
    emergencyContacts: [
      { label: 'Număr unic de urgență', phone: '112' },
      { label: 'ISU Sibiu', phone: '0269 211 212' },
    ],
  },
  {
    slug: 'boita',
    name: 'Boița',
    county: 'Sibiu',
    riverName: 'Olt',
    referenceStationSlug: 'talmaciu-cibin',
    propagationDelayMinutes: 105,
    plainLanguageSummary:
      'Localitate situată în aval de confluența Cibin–Olt, spre defileul Oltului (Cornet). Timp estimat de propagare de la stația Tălmaciu: aproximativ 105 minute (1 oră și 45 de minute).',
    emergencyContacts: [
      { label: 'Număr unic de urgență', phone: '112' },
      { label: 'ISU Sibiu', phone: '0269 211 212' },
    ],
  },
];

export async function seedDomain(pool) {
  const stationIdsBySlug = new Map();
  const seededStations = [];

  for (const st of SEED_STATIONS) {
    const { rows } = await pool.query(
      `INSERT INTO stations (
         slug, external_code, name, river_name, county, basin,
         latitude, longitude, glofas_lat, glofas_lon,
         ca_cm, ci_cm, cp_cm, is_active, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, TRUE, NOW())
       ON CONFLICT (slug) DO UPDATE SET
         external_code = EXCLUDED.external_code,
         name = EXCLUDED.name,
         river_name = EXCLUDED.river_name,
         county = EXCLUDED.county,
         basin = EXCLUDED.basin,
         latitude = EXCLUDED.latitude,
         longitude = EXCLUDED.longitude,
         glofas_lat = EXCLUDED.glofas_lat,
         glofas_lon = EXCLUDED.glofas_lon,
         ca_cm = EXCLUDED.ca_cm,
         ci_cm = EXCLUDED.ci_cm,
         cp_cm = EXCLUDED.cp_cm,
         is_active = TRUE,
         updated_at = NOW()
       RETURNING id, slug`,
      [
        st.slug,
        st.externalCode,
        st.name,
        st.riverName,
        st.county,
        st.basin,
        st.latitude,
        st.longitude,
        st.glofasLat,
        st.glofasLon,
        st.caCm,
        st.ciCm,
        st.cpCm,
      ]
    );
    stationIdsBySlug.set(st.slug, rows[0].id);
    seededStations.push(rows[0]);
  }

  for (const st of SEED_STATIONS) {
    const upstreamId = st.upstreamSlug ? stationIdsBySlug.get(st.upstreamSlug) ?? null : null;
    await pool.query(
      'UPDATE stations SET upstream_station_id = $1, updated_at = NOW() WHERE slug = $2',
      [upstreamId, st.slug]
    );
  }

  const seededLocalities = [];
  for (const loc of SEED_LOCALITIES) {
    const refStationId = stationIdsBySlug.get(loc.referenceStationSlug);
    const { rows } = await pool.query(
      `INSERT INTO localities (
         slug, name, county, river_name, reference_station_id,
         propagation_delay_minutes, plain_language_summary, emergency_contacts_json
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       ON CONFLICT (slug) DO UPDATE SET
         name = EXCLUDED.name,
         county = EXCLUDED.county,
         river_name = EXCLUDED.river_name,
         reference_station_id = EXCLUDED.reference_station_id,
         propagation_delay_minutes = EXCLUDED.propagation_delay_minutes,
         plain_language_summary = EXCLUDED.plain_language_summary,
         emergency_contacts_json = EXCLUDED.emergency_contacts_json
       RETURNING id, slug`,
      [
        loc.slug,
        loc.name,
        loc.county,
        loc.riverName,
        refStationId,
        loc.propagationDelayMinutes,
        loc.plainLanguageSummary,
        JSON.stringify(loc.emergencyContacts),
      ]
    );
    seededLocalities.push(rows[0]);
  }

  return {
    stations: seededStations,
    localities: seededLocalities,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const pool = createPool(process.env.DATABASE_URL);
  try {
    await runMigrations(pool);
    const res = await seedDomain(pool);
    console.log(
      `Seeded domain reference data: ${res.stations.length} stations, ${res.localities.length} localities.`
    );
  } finally {
    await pool.end();
  }
}
