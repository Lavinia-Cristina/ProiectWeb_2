import crypto from 'node:crypto';
import { Router } from 'express';
import { ALLOWED_SCHEDULED_SOURCES, runIngestion } from '../ingest/runner.js';
import { warningAffectsOltCibin } from '../ingest/inhgaWarnings.js';

const STALE_WINDOW_MS = 36 * 60 * 60 * 1000;

function sha256Digest(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

function verifyCronSecret(provided, expected) {
  if (typeof provided !== 'string' || !provided || typeof expected !== 'string' || !expected) {
    return false;
  }
  return crypto.timingSafeEqual(sha256Digest(provided), sha256Digest(expected));
}

function extractCronToken(req) {
  const authHeader = req.get('authorization');
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cronHeader = req.get('x-cron-secret');
  if (typeof cronHeader === 'string' && cronHeader.trim()) {
    return cronHeader.trim();
  }
  return '';
}

function validateIngestBody(body) {
  if (body === undefined || body === null) {
    return { valid: true, options: {} };
  }
  if (typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, error: 'Payload JSON invalid.' };
  }

  const options = {};

  if (body.sources !== undefined) {
    if (
      !Array.isArray(body.sources) ||
      body.sources.length === 0 ||
      !body.sources.every(
        (s) => typeof s === 'string' && ALLOWED_SCHEDULED_SOURCES.includes(s)
      )
    ) {
      return {
        valid: false,
        error: `Parametrul sources acceptă doar: ${ALLOWED_SCHEDULED_SOURCES.join(', ')}.`,
      };
    }
    options.sources = body.sources;
  }

  if (body.pastDays !== undefined) {
    if (!Number.isInteger(body.pastDays) || body.pastDays < 1 || body.pastDays > 92) {
      return { valid: false, error: 'pastDays trebuie să fie un întreg între 1 și 92.' };
    }
    options.pastDays = body.pastDays;
  }

  if (body.forecastDays !== undefined) {
    if (!Number.isInteger(body.forecastDays) || body.forecastDays < 0 || body.forecastDays > 16) {
      return { valid: false, error: 'forecastDays trebuie să fie un întreg între 0 și 16.' };
    }
    options.forecastDays = body.forecastDays;
  }

  return { valid: true, options };
}

function isStaleTimestamp(measuredAt, nowMs = Date.now()) {
  if (!measuredAt) {
    return true;
  }
  const ts = Date.parse(measuredAt);
  if (!Number.isFinite(ts)) {
    return true;
  }
  return nowMs - ts > STALE_WINDOW_MS;
}

export function createDomainRouter({ pool, config, ingestRunner = runIngestion }) {
  const router = Router();

  router.post('/internal/ingest', async (req, res) => {
    if (!config.cronSecret) {
      return res.status(503).json({ error: 'Ingestia programată nu este configurată.' });
    }

    const token = extractCronToken(req);
    if (!verifyCronSecret(token, config.cronSecret)) {
      return res.status(401).json({ error: 'Neautorizat.' });
    }

    const validation = validateIngestBody(req.body);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    const summary = await ingestRunner(pool, validation.options);
    const statusCode = summary.allFailed ? 502 : 200;
    return res.status(statusCode).json(summary);
  });

  router.get('/stations', async (_req, res) => {
    const nowMs = Date.now();
    const { rows: stationRows } = await pool.query(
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
         u.slug AS upstream_station_slug,
         lm.measured_at AS latest_measured_at,
         lm.source_code AS latest_source_code,
         lm.level_cm AS latest_level_cm,
         lm.discharge_m3s AS latest_discharge_m3s,
         lm.discharge_mean_m3s AS latest_discharge_mean_m3s,
         lm.discharge_max_m3s AS latest_discharge_max_m3s,
         lm.discharge_min_m3s AS latest_discharge_min_m3s,
         lm.trend_symbol AS latest_trend_symbol,
         lm.precipitation_mm AS latest_precipitation_mm
       FROM stations s
       LEFT JOIN stations u ON u.id = s.upstream_station_id
       LEFT JOIN LATERAL (
         SELECT
           m.measured_at,
           m.source_code,
           m.level_cm,
           m.discharge_m3s,
           m.discharge_mean_m3s,
           m.discharge_max_m3s,
           m.discharge_min_m3s,
           m.trend_symbol,
           m.precipitation_mm
         FROM measurements m
         WHERE m.station_id = s.id AND m.is_forecast = FALSE
         ORDER BY m.measured_at DESC
         LIMIT 1
       ) lm ON TRUE
       WHERE s.is_active = TRUE
       ORDER BY s.id ASC`
    );

    const { rows: localityRows } = await pool.query(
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
    );

    const localitiesByStationId = new Map();
    for (const loc of localityRows) {
      const list = localitiesByStationId.get(loc.reference_station_id) || [];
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
      localitiesByStationId.set(loc.reference_station_id, list);
    }

    const stations = stationRows.map((row) => {
      const latestMeasurement = row.latest_measured_at
        ? {
            measured_at: row.latest_measured_at,
            source_code: row.latest_source_code,
            level_cm: row.latest_level_cm,
            discharge_m3s:
              row.latest_discharge_m3s === null ? null : Number(row.latest_discharge_m3s),
            discharge_mean_m3s:
              row.latest_discharge_mean_m3s === null ? null : Number(row.latest_discharge_mean_m3s),
            discharge_max_m3s:
              row.latest_discharge_max_m3s === null ? null : Number(row.latest_discharge_max_m3s),
            discharge_min_m3s:
              row.latest_discharge_min_m3s === null ? null : Number(row.latest_discharge_min_m3s),
            trend_symbol: row.latest_trend_symbol,
            precipitation_mm:
              row.latest_precipitation_mm === null ? null : Number(row.latest_precipitation_mm),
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
        is_stale: isStaleTimestamp(latestMeasurement?.measured_at, nowMs),
        localities: localitiesByStationId.get(row.id) || [],
      };
    });

    return res.status(200).json({
      stations,
      generated_at: new Date(nowMs).toISOString(),
    });
  });

  router.get('/warnings', async (req, res) => {
    const activeOnly = String(req.query.active || '').toLowerCase() === 'true';
    const nowMs = Date.now();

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

    const warnings = rows.map((row) => {
      const startsMs = Date.parse(row.starts_at);
      const endsMs = Date.parse(row.ends_at);
      return {
        ...row,
        is_active: Number.isFinite(startsMs) && Number.isFinite(endsMs) && startsMs <= nowMs && endsMs >= nowMs,
        affects_olt_cibin: warningAffectsOltCibin(row),
      };
    });

    return res.status(200).json({
      warnings,
      generated_at: new Date(nowMs).toISOString(),
    });
  });

  router.get('/data-quality', async (_req, res) => {
    const nowMs = Date.now();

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

    const stations = stationStats.map((st) => ({
      ...st,
      is_stale: isStaleTimestamp(st.latest_measured_at, nowMs),
    }));

    return res.status(200).json({
      latest_runs_by_source: latestBySource,
      recent_runs: recentRuns,
      stations,
      generated_at: new Date(nowMs).toISOString(),
    });
  });

  return router;
}
