import { warningAffectsOltCibin } from '../ingest/inhgaWarnings.js';
import { evaluateStationSummary, isTimestampStale } from '../domain/stationMetrics.js';
import { computeDownstreamPropagation } from '../domain/twist.js';

export async function listStationsWithLatest(pool, { nowMs = Date.now() } = {}) {
  const [{ rows: stationRows }, { rows: localityRows }, { rows: recentMeasurements }] =
    await Promise.all([
      pool.query(
        `SELECT
           s.id,
           s.slug,
           s.external_code,
           s.name,
           s.river_name,
           s.county,
           s.basin,
           s.latitude,
           s.longitude,
           s.glofas_lat,
           s.glofas_lon,
           s.ca_cm,
           s.ci_cm,
           s.cp_cm,
           s.hysteresis_drop_cm,
           s.hysteresis_hold_hours,
           s.rapid_rise_cm_per_hour,
           s.rapid_rise_window_hours,
           u.slug AS upstream_station_slug
         FROM stations s
         LEFT JOIN stations u ON u.id = s.upstream_station_id
         WHERE s.is_active = TRUE
         ORDER BY s.id ASC`
      ),
      pool.query(
        `SELECT
           id,
           slug,
           name,
           county,
           river_name,
           reference_station_id,
           propagation_delay_minutes,
           plain_language_summary,
           emergency_contacts_json
         FROM localities
         ORDER BY propagation_delay_minutes ASC, id ASC`
      ),
      pool.query(
        `SELECT
           station_id,
           measured_at,
           source_code,
           level_cm,
           discharge_m3s,
           discharge_mean_m3s,
           discharge_max_m3s,
           discharge_min_m3s,
           trend_symbol,
           precipitation_mm,
           is_forecast
         FROM (
           SELECT
             m.*,
             ROW_NUMBER() OVER (PARTITION BY m.station_id ORDER BY m.measured_at DESC) AS rn
           FROM measurements m
           WHERE m.is_forecast = FALSE
         ) ranked
         WHERE rn <= 60
         ORDER BY station_id ASC, measured_at ASC`
      ),
    ]);

  const localitiesByStationId = new Map();
  for (const loc of localityRows) {
    const key = String(loc.reference_station_id);
    const list = localitiesByStationId.get(key) || [];
    list.push({
      id: loc.id,
      slug: loc.slug,
      name: loc.name,
      county: loc.county,
      river_name: loc.river_name,
      propagation_delay_minutes: loc.propagation_delay_minutes,
      plain_language_summary: loc.plain_language_summary,
      emergency_contacts: loc.emergency_contacts_json,
    });
    localitiesByStationId.set(key, list);
  }

  const measurementsByStationId = new Map();
  for (const row of recentMeasurements) {
    const key = String(row.station_id);
    const list = measurementsByStationId.get(key) || [];
    list.push(row);
    measurementsByStationId.set(key, list);
  }

  return stationRows.map((row) => {
    const stMeasurements = measurementsByStationId.get(String(row.id)) || [];
    const latestRow =
      stMeasurements.length > 0 ? stMeasurements[stMeasurements.length - 1] : null;
    const evaluation = evaluateStationSummary(row, stMeasurements, { nowMs });

    const latestMeasurement = latestRow
      ? {
          measured_at: latestRow.measured_at,
          source_code: latestRow.source_code,
          level_cm: latestRow.level_cm,
          discharge_m3s:
            latestRow.discharge_m3s === null ? null : Number(latestRow.discharge_m3s),
          discharge_mean_m3s:
            latestRow.discharge_mean_m3s === null ? null : Number(latestRow.discharge_mean_m3s),
          discharge_max_m3s:
            latestRow.discharge_max_m3s === null ? null : Number(latestRow.discharge_max_m3s),
          discharge_min_m3s:
            latestRow.discharge_min_m3s === null ? null : Number(latestRow.discharge_min_m3s),
          trend_symbol: latestRow.trend_symbol,
          precipitation_mm:
            latestRow.precipitation_mm === null ? null : Number(latestRow.precipitation_mm),
          is_forecast: false,
        }
      : null;

    return {
      id: row.id,
      slug: row.slug,
      external_code: row.external_code,
      name: row.name,
      river_name: row.river_name,
      county: row.county,
      basin: row.basin,
      latitude: row.latitude,
      longitude: row.longitude,
      glofas_lat: row.glofas_lat,
      glofas_lon: row.glofas_lon,
      ca_cm: row.ca_cm,
      ci_cm: row.ci_cm,
      cp_cm: row.cp_cm,
      hysteresis_drop_cm: row.hysteresis_drop_cm,
      hysteresis_hold_hours: row.hysteresis_hold_hours,
      rapid_rise_cm_per_hour: Number(row.rapid_rise_cm_per_hour),
      rapid_rise_window_hours: row.rapid_rise_window_hours,
      upstream_station_slug: row.upstream_station_slug,
      latest_measurement: latestMeasurement,
      is_stale: evaluation.isStale,
      status: evaluation.status,
      evaluation: {
        status: evaluation.status,
        status_meta: evaluation.statusMeta,
        is_stale: evaluation.isStale,
        latest_level_cm: evaluation.latestLevelCm,
        latest_discharge_m3s: evaluation.latestDischargeM3s,
        hysteresis: evaluation.hysteresis,
        rapid_rise: evaluation.rapidRise,
        trends: evaluation.trends,
      },
      localities: localitiesByStationId.get(String(row.id)) || [],
    };
  });
}

