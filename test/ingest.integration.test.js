import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { runMigrations } from '../src/db/migrate.js';
import { SEED_LOCALITIES, SEED_STATIONS, seedDomain } from '../src/db/seedDomain.js';
import { runIngestion } from '../src/ingest/runner.js';
import { ingestAbaOltArchive } from '../src/ingest/abaOltArchive.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const FIXTURES_DIR = path.join(ROOT, 'docs', 'data', 'fixtures');
const ABA_PDF_PATH = path.join(ROOT, 'docs', 'field', 'Raport Masuratori Hidro Web08042022.pdf');

const DATABASE_URL =
  process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/p36_hidro';
const TEST_SESSION_SECRET = 'test-session-secret-0123456789abcdef0123456789';
const TEST_CRON_SECRET = 'test-cron-secret-0123456789abcdef0123456789';

function createFixtureFetch({ failInhga = false } = {}) {
  const openMeteoByCoords = new Map();
  for (const st of SEED_STATIONS) {
    const file = path.join(FIXTURES_DIR, `open-meteo-flood-${st.slug}-2026-12-13.json`);
    openMeteoByCoords.set(`${st.latitude},${st.longitude}`, fs.readFileSync(file, 'utf8'));
  }

  const warningListHtml = fs.readFileSync(
    path.join(FIXTURES_DIR, 'hidro-avertizari-2026-12-13.html'),
    'utf8'
  );
  const warningDetailHtml = fs.readFileSync(
    path.join(FIXTURES_DIR, 'hidro-warning-latest-2026-12-13.html'),
    'utf8'
  );
  const bulletinListHtml = fs.readFileSync(
    path.join(FIXTURES_DIR, 'hidro-buletin-zilnic-list-2026-12-13.html'),
    'utf8'
  );
  const bulletinDetailHtml = fs.readFileSync(
    path.join(FIXTURES_DIR, 'hidro-caracterizarea-raurilor-2026-12-11-12.html'),
    'utf8'
  );

  return async function fixtureFetch(urlStr) {
    const url = new URL(urlStr);

    if (url.hostname === 'flood-api.open-meteo.com') {
      const key = `${Number(url.searchParams.get('latitude'))},${Number(url.searchParams.get('longitude'))}`;
      const body = openMeteoByCoords.get(key);
      if (!body) {
        return new Response('Not Found', { status: 404 });
      }
      return new Response(body, {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (url.hostname === 'www.hidro.ro') {
      if (failInhga) {
        throw new Error('simulated hidro.ro network failure');
      }
      if (url.pathname.startsWith('/avertizari-2')) {
        return new Response(warningListHtml, { status: 200 });
      }
      if (url.pathname.startsWith('/warning/')) {
        return new Response(warningDetailHtml, { status: 200 });
      }
      if (url.pathname.startsWith('/bulletin_type/')) {
        return new Response(bulletinListHtml, { status: 200 });
      }
      if (url.pathname.startsWith('/bulletin/')) {
        return new Response(bulletinDetailHtml, { status: 200 });
      }
    }

    return new Response('Not Found', { status: 404 });
  };
}

describe('Phase 2 seed, isolated ingestion & domain API integration (real PostgreSQL)', () => {
  let pool;
  let server;
  let baseUrl;
  let noCronServer;
  let noCronBaseUrl;

  before(async () => {
    pool = createPool(DATABASE_URL);
    await runMigrations(pool);

    const app = createApp({
      pool,
      config: {
        nodeEnv: 'test',
        isProduction: false,
        port: 0,
        databaseUrl: DATABASE_URL,
        sessionSecret: TEST_SESSION_SECRET,
        baseUrl: 'http://127.0.0.1',
        cronSecret: TEST_CRON_SECRET,
      },
      ingestRunner: (dbPool, opts) =>
        runIngestion(dbPool, {
          ...opts,
          fetchImpl: createFixtureFetch(),
          now: new Date('2026-12-13T12:00:00Z'),
          maxWarnings: 1,
        }),
    });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const noCronApp = createApp({
      pool,
      config: {
        nodeEnv: 'test',
        isProduction: false,
        port: 0,
        databaseUrl: DATABASE_URL,
        sessionSecret: TEST_SESSION_SECRET,
        baseUrl: 'http://127.0.0.1',
        cronSecret: null,
      },
    });
    await new Promise((resolve) => {
      noCronServer = noCronApp.listen(0, '127.0.0.1', resolve);
    });
    noCronBaseUrl = `http://127.0.0.1:${noCronServer.address().port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
    if (noCronServer) {
      await new Promise((resolve, reject) =>
        noCronServer.close((err) => (err ? reject(err) : resolve()))
      );
    }
    if (pool) {
      await pool.end();
    }
  });

  it('seeds the 6 real stations with upstream links and 3 downstream localities idempotently', async () => {
    const first = await seedDomain(pool);
    const second = await seedDomain(pool);

    assert.equal(first.stations.length, SEED_STATIONS.length);
    assert.equal(second.stations.length, 6);
    assert.equal(second.localities.length, SEED_LOCALITIES.length);

    const { rows: stations } = await pool.query(
      `SELECT s.slug, s.external_code, s.county, s.ca_cm, s.ci_cm, s.cp_cm, u.slug AS upstream_slug
       FROM stations s
       LEFT JOIN stations u ON u.id = s.upstream_station_id
       WHERE s.slug = ANY($1::text[])
       ORDER BY s.slug`,
      [SEED_STATIONS.map((s) => s.slug)]
    );
    assert.equal(stations.length, 6);

    const bySlug = Object.fromEntries(stations.map((s) => [s.slug, s]));
    assert.equal(bySlug['sibiu-cibin'].upstream_slug, 'cristian-cibin');
    assert.equal(bySlug['sibiu-cibin'].ca_cm, 300);
    assert.equal(bySlug['sibiu-cibin'].ci_cm, 350);
    assert.equal(bySlug['sibiu-cibin'].cp_cm, null);

    assert.equal(bySlug['talmaciu-cibin'].external_code, '42383');
    assert.equal(bySlug['talmaciu-cibin'].upstream_slug, 'sibiu-cibin');
    assert.equal(bySlug['talmaciu-cibin'].ca_cm, 150);
    assert.equal(bySlug['talmaciu-cibin'].ci_cm, 250);
    assert.equal(bySlug['talmaciu-cibin'].cp_cm, 300);

    assert.equal(bySlug['cornet-olt'].external_code, '42318');
    assert.equal(bySlug['cornet-olt'].county, 'Vâlcea');
    assert.equal(bySlug['cornet-olt'].upstream_slug, 'talmaciu-cibin');
    assert.equal(bySlug['cornet-olt'].cp_cm, 530);

    const { rows: locs } = await pool.query(
      `SELECT l.slug, l.propagation_delay_minutes, s.slug AS ref_slug
       FROM localities l
       JOIN stations s ON s.id = l.reference_station_id
       WHERE l.slug = ANY($1::text[])`,
      [SEED_LOCALITIES.map((l) => l.slug)]
    );
    const locBySlug = Object.fromEntries(locs.map((l) => [l.slug, l]));
    assert.equal(locBySlug['mohu-selimbar'].ref_slug, 'sibiu-cibin');
    assert.equal(locBySlug['mohu-selimbar'].propagation_delay_minutes, 45);
    assert.equal(locBySlug.talmaciu.ref_slug, 'sibiu-cibin');
    assert.equal(locBySlug.talmaciu.propagation_delay_minutes, 150);
    assert.equal(locBySlug.boita.ref_slug, 'talmaciu-cibin');
    assert.equal(locBySlug.boita.propagation_delay_minutes, 105);
  });

  it('isolates source errors so INHGA failure does not block Open-Meteo ingestion', async () => {
    const summary = await runIngestion(pool, {
      fetchImpl: createFixtureFetch({ failInhga: true }),
      now: new Date('2026-12-13T12:00:00Z'),
      maxWarnings: 1,
    });

    assert.equal(summary.ok, false);
    assert.equal(summary.partial, true);
    assert.equal(summary.results.open_meteo_flood.status, 'ok');
    assert.equal(summary.results.open_meteo_flood.recordsUpserted, 6 * 37);
    assert.equal(summary.results.inhga_hidro.status, 'error');
    assert.match(summary.results.inhga_hidro.errorMessage, /simulated hidro\.ro/);

    const { rows: runs } = await pool.query(
      'SELECT source_code, status FROM ingestion_runs WHERE id IN ($1, $2)',
      [summary.results.open_meteo_flood.runId, summary.results.inhga_hidro.runId]
    );
    const statusBySource = Object.fromEntries(runs.map((r) => [r.source_code, r.status]));
    assert.equal(statusBySource.open_meteo_flood, 'ok');
    assert.equal(statusBySource.inhga_hidro, 'error');
  });

  it('imports ABA Olt archive PDF idempotently including negative level_cm (-66)', async () => {
    await seedDomain(pool);
    const r1 = await ingestAbaOltArchive(pool, { filePath: ABA_PDF_PATH });
    const r2 = await ingestAbaOltArchive(pool, { filePath: ABA_PDF_PATH });

    assert.equal(r1.status, 'ok');
    assert.equal(r1.recordsFetched, 9);
    assert.equal(r1.recordsUpserted, 2);
    assert.equal(r2.recordsUpserted, 2);

    const { rows } = await pool.query(
      `SELECT s.slug, m.level_cm, m.discharge_m3s, m.trend_symbol, m.precipitation_mm
       FROM measurements m
       JOIN stations s ON s.id = m.station_id
       WHERE m.source_code = 'aba_olt_archive' AND m.measured_at = '2022-04-08T03:00:00Z'
       ORDER BY s.slug`
    );
    assert.equal(rows.length, 2);
    assert.equal(rows[0].slug, 'cornet-olt');
    assert.equal(rows[0].level_cm, -66);
    assert.equal(rows[0].discharge_m3s, null);
    assert.equal(rows[1].slug, 'talmaciu-cibin');
    assert.equal(rows[1].level_cm, 23);
  });

  it('enforces CRON_SECRET auth (503 unconfigured, 401 invalid, 200 valid) and exposes domain read APIs', async () => {
    // Unconfigured CRON_SECRET -> 503
    const unconfigured = await fetch(`${noCronBaseUrl}/api/internal/ingest`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
    });
    assert.equal(unconfigured.status, 503);

    // Missing secret -> 401
    const missing = await fetch(`${baseUrl}/api/internal/ingest`, { method: 'POST' });
    assert.equal(missing.status, 401);

    // Wrong secret -> 401
    const wrong = await fetch(`${baseUrl}/api/internal/ingest`, {
      method: 'POST',
      headers: { 'x-cron-secret': 'wrong-secret' },
    });
    assert.equal(wrong.status, 401);

    // Invalid body params -> 400
    const invalidBody = await fetch(`${baseUrl}/api/internal/ingest`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${TEST_CRON_SECRET}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ sources: ['aba_olt_archive'] }),
    });
    assert.equal(invalidBody.status, 400);

    // Valid secret -> 200 + idempotent re-run
    const okRes = await fetch(`${baseUrl}/api/internal/ingest`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${TEST_CRON_SECRET}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ pastDays: 30, forecastDays: 7 }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.ok, true);
    assert.equal(okBody.results.open_meteo_flood.status, 'ok');
    assert.equal(okBody.results.inhga_hidro.status, 'ok');

    // Public GET /api/stations
    const stRes = await fetch(`${baseUrl}/api/stations`);
    assert.equal(stRes.status, 200);
    const stBody = await stRes.json();
    assert.equal(stBody.stations.length, 6);
    assert.equal(stBody.stations[0].slug, 'gura-raului-cibin');
    const sibiu = stBody.stations.find((s) => s.slug === 'sibiu-cibin');
    assert.ok(sibiu.latest_measurement);
    assert.equal(Number(sibiu.latest_measurement.discharge_m3s), 2.78);
    assert.ok(sibiu.localities.some((l) => l.slug === 'mohu-selimbar'));

    // Public GET /api/warnings
    const wRes = await fetch(`${baseUrl}/api/warnings`);
    assert.equal(wRes.status, 200);
    const wBody = await wRes.json();
    assert.ok(wBody.warnings.length >= 1);
    assert.equal(wBody.warnings[0].severity, 'galben');

    // Public GET /api/data-quality
    const dqRes = await fetch(`${baseUrl}/api/data-quality`);
    assert.equal(dqRes.status, 200);
    const dqBody = await dqRes.json();
    assert.ok(dqBody.recent_runs.length >= 2);
    assert.equal(dqBody.stations.length, 6);
    const sibiuDq = dqBody.stations.find((s) => s.slug === 'sibiu-cibin');
    assert.ok(sibiuDq.historical_days >= 14);
  });
});
