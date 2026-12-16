import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedUsers } from '../src/db/seed.js';
import { SEED_STATIONS, seedDomain } from '../src/db/seedDomain.js';
import { runIngestion } from '../src/ingest/runner.js';
import { evaluateAndDispatchAlerts } from '../src/alerts/evaluator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const FIXTURES_DIR = path.join(ROOT, 'docs', 'data', 'fixtures');

const DATABASE_URL =
  process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/p36_hidro';
const TEST_SESSION_SECRET = 'test-session-secret-0123456789abcdef0123456789';
const TEST_CRON_SECRET = 'test-cron-secret-0123456789abcdef0123456789';
const TEST_TG_TOKEN = '888888:PHASE3-SECRET-TG-TOKEN-NEVER-EXPOSE';

const SUB_A = {
  username: 'phase3-sub-a@example.local',
  password: 'SubAPassword!2026',
};
const SUB_B = {
  username: 'phase3-sub-b@example.local',
  password: 'SubBPassword!2026',
};
const ADMIN = {
  username: 'phase3-admin@example.local',
  password: 'AdminP3Password!2026',
};

function extractCookiePair(response) {
  const raw = response.headers.get('set-cookie');
  assert.ok(raw, 'expected Set-Cookie header');
  return raw.split(';')[0];
}

async function loginAs(baseUrl, credentials) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(credentials),
  });
  assert.equal(res.status, 200, `login failed for ${credentials.username}`);
  return extractCookiePair(res);
}