export async function getStationDetail(pool, slug, { days = 30, nowMs = Date.now() } = {}) {
  const validDays = days === 7 || days === 30 || days === 90 ? days : 30;
  const { rows: stationRows } = await pool.query(
    `SELECT
       s.*,
       u.slug AS upstream_station_slug,
       u.name AS upstream_station_name
     FROM stations s
     LEFT JOIN stations u ON u.id = s.upstream_station_id
     WHERE s.slug = $1 AND s.is_active = TRUE
     LIMIT 1`,
    [slug]
  );

  if (stationRows.length === 0) {
    return null;
  }
  const station = stationRows[0];

  const [{ rows: allObserved }, { rows: localities }] = await Promise.all([
    pool.query(
      `SELECT
         measured_at,
         source_code,
         level_cm,
         discharge_m3s,
         discharge_mean_m3s,
         discharge_max_m3s,
         discharge_min_m3s,
         trend_symbol,
         precipitation_mm,
         is_forecast
       FROM measurements
       WHERE station_id = $1 AND is_forecast = FALSE
       ORDER BY measured_at DESC
       LIMIT 300`,
      [station.id]
    ),
    pool.query(
      `SELECT
         id, slug, name, county, river_name, propagation_delay_minutes,
         plain_language_summary, emergency_contacts_json
       FROM localities
       WHERE reference_station_id = $1
       ORDER BY propagation_delay_minutes ASC`,
      [station.id]
    ),
  ]);

  const ordered = [...allObserved].reverse();
  const anchorMs =
    ordered.length > 0 ? Date.parse(ordered[ordered.length - 1].measured_at) : nowMs;
  const cutoffMs = anchorMs - validDays * 24 * 60 * 60 * 1000;

  const windowed = ordered
    .filter((row) => Date.parse(row.measured_at) >= cutoffMs)
    .map((row) => ({
      measured_at: row.measured_at,
      source_code: row.source_code,
      level_cm: row.level_cm,
      discharge_m3s: row.discharge_m3s === null ? null : Number(row.discharge_m3s),
      discharge_mean_m3s: row.discharge_mean_m3s === null ? null : Number(row.discharge_mean_m3s),
      discharge_max_m3s: row.discharge_max_m3s === null ? null : Number(row.discharge_max_m3s),
      discharge_min_m3s: row.discharge_min_m3s === null ? null : Number(row.discharge_min_m3s),
      trend_symbol: row.trend_symbol,
      precipitation_mm: row.precipitation_mm === null ? null : Number(row.precipitation_mm),
      is_forecast: false,
    }));

  const evaluation = evaluateStationSummary(station, ordered, { nowMs });

  return {
    station: {
      id: station.id,
      slug: station.slug,
      external_code: station.external_code,
      name: station.name,
      river_name: station.river_name,
      county: station.county,
      basin: station.basin,
      latitude: station.latitude,
      longitude: station.longitude,
      glofas_lat: station.glofas_lat,
      glofas_lon: station.glofas_lon,
      ca_cm: station.ca_cm,
      ci_cm: station.ci_cm,
      cp_cm: station.cp_cm,
      hysteresis_drop_cm: station.hysteresis_drop_cm,
      hysteresis_hold_hours: station.hysteresis_hold_hours,
      rapid_rise_cm_per_hour: Number(station.rapid_rise_cm_per_hour),
      rapid_rise_window_hours: station.rapid_rise_window_hours,
      upstream_station_slug: station.upstream_station_slug,
      upstream_station_name: station.upstream_station_name,
    },
    days: validDays,
    measurements: windowed,
    evaluation: {
      status: evaluation.status,
      status_meta: evaluation.statusMeta,
      is_stale: evaluation.isStale,
      latest_measured_at: evaluation.latestMeasuredAt,
      latest_level_cm: evaluation.latestLevelCm,
      latest_discharge_m3s: evaluation.latestDischargeM3s,
      latest_source_code: evaluation.latestSourceCode,
      hysteresis: evaluation.hysteresis,
      rapid_rise: evaluation.rapidRise,
      trends: evaluation.trends,
    },
    localities: localities.map((loc) => ({
      id: loc.id,
      slug: loc.slug,
      name: loc.name,
      county: loc.county,
      river_name: loc.river_name,
      propagation_delay_minutes: loc.propagation_delay_minutes,
      plain_language_summary: loc.plain_language_summary,
      emergency_contacts: loc.emergency_contacts_json,
    })),
  };
}

