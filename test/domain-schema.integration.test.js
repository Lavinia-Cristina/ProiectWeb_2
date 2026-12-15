import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createPool } from '../src/db/pool.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedUsers } from '../src/db/seed.js';

const DATABASE_URL =
  process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/p36_hidro';

const TEST_USER = {
  username: 'domain-schema-test@example.local',
  password: 'SchemaTestPassword!2026',
};

describe('Domain schema 002_domain.sql integration (real PostgreSQL)', () => {
  let pool;

  before(async () => {
    pool = createPool(DATABASE_URL);
    await runMigrations(pool);
    await runMigrations(pool);

    await pool.query("DELETE FROM stations WHERE slug LIKE 'test-cibin-%'");
    await pool.query("DELETE FROM official_warnings WHERE external_id LIKE 'test-inhga-%'");
    await pool.query("DELETE FROM ingestion_runs WHERE fixture_sha256 = 'test-sha256'");
    await pool.query('DELETE FROM users WHERE username = $1', [TEST_USER.username]);

    await seedUsers(pool, {
      SEED_SUBSCRIBER_USER: TEST_USER.username,
      SEED_SUBSCRIBER_PASS: TEST_USER.password,
    });
  });

  after(async () => {
    if (pool) {
      await pool.query("DELETE FROM stations WHERE slug LIKE 'test-cibin-%'");
      await pool.query("DELETE FROM official_warnings WHERE external_id LIKE 'test-inhga-%'");
      await pool.query("DELETE FROM ingestion_runs WHERE fixture_sha256 = 'test-sha256'");
      await pool.query('DELETE FROM users WHERE username = $1', [TEST_USER.username]);
      await pool.end();
    }
  });

  it('tracks 002_domain.sql and exposes at least 6 relational tables (9 total)', async () => {
    const mig = await pool.query(
      "SELECT version FROM schema_migrations WHERE version = '002_domain.sql'"
    );
    assert.equal(mig.rowCount, 1);

    const tablesRes = await pool.query(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
         AND table_name <> 'schema_migrations'
       ORDER BY table_name`
    );
    const names = tablesRes.rows.map((r) => r.table_name);
    for (const expected of [
      'alerts',
      'ingestion_runs',
      'localities',
      'login_rate_limits',
      'measurements',
      'official_warnings',
      'stations',
      'subscriptions',
      'users',
    ]) {
      assert.ok(names.includes(expected), `expected table ${expected} in [${names.join(', ')}]`);
    }
    assert.ok(names.length >= 9);
  });

  it('enforces FK relations, negative level_cm, measurement idempotency, and CHECK constraints', async () => {
    const userRes = await pool.query('SELECT id FROM users WHERE username = $1', [
      TEST_USER.username,
    ]);
    const userId = userRes.rows[0].id;

    // 1. Insert upstream -> downstream station pair
    const sibiu = await pool.query(
      `INSERT INTO stations (slug, name, river_name, county, basin, latitude, longitude, ca_cm, ci_cm, cp_cm)
       VALUES ('test-cibin-sibiu', 'Sibiu (test)', 'Cibin', 'Sibiu', 'Olt', 45.798, 24.151, 300, 350, NULL)
       RETURNING id`
    );
    const sibiuId = sibiu.rows[0].id;

    const talmaciu = await pool.query(
      `INSERT INTO stations (
         slug, external_code, name, river_name, county, basin,
         latitude, longitude, ca_cm, ci_cm, cp_cm, upstream_station_id
       )
       VALUES (
         'test-cibin-talmaciu', 'test-42383', 'Tălmaciu (test)', 'Cibin', 'Sibiu', 'Olt',
         45.675, 24.225, 150, 250, 300, $1
       )
       RETURNING id`,
      [sibiuId]
    );
    const talmaciuId = talmaciu.rows[0].id;

    // Invalid threshold order (CA >= CI) must fail CHECK constraint
    await assert.rejects(
      pool.query(
        `INSERT INTO stations (slug, name, river_name, county, basin, latitude, longitude, ca_cm, ci_cm)
         VALUES ('test-cibin-bad-thresholds', 'Bad', 'Cibin', 'Sibiu', 'Olt', 45.7, 24.1, 350, 300)`
      ),
      (err) => err.code === '23514'
    );

    // 2. Insert locality referencing downstream station
    const loc = await pool.query(
      `INSERT INTO localities (slug, name, county, river_name, reference_station_id, propagation_delay_minutes)
       VALUES ('test-cibin-loc-talmaciu', 'Tălmaciu', 'Sibiu', 'Cibin', $1, 150)
       RETURNING id`,
      [talmaciuId]
    );
    const locId = loc.rows[0].id;

    // 3. Insert ingestion_run
    const run = await pool.query(
      `INSERT INTO ingestion_runs (source_code, status, records_fetched, records_upserted, fixture_sha256)
       VALUES ('aba_olt_archive', 'ok', 9, 2, 'test-sha256')
       RETURNING id`
    );
    const runId = run.rows[0].id;

    // 4. Negative level_cm accepted (per ABA Olt H=-66) + discharge_m3s supported
    const mTime = '2026-12-13T06:00:00Z';
    await pool.query(
      `INSERT INTO measurements (station_id, measured_at, source_code, level_cm, ingestion_run_id)
       VALUES ($1, $2, 'aba_olt_archive', -66, $3)`,
      [talmaciuId, mTime, runId]
    );

    // Duplicate (station_id, measured_at, source_code) must fail with 23505 (idempotency guard)
    await assert.rejects(
      pool.query(
        `INSERT INTO measurements (station_id, measured_at, source_code, level_cm, ingestion_run_id)
         VALUES ($1, $2, 'aba_olt_archive', -60, $3)`,
        [talmaciuId, mTime, runId]
      ),
      (err) => err.code === '23505'
    );

    // Same timestamp from Open-Meteo (different source_code) with discharge_m3s only succeeds
    await pool.query(
      `INSERT INTO measurements (station_id, measured_at, source_code, discharge_m3s)
       VALUES ($1, $2, 'open_meteo_flood', 4.81)`,
      [talmaciuId, mTime]
    );

    // Reading with BOTH level_cm and discharge_m3s NULL must fail CHECK
    await assert.rejects(
      pool.query(
        `INSERT INTO measurements (station_id, measured_at, source_code)
         VALUES ($1, '2026-12-13T07:00:00Z', 'open_meteo_flood')`,
        [talmaciuId]
      ),
      (err) => err.code === '23514'
    );

    // 5. Official warning + subscription + deduplicated alert
    await pool.query(
      `INSERT INTO official_warnings (
         external_id, warning_number, severity, title, summary, affected_basins,
         starts_at, ends_at, source_url, ingestion_run_id
       )
       VALUES (
         'test-inhga-111', '111', 'galben', 'Atenționare test', 'Test summary', ARRAY['Olt', 'Cibin'],
         '2026-12-13T06:00:00Z', '2026-12-13T18:00:00Z', 'https://www.hidro.ro/avertizari-2/', $1
       )`,
      [runId]
    );

    const sub = await pool.query(
      `INSERT INTO subscriptions (user_id, station_id, locality_id, channel, destination, min_severity)
       VALUES ($1, $2, $3, 'telegram', 'chat-test-123', 'atentie')
       RETURNING id`,
      [userId, talmaciuId, locId]
    );
    const subId = sub.rows[0].id;

    await pool.query(
      `INSERT INTO alerts (
         station_id, locality_id, subscription_id, alert_type, severity,
         dedup_key, explanation, estimated_arrival_at, delivery_status
       )
       VALUES (
         $1, $2, $3, 'downstream_propagation', 'atentie',
         'test-dedup-talmaciu-2026-12-13T10', 'Propagare estimată 150 min de la Sibiu.',
         '2026-12-13T12:30:00Z', 'pending'
       )`,
      [talmaciuId, locId, subId]
    );

    // Duplicate dedup_key must fail with 23505
    await assert.rejects(
      pool.query(
        `INSERT INTO alerts (
           station_id, locality_id, subscription_id, alert_type, severity,
           dedup_key, explanation
         )
         VALUES (
           $1, $2, $3, 'downstream_propagation', 'atentie',
           'test-dedup-talmaciu-2026-12-13T10', 'Duplicate alert'
         )`,
        [talmaciuId, locId, subId]
      ),
      (err) => err.code === '23505'
    );
  });
});