function createPhase3FixtureFetch({ inhgaStatus = 200, capturedInhgaHeaders = [] } = {}) {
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

  return async function fixtureFetch(urlStr, init = {}) {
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
      capturedInhgaHeaders.push(init.headers || {});
      if (inhgaStatus !== 200) {
        return new Response('Forbidden by WAF', { status: inhgaStatus });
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

describe('Phase 3 screens, Twist alerts, SEC-06 privacy & Admin RBAC (real PostgreSQL)', () => {
  let pool;
  let server;
  let baseUrl;
  let unconfiguredServer;
  let unconfiguredBaseUrl;
  const dispatchedMessages = [];

  before(async () => {
    pool = createPool(DATABASE_URL);
    await runMigrations(pool);
    await seedDomain(pool);

    await pool.query('DELETE FROM login_rate_limits');
    await pool.query('DELETE FROM users WHERE username = ANY($1::text[])', [
      [SUB_A.username, SUB_B.username, ADMIN.username],
    ]);
    await pool.query("DELETE FROM measurements WHERE source_code = 'field_manual'");

    await seedUsers(pool, {
      SEED_ADMIN_USER: ADMIN.username,
      SEED_ADMIN_PASS: ADMIN.password,
      SEED_SUBSCRIBER_USER: SUB_A.username,
      SEED_SUBSCRIBER_PASS: SUB_A.password,
    });
    await seedUsers(pool, {
      SEED_SUBSCRIBER_USER: SUB_B.username,
      SEED_SUBSCRIBER_PASS: SUB_B.password,
    });

    await runIngestion(pool, {
      fetchImpl: createPhase3FixtureFetch(),
      now: new Date('2026-12-13T12:00:00Z'),
      maxWarnings: 1,
    });

    const mockNotifier = {
      isChannelConfigured(channel) {
        return channel === 'telegram' || channel === 'email';
      },
      async send(message) {
        dispatchedMessages.push(message);
        return { ok: true, configured: true, provider: message.channel };
      },
    };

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
        telegramBotToken: TEST_TG_TOKEN,
        smtpUrl: null,
        resendApiKey: 're_test_key',
        alertFromEmail: 'alerte@p36.ro',
      },
      ingestRunner: (dbPool, opts) =>
        runIngestion(dbPool, {
          ...opts,
          fetchImpl: createPhase3FixtureFetch(),
          now: new Date('2026-12-13T12:00:00Z'),
          maxWarnings: 1,
        }),
      notifier: mockNotifier,
    });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const unconfiguredApp = createApp({
      pool,
      config: {
        nodeEnv: 'test',
        isProduction: false,
        port: 0,
        databaseUrl: DATABASE_URL,
        sessionSecret: TEST_SESSION_SECRET,
        baseUrl: 'http://127.0.0.1',
        cronSecret: TEST_CRON_SECRET,
        telegramBotToken: null,
        smtpUrl: null,
        resendApiKey: null,
        alertFromEmail: null,
      },
    });
    await new Promise((resolve) => {
      unconfiguredServer = unconfiguredApp.listen(0, '127.0.0.1', resolve);
    });
    unconfiguredBaseUrl = `http://127.0.0.1:${unconfiguredServer.address().port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    }
    if (unconfiguredServer) {
      await new Promise((resolve, reject) =>
        unconfiguredServer.close((e) => (e ? reject(e) : resolve()))
      );
    }
    if (pool) {
      await pool.query("DELETE FROM measurements WHERE source_code = 'field_manual'");
      await pool.query('DELETE FROM users WHERE username = ANY($1::text[])', [
        [SUB_A.username, SUB_B.username, ADMIN.username],
      ]);
      await seedDomain(pool);
      await pool.end();
    }
  });

  it('sends browser headers to hidro.ro and handles HTTP 403 WAF gracefully without blocking Open-Meteo', async () => {
    const capturedHeaders = [];
    const summary = await runIngestion(pool, {
      fetchImpl: createPhase3FixtureFetch({
        inhgaStatus: 403,
        capturedInhgaHeaders: capturedHeaders,
      }),
      now: new Date('2026-12-13T12:00:00Z'),
      maxWarnings: 1,
    });

    assert.ok(capturedHeaders.length >= 1);
    assert.ok(capturedHeaders[0]['user-agent']);
    assert.match(capturedHeaders[0]['accept-language'], /ro-RO/i);
    assert.equal(capturedHeaders[0].referer, 'https://www.hidro.ro/');

    assert.equal(summary.partial, true);
    assert.equal(summary.results.open_meteo_flood.status, 'ok');
    assert.equal(summary.results.inhga_hidro.status, 'error');
    assert.match(summary.results.inhga_hidro.errorMessage, /403/);
    assert.match(summary.results.inhga_hidro.errorMessage, /WAF|cloud/i);
  });

  it('renders DS-02, DS-03, DS-04, DS-06 with strict CSP, zero inline style, and live detail JSON APIs', async () => {
    // DS-02: Home dashboard & map
    const internalCodePattern = /\b(?:TWIST-\d+|DS-\d+|SEC-\d+|DOD-\d+|Twist)\b/i;
    const homeRes = await fetch(`${baseUrl}/`);
    assert.equal(homeRes.status, 200);
    assert.doesNotMatch(homeRes.headers.get('content-security-policy') || '', /unsafe-inline/);
    const homeHtml = await homeRes.text();
    assert.match(homeHtml, /P36 · Râul Cibin · Sibiu/);
    assert.doesNotMatch(homeHtml, /Bazinul Olt/i);
    assert.doesNotMatch(homeHtml, /\bstyle=/i);
    assert.doesNotMatch(homeHtml, internalCodePattern);
    assert.match(homeHtml, /Sibiu — Râul Cibin/);
    assert.match(homeHtml, /href="\/localitati"/);
    assert.match(homeHtml, /href="\/calitate-date"/);
    assert.match(homeHtml, /href="\/alerte"/);

    // DS-03: Station detail HTML + JSON
    const stPageRes = await fetch(`${baseUrl}/statii/sibiu-cibin?days=30`);
    assert.equal(stPageRes.status, 200);
    const stHtml = await stPageRes.text();
    assert.doesNotMatch(stHtml, /\bstyle=/i);
    assert.doesNotMatch(stHtml, internalCodePattern);
    assert.doesNotMatch(stHtml, /\d\s{2,}cm/);
    assert.match(stHtml, /<svg\b/);
    assert.match(stHtml, /300 cm/);
    assert.match(stHtml, /350 cm/);
    assert.match(stHtml, /Histerez/i);

    const stApiRes = await fetch(`${baseUrl}/api/stations/sibiu-cibin?days=30`);
    assert.equal(stApiRes.status, 200);
    const stApi = await stApiRes.json();
    assert.equal(stApi.station.slug, 'sibiu-cibin');
    assert.equal(stApi.days, 30);
    assert.ok(stApi.measurements.length >= 14);
    assert.ok(stApi.evaluation.hysteresis);
    assert.ok(stApi.evaluation.rapid_rise);
    assert.ok(stApi.evaluation.trends);

    const stMissing = await fetch(`${baseUrl}/api/stations/does-not-exist`);
    assert.equal(stMissing.status, 404);

    // DS-04: Locality index + detail HTML + JSON
    const locIndexRes = await fetch(`${baseUrl}/localitati`);
    assert.equal(locIndexRes.status, 200);
    const locIndexHtml = await locIndexRes.text();
    assert.doesNotMatch(locIndexHtml, /\bstyle=/i);
    assert.doesNotMatch(locIndexHtml, internalCodePattern);
    assert.match(locIndexHtml, /Mohu \/ Șelimbăr/);

    const locRes = await fetch(`${baseUrl}/localitati/mohu-selimbar`);
    assert.equal(locRes.status, 200);
    const locHtml = await locRes.text();
    assert.doesNotMatch(locHtml, /\bstyle=/i);
    assert.doesNotMatch(locHtml, internalCodePattern);
    assert.match(locHtml, /Râul tău acum/);
    assert.match(locHtml, /45\s*min/i);
    assert.match(locHtml, /112/);
    assert.match(locHtml, /ISU Sibiu/);
    assert.match(locHtml, /dm/i);

    const locApiRes = await fetch(`${baseUrl}/api/localities/mohu-selimbar`);
    assert.equal(locApiRes.status, 200);
    const locApi = await locApiRes.json();
    assert.equal(locApi.locality.slug, 'mohu-selimbar');
    assert.equal(locApi.reference_station.slug, 'sibiu-cibin');
    assert.ok(Array.isArray(locApi.propagation_chain));

    const locMissing = await fetch(`${baseUrl}/api/localities/unknown-loc`);
    assert.equal(locMissing.status, 404);

    // DS-06: Data quality HTML
    const dqPageRes = await fetch(`${baseUrl}/calitate-date`);
    assert.equal(dqPageRes.status, 200);
    const dqHtml = await dqPageRes.text();
    assert.doesNotMatch(dqHtml, /\bstyle=/i);
    assert.doesNotMatch(dqHtml, internalCodePattern);
    assert.match(dqHtml, /Calitatea datelor/i);
    assert.match(dqHtml, /open_meteo_flood/);
    assert.match(dqHtml, /Activ \/ OK/);
    assert.doesNotMatch(dqHtml, /Pericol · CP/);
  });

  it('enforces subscriber auth, owner isolation, Twist alert deduplication & SEC-06 privacy (DS-05)', async () => {
    // Unauthenticated checks
    assert.equal((await fetch(`${baseUrl}/api/subscriptions`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/alerts`)).status, 401);
    const unauthPage = await fetch(`${baseUrl}/alerte`, { redirect: 'manual' });
    assert.equal(unauthPage.status, 302);
    assert.match(unauthPage.headers.get('location') || '', /\/login/);

    const subACookie = await loginAs(baseUrl, SUB_A);
    const subBCookie = await loginAs(baseUrl, SUB_B);

    // Sub A creates Telegram + Email subscriptions
    const createTg = await fetch(`${baseUrl}/api/subscriptions`, {
      method: 'POST',
      headers: { cookie: subACookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        station_slug: 'sibiu-cibin',
        locality_slug: 'mohu-selimbar',
        channel: 'telegram',
        destination: '9988776655',
        min_severity: 'atentie',
      }),
    });
    assert.equal(createTg.status, 201);
    const tgSub = (await createTg.json()).subscription;

    const createEmail = await fetch(`${baseUrl}/api/subscriptions`, {
      method: 'POST',
      headers: { cookie: subACookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        station_slug: 'sibiu-cibin',
        channel: 'email',
        destination: 'sub-a-private@example.local',
        min_severity: 'atentie',
      }),
    });
    assert.equal(createEmail.status, 201);

    // SEC-06: public views/APIs never expose subscriber destinations or bot token
    for (const pubPath of [
      '/',
      '/statii/sibiu-cibin',
      '/localitati/mohu-selimbar',
      '/calitate-date',
      '/api/stations',
      '/api/localities/mohu-selimbar',
      '/api/data-quality',
    ]) {
      const body = await (await fetch(`${baseUrl}${pubPath}`)).text();
      assert.doesNotMatch(body, /9988776655/, `public ${pubPath} leaked Telegram chat_id`);
      assert.doesNotMatch(
        body,
        /sub-a-private@example\.local/,
        `public ${pubPath} leaked subscriber email`
      );
      assert.doesNotMatch(body, /PHASE3-SECRET-TG-TOKEN/, `public ${pubPath} leaked bot token`);
    }

    // Owner isolation: Sub B cannot view, test, or delete Sub A's subscription
    const subBList = await (
      await fetch(`${baseUrl}/api/subscriptions`, { headers: { cookie: subBCookie } })
    ).json();
    assert.equal(subBList.subscriptions.length, 0);

    const subBDelete = await fetch(`${baseUrl}/api/subscriptions/${tgSub.id}`, {
      method: 'DELETE',
      headers: { cookie: subBCookie },
    });
    assert.equal(subBDelete.status, 404);

    // Insert high water-level reading at sibiu-cibin (320 cm >= CA=300 cm) to trigger Twist alert
    const { rows: sibiuRows } = await pool.query(
      "SELECT id FROM stations WHERE slug = 'sibiu-cibin'"
    );
    const sibiuId = sibiuRows[0].id;
    await pool.query(
      `INSERT INTO measurements (station_id, measured_at, source_code, level_cm, is_forecast)
       VALUES
         ($1, '2026-12-15T08:00:00Z', 'field_manual', 280, FALSE),
         ($1, '2026-12-15T10:00:00Z', 'field_manual', 320, FALSE)
       ON CONFLICT (station_id, measured_at, source_code) DO UPDATE SET level_cm = EXCLUDED.level_cm`,
      [sibiuId]
    );

    dispatchedMessages.length = 0;
    const mockNotifier = {
      isChannelConfigured: () => true,
      send: async (msg) => {
        dispatchedMessages.push(msg);
        return { ok: true, configured: true, provider: msg.channel };
      },
    };

    const run1 = await evaluateAndDispatchAlerts(pool, {
      notifier: mockNotifier,
      now: new Date('2026-12-15T11:00:00Z'),
    });
    assert.ok(run1.alertsCreated >= 2, `expected >= 2 created alerts, got ${run1.alertsCreated}`);
    const sentAfterRun1 = dispatchedMessages.length;
    assert.ok(sentAfterRun1 >= 2);

    // Second identical evaluation MUST deduplicate (0 new alerts, 0 new messages sent)
    const run2 = await evaluateAndDispatchAlerts(pool, {
      notifier: mockNotifier,
      now: new Date('2026-12-15T11:05:00Z'),
    });
    assert.equal(run2.alertsCreated, 0);
    assert.equal(dispatchedMessages.length, sentAfterRun1);

    // Sub A sees alerts on GET /api/alerts & GET /alerte
    const alertsRes = await fetch(`${baseUrl}/api/alerts`, { headers: { cookie: subACookie } });
    assert.equal(alertsRes.status, 200);
    const alertsPayload = await alertsRes.json();
    assert.ok(alertsPayload.alerts.length >= 2);
    assert.ok(alertsPayload.alerts.some((a) => /Mohu|Sibiu/.test(a.explanation)));

    const alertePage = await fetch(`${baseUrl}/alerte`, { headers: { cookie: subACookie } });
    assert.equal(alertePage.status, 200);
    const alerteHtml = await alertePage.text();
    assert.doesNotMatch(alerteHtml, /\bstyle=/i);
    assert.doesNotMatch(alerteHtml, /\b(?:TWIST-\d+|DS-\d+|SEC-\d+|DOD-\d+|Twist)\b/i);

    // Test-send endpoint: 200 when configured, 503 when channel unconfigured
    const testSendOk = await fetch(`${baseUrl}/api/subscriptions/${tgSub.id}/test`, {
      method: 'POST',
      headers: { cookie: subACookie },
    });
    assert.equal(testSendOk.status, 200);

    const subAUnconfCookie = await loginAs(unconfiguredBaseUrl, SUB_A);
    const testSendUnconf = await fetch(`${unconfiguredBaseUrl}/api/subscriptions/${tgSub.id}/test`, {
      method: 'POST',
      headers: { cookie: subAUnconfCookie },
    });
    assert.equal(testSendUnconf.status, 503);

    // Sub A can delete own subscription
    const delRes = await fetch(`${baseUrl}/api/subscriptions/${tgSub.id}`, {
      method: 'DELETE',
      headers: { cookie: subACookie },
    });
    assert.equal(delRes.status, 200);
  });

  it('enforces strict server-side Admin RBAC (401/403/200) and persists threshold & propagation updates (DS-07)', async () => {
    // Unauthenticated -> 401
    assert.equal((await fetch(`${baseUrl}/admin`)).status, 401);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/stations/sibiu-cibin`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ hysteresis_drop_cm: 20 }),
        })
      ).status,
      401
    );

    // Subscriber -> 403
    const subCookie = await loginAs(baseUrl, SUB_A);
    assert.equal(
      (await fetch(`${baseUrl}/admin`, { headers: { cookie: subCookie } })).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/stations/sibiu-cibin`, {
          method: 'PATCH',
          headers: { cookie: subCookie, 'content-type': 'application/json' },
          body: JSON.stringify({ hysteresis_drop_cm: 20 }),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/admin/ingest`, {
          method: 'POST',
          headers: { cookie: subCookie },
        })
      ).status,
      403
    );

    // Admin -> 200
    const adminCookie = await loginAs(baseUrl, ADMIN);
    const adminPage = await fetch(`${baseUrl}/admin`, { headers: { cookie: adminCookie } });
    assert.equal(adminPage.status, 200);
    const adminHtml = await adminPage.text();
    assert.doesNotMatch(adminHtml, /\bstyle=/i);
    assert.doesNotMatch(adminHtml, /\b(?:TWIST-\d+|DS-\d+|SEC-\d+|DOD-\d+|Twist)\b/i);
    assert.match(adminHtml, /Panou administrare/i);

    // Invalid threshold order (CA >= CI) -> 400
    const badPatch = await fetch(`${baseUrl}/api/admin/stations/sibiu-cibin`, {
      method: 'PATCH',
      headers: { cookie: adminCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ ca_cm: 360, ci_cm: 350 }),
    });
    assert.equal(badPatch.status, 400);

    // Valid station update -> 200 & persisted
    const goodPatch = await fetch(`${baseUrl}/api/admin/stations/sibiu-cibin`, {
      method: 'PATCH',
      headers: { cookie: adminCookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        ca_cm: 300,
        ci_cm: 350,
        cp_cm: 420,
        hysteresis_drop_cm: 20,
        hysteresis_hold_hours: 4,
      }),
    });
    assert.equal(goodPatch.status, 200);
    const updatedSt = (await goodPatch.json()).station;
    assert.equal(updatedSt.cp_cm, 420);
    assert.equal(updatedSt.hysteresis_drop_cm, 20);
    assert.equal(updatedSt.hysteresis_hold_hours, 4);

    // Valid locality propagation update -> 200
    const locPatch = await fetch(`${baseUrl}/api/admin/localities/mohu-selimbar`, {
      method: 'PATCH',
      headers: { cookie: adminCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ propagation_delay_minutes: 50 }),
    });
    assert.equal(locPatch.status, 200);
    assert.equal((await locPatch.json()).locality.propagation_delay_minutes, 50);

    // Manual admin ingest & alert evaluate -> 200
    const manualIngest = await fetch(`${baseUrl}/api/admin/ingest`, {
      method: 'POST',
      headers: { cookie: adminCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ pastDays: 30, forecastDays: 7 }),
    });
    assert.equal(manualIngest.status, 200);

    const manualEval = await fetch(`${baseUrl}/api/admin/alerts/evaluate`, {
      method: 'POST',
      headers: { cookie: adminCookie },
    });
    assert.equal(manualEval.status, 200);
  });
});