export async function listWarnings(pool, { activeOnly = false, nowMs = Date.now() } = {}) {
  const sql = activeOnly
    ? `SELECT
         id, external_id, source_code, warning_number, severity, title, summary,
         affected_basins, starts_at, ends_at, source_url, created_at
       FROM official_warnings
       WHERE starts_at <= NOW() AND ends_at >= NOW()
       ORDER BY ends_at DESC, starts_at DESC`
    : `SELECT
         id, external_id, source_code, warning_number, severity, title, summary,
         affected_basins, starts_at, ends_at, source_url, created_at
       FROM official_warnings
       ORDER BY ends_at DESC, starts_at DESC
       LIMIT 50`;

  const { rows } = await pool.query(sql);

  return rows.map((row) => {
    const startsMs = Date.parse(row.starts_at);
    const endsMs = Date.parse(row.ends_at);
    return {
      ...row,
      is_active:
        Number.isFinite(startsMs) &&
        Number.isFinite(endsMs) &&
        startsMs <= nowMs &&
        endsMs >= nowMs,
      affects_olt_cibin: warningAffectsOltCibin(row),
    };
  });
}

export async function listLocalities(pool, { nowMs = Date.now() } = {}) {
  const stations = await listStationsWithLatest(pool, { nowMs });
  const stationById = new Map(stations.map((st) => [String(st.id), st]));

  const { rows } = await pool.query(
    `SELECT
       id, slug, name, county, river_name, reference_station_id,
       propagation_delay_minutes, plain_language_summary, emergency_contacts_json
     FROM localities
     ORDER BY propagation_delay_minutes ASC, id ASC`
  );

  return rows.map((loc) => {
    const refStation = stationById.get(String(loc.reference_station_id)) || null;
    return {
      id: loc.id,
      slug: loc.slug,
      name: loc.name,
      county: loc.county,
      river_name: loc.river_name,
      propagation_delay_minutes: loc.propagation_delay_minutes,
      plain_language_summary: loc.plain_language_summary,
      emergency_contacts: loc.emergency_contacts_json,
      reference_station: refStation,
    };
  });
}

