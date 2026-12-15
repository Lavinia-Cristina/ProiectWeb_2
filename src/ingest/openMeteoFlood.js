export const OPEN_METEO_FLOOD_BASE_URL = 'https://flood-api.open-meteo.com/v1/flood';

export const OPEN_METEO_DAILY_FIELDS = [
  'river_discharge',
  'river_discharge_mean',
  'river_discharge_median',
  'river_discharge_max',
  'river_discharge_min',
];

function toOptionalFiniteNumber(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export function buildOpenMeteoUrl({
  latitude,
  longitude,
  pastDays = 30,
  forecastDays = 7,
}) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new Error('Invalid latitude for Open-Meteo Flood request');
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new Error('Invalid longitude for Open-Meteo Flood request');
  }
  if (!Number.isInteger(pastDays) || pastDays < 1 || pastDays > 92) {
    throw new Error('pastDays must be an integer between 1 and 92');
  }
  if (!Number.isInteger(forecastDays) || forecastDays < 0 || forecastDays > 16) {
    throw new Error('forecastDays must be an integer between 0 and 16');
  }

  const url = new URL(OPEN_METEO_FLOOD_BASE_URL);
  url.searchParams.set('latitude', String(lat));
  url.searchParams.set('longitude', String(lon));
  url.searchParams.set('daily', OPEN_METEO_DAILY_FIELDS.join(','));
  url.searchParams.set('past_days', String(pastDays));
  url.searchParams.set('forecast_days', String(forecastDays));
  return url.toString();
}

export function parseOpenMeteoFloodPayload(payload, { referenceDate } = {}) {
  if (!payload || typeof payload !== 'object' || !payload.daily) {
    throw new Error('Invalid Open-Meteo Flood payload: missing daily block');
  }

  const { daily } = payload;
  if (!Array.isArray(daily.time) || !Array.isArray(daily.river_discharge)) {
    throw new Error('Invalid Open-Meteo Flood payload: missing daily.time or daily.river_discharge');
  }

  const refDate =
    typeof referenceDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(referenceDate)
      ? referenceDate
      : new Date().toISOString().slice(0, 10);

  const means = Array.isArray(daily.river_discharge_mean) ? daily.river_discharge_mean : [];
  const maxes = Array.isArray(daily.river_discharge_max) ? daily.river_discharge_max : [];
  const mins = Array.isArray(daily.river_discharge_min) ? daily.river_discharge_min : [];

  const rows = [];
  for (let i = 0; i < daily.time.length; i += 1) {
    const dateStr = daily.time[i];
    if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      continue;
    }

    const dischargeM3s = toOptionalFiniteNumber(daily.river_discharge[i]);
    if (dischargeM3s === null) {
      continue;
    }

    rows.push({
      measuredAt: `${dateStr}T00:00:00Z`,
      levelCm: null, // D-006: never synthesize level_cm from m3/s discharge
      dischargeM3s,
      dischargeMeanM3s: toOptionalFiniteNumber(means[i]),
      dischargeMaxM3s: toOptionalFiniteNumber(maxes[i]),
      dischargeMinM3s: toOptionalFiniteNumber(mins[i]),
      isForecast: dateStr > refDate,
    });
  }

  return rows;
}

export async function ingestOpenMeteoFlood(
  pool,
  { fetchImpl = fetch, pastDays = 30, forecastDays = 7, now = new Date(), timeoutMs = 15000 } = {}
) {
  const { rows: runRows } = await pool.query(
    `INSERT INTO ingestion_runs (source_code, status)
     VALUES ('open_meteo_flood', 'running')
     RETURNING id`
  );
  const runId = runRows[0].id;

  let recordsFetched = 0;
  let recordsUpserted = 0;
  const stationErrors = [];

  try {
    const { rows: stations } = await pool.query(
      `SELECT id, slug, latitude, longitude
       FROM stations
       WHERE is_active = TRUE
       ORDER BY id ASC`
    );

    if (stations.length === 0) {
      throw new Error('No active stations available for Open-Meteo Flood ingestion');
    }

    const referenceDate = new Date(now).toISOString().slice(0, 10);

    for (const station of stations) {
      try {
        const url = buildOpenMeteoUrl({
          latitude: station.latitude,
          longitude: station.longitude,
          pastDays,
          forecastDays,
        });

        const res = await fetchImpl(url, {
          headers: { accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} for station ${station.slug}`);
        }

        const payload = await res.json();
        const parsedRows = parseOpenMeteoFloodPayload(payload, { referenceDate });
        recordsFetched += parsedRows.length;

        const glofasLat = Number(payload.latitude);
        const glofasLon = Number(payload.longitude);
        if (Number.isFinite(glofasLat) && Number.isFinite(glofasLon)) {
          await pool.query(
            'UPDATE stations SET glofas_lat = $1, glofas_lon = $2, updated_at = NOW() WHERE id = $3',
            [glofasLat, glofasLon, station.id]
          );
        }

        for (const row of parsedRows) {
          await pool.query(
            `INSERT INTO measurements (
               station_id, measured_at, source_code, level_cm,
               discharge_m3s, discharge_mean_m3s, discharge_max_m3s, discharge_min_m3s,
               is_forecast, ingestion_run_id
             )
             VALUES ($1, $2, 'open_meteo_flood', NULL, $3, $4, $5, $6, $7, $8)
             ON CONFLICT (station_id, measured_at, source_code)
             DO UPDATE SET
               discharge_m3s = EXCLUDED.discharge_m3s,
               discharge_mean_m3s = EXCLUDED.discharge_mean_m3s,
               discharge_max_m3s = EXCLUDED.discharge_max_m3s,
               discharge_min_m3s = EXCLUDED.discharge_min_m3s,
               is_forecast = EXCLUDED.is_forecast,
               ingestion_run_id = EXCLUDED.ingestion_run_id`,
            [
              station.id,
              row.measuredAt,
              row.dischargeM3s,
              row.dischargeMeanM3s,
              row.dischargeMaxM3s,
              row.dischargeMinM3s,
              row.isForecast,
              runId,
            ]
          );
          recordsUpserted += 1;
        }
      } catch (err) {
        stationErrors.push(`${station.slug}: ${err.message}`);
      }
    }

    const status =
      stationErrors.length === 0
        ? 'ok'
        : stationErrors.length < stations.length
          ? 'partial'
          : 'error';
    const errorMessage = stationErrors.length > 0 ? stationErrors.join('; ') : null;

    await pool.query(
      `UPDATE ingestion_runs
       SET finished_at = NOW(),
           status = $1,
           records_fetched = $2,
           records_upserted = $3,
           error_message = $4
       WHERE id = $5`,
      [status, recordsFetched, recordsUpserted, errorMessage, runId]
    );

    return {
      sourceCode: 'open_meteo_flood',
      runId,
      status,
      recordsFetched,
      recordsUpserted,
      errorMessage,
    };
  } catch (err) {
    await pool.query(
      `UPDATE ingestion_runs
       SET finished_at = NOW(),
           status = 'error',
           records_fetched = $1,
           records_upserted = $2,
           error_message = $3
       WHERE id = $4`,
      [recordsFetched, recordsUpserted, err.message, runId]
    );

    return {
      sourceCode: 'open_meteo_flood',
      runId,
      status: 'error',
      recordsFetched,
      recordsUpserted,
      errorMessage: err.message,
    };
  }
}
