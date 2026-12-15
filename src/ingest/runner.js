import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPool } from '../db/pool.js';
import { runMigrations } from '../db/migrate.js';
import { seedDomain } from '../db/seedDomain.js';
import { ingestOpenMeteoFlood } from './openMeteoFlood.js';
import { ingestInhgaWarnings } from './inhgaWarnings.js';
import { evaluateAndDispatchAlerts } from '../alerts/evaluator.js';

const __filename = fileURLToPath(import.meta.url);

export const ALLOWED_SCHEDULED_SOURCES = ['open_meteo_flood', 'inhga_hidro'];

export async function runIngestion(
  pool,
  {
    sources = ALLOWED_SCHEDULED_SOURCES,
    pastDays = 30,
    forecastDays = 7,
    fetchImpl = fetch,
    now = new Date(),
    maxWarnings = 5,
    maxBulletins = 1,
    timeoutMs = 15000,
    notifier = null,
    evaluateAlerts = false,
  } = {}
) {
  const uniqueSources = [...new Set(sources)];
  for (const src of uniqueSources) {
    if (!ALLOWED_SCHEDULED_SOURCES.includes(src)) {
      throw new Error(`Unsupported scheduled ingestion source: ${src}`);
    }
  }

  // Ensure verified 6-station network is seeded before first ingestion run
  const { rows: countRows } = await pool.query(
    'SELECT COUNT(*)::int AS count FROM stations WHERE is_active = TRUE'
  );
  if (countRows[0].count === 0) {
    await seedDomain(pool);
  }

  const results = {};

  for (const source of uniqueSources) {
    if (source === 'open_meteo_flood') {
      results.open_meteo_flood = await ingestOpenMeteoFlood(pool, {
        fetchImpl,
        pastDays,
        forecastDays,
        now,
        timeoutMs,
      });
    } else if (source === 'inhga_hidro') {
      results.inhga_hidro = await ingestInhgaWarnings(pool, {
        fetchImpl,
        maxWarnings,
        maxBulletins,
        timeoutMs,
      });
    }
  }

  const statuses = Object.values(results).map((r) => r.status);
  const allOk = statuses.length > 0 && statuses.every((s) => s === 'ok');
  const allFailed = statuses.length > 0 && statuses.every((s) => s === 'error');
  const partial = !allOk && !allFailed;

  let alertsSummary = null;
  if (evaluateAlerts || notifier) {
    try {
      alertsSummary = await evaluateAndDispatchAlerts(pool, { notifier, now });
    } catch (err) {
      alertsSummary = { error: err.message };
    }
  }

  return {
    ok: allOk,
    partial,
    allFailed,
    ranAt: new Date(now).toISOString(),
    results,
    alerts: alertsSummary,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const pool = createPool(process.env.DATABASE_URL);
  try {
    await runMigrations(pool);
    const summary = await runIngestion(pool);
    console.log(JSON.stringify(summary, null, 2));
    if (summary.allFailed) {
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}