export async function getLocalityDetail(pool, slug, { nowMs = Date.now() } = {}) {
  const [localities, stations, warnings] = await Promise.all([
    listLocalities(pool, { nowMs }),
    listStationsWithLatest(pool, { nowMs }),
    listWarnings(pool, { activeOnly: false, nowMs }),
  ]);

  const locality = localities.find((l) => l.slug === slug);
  if (!locality) {
    return null;
  }

  const stationBySlug = new Map(stations.map((s) => [s.slug, s]));
  const refStation = locality.reference_station;

  // Build upstream -> reference station chain
  const chain = [];
  let cursor = refStation;
  const visited = new Set();
  while (cursor && !visited.has(cursor.slug)) {
    visited.add(cursor.slug);
    chain.unshift(cursor);
    cursor = cursor.upstream_station_slug ? stationBySlug.get(cursor.upstream_station_slug) : null;
  }

  let propagationExplanation = null;
  if (
    refStation &&
    refStation.evaluation.latest_level_cm !== null &&
    refStation.latest_measurement?.measured_at
  ) {
    const prop = computeDownstreamPropagation({
      upstreamStationName: refStation.name,
      localityName: locality.name,
      riverName: locality.river_name,
      state: refStation.status,
      levelCm: refStation.evaluation.latest_level_cm,
      thresholdCm: refStation.ca_cm,
      measuredAt: refStation.latest_measurement.measured_at,
      propagationDelayMinutes: locality.propagation_delay_minutes,
    });
    propagationExplanation = prop;
  }

  return {
    locality: {
      id: locality.id,
      slug: locality.slug,
      name: locality.name,
      county: locality.county,
      river_name: locality.river_name,
      propagation_delay_minutes: locality.propagation_delay_minutes,
      plain_language_summary: locality.plain_language_summary,
      emergency_contacts: locality.emergency_contacts,
    },
    reference_station: refStation,
    propagation_chain: chain.map((st) => ({
      slug: st.slug,
      name: st.name,
      river_name: st.river_name,
      status: st.status,
      latest_level_cm: st.evaluation.latest_level_cm,
      latest_discharge_m3s: st.evaluation.latest_discharge_m3s,
      ca_cm: st.ca_cm,
      ci_cm: st.ci_cm,
      cp_cm: st.cp_cm,
    })),
    propagation_explanation: propagationExplanation,
    active_warnings: warnings.filter((w) => w.is_active),
    latest_warning: warnings[0] || null,
  };
}

export async function getDataQuality(pool, { nowMs = Date.now() } = {}) {
  const [{ rows: latestBySource }, { rows: recentRuns }, { rows: stationStats }] =
    await Promise.all([
      pool.query(
        `SELECT DISTINCT ON (source_code)
           id, source_code, started_at, finished_at, status,
           records_fetched, records_upserted, error_message
         FROM ingestion_runs
         ORDER BY source_code, started_at DESC, id DESC`
      ),
      pool.query(
        `SELECT
           id, source_code, started_at, finished_at, status,
           records_fetched, records_upserted, error_message
         FROM ingestion_runs
         ORDER BY started_at DESC, id DESC
         LIMIT 20`
      ),
      pool.query(
        `SELECT
           s.slug,
           s.name,
           s.river_name,
           s.external_code,
           COUNT(m.id)::int AS total_readings,
           COUNT(DISTINCT (m.measured_at AT TIME ZONE 'UTC')::date)
             FILTER (WHERE m.is_forecast = FALSE)::int AS historical_days,
           MAX(m.measured_at) FILTER (WHERE m.is_forecast = FALSE) AS latest_measured_at
         FROM stations s
         LEFT JOIN measurements m ON m.station_id = s.id
         WHERE s.is_active = TRUE
         GROUP BY s.id
         ORDER BY s.id ASC`
      ),
    ]);

  return {
    latest_runs_by_source: latestBySource,
    recent_runs: recentRuns,
    stations: stationStats.map((st) => ({
      ...st,
      is_stale: isTimestampStale(st.latest_measured_at, nowMs),
    })),
    generated_at: new Date(nowMs).toISOString(),
  };
}
