import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedUsers } from '../src/db/seed.js';

const DATABASE_URL =
  process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/p36_hidro';
const TEST_SECRET = 'test-session-secret-0123456789abcdef0123456789';

const SUBSCRIBER = {
  username: 'test-abonat@example.local',
  password: 'SubscriberTestPassword!2026',
};
const ADMIN = {
  username: 'test-admin@example.local',
  password: 'AdminTestPassword!2026',
};

function extractCookiePair(response) {
  const raw = response.headers.get('set-cookie');
  assert.ok(raw, 'expected Set-Cookie header');
  return raw.split(';')[0];
}

describe('Phase A+B skeleton integration (real PostgreSQL)', () => {
  let pool;
  let server;
  let baseUrl;

  before(async () => {
    pool = createPool(DATABASE_URL);
    await runMigrations(pool);
    // Second run verifies idempotency
    await runMigrations(pool);

    await pool.query('DELETE FROM login_rate_limits');
    await pool.query('DELETE FROM users WHERE username IN ($1, $2)', [
      SUBSCRIBER.username,
      ADMIN.username,
    ]);

    await seedUsers(pool, {
      SEED_ADMIN_USER: ADMIN.username,
      SEED_ADMIN_PASS: ADMIN.password,
      SEED_SUBSCRIBER_USER: SUBSCRIBER.username,
      SEED_SUBSCRIBER_PASS: SUBSCRIBER.password,
    });

    const app = createApp({
      pool,
      config: {
        nodeEnv: 'test',
        isProduction: false,
        port: 0,
        databaseUrl: DATABASE_URL,
        sessionSecret: TEST_SECRET,
        baseUrl: 'http://127.0.0.1',
      },
    });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
    if (pool) {
      await pool.query('DELETE FROM login_rate_limits');
      await pool.query('DELETE FROM users WHERE username IN ($1, $2)', [
        SUBSCRIBER.username,
        ADMIN.username,
      ]);
      await pool.end();
    }
  });

  it('tracks 001_init.sql in schema_migrations and keeps seed idempotent', async () => {
    const mig = await pool.query(
      "SELECT version FROM schema_migrations WHERE version = '001_init.sql'"
    );
    assert.equal(mig.rowCount, 1);

    // Re-running seed should not fail or duplicate users
    await seedUsers(pool, {
      SEED_ADMIN_USER: ADMIN.username,
      SEED_ADMIN_PASS: ADMIN.password,
      SEED_SUBSCRIBER_USER: SUBSCRIBER.username,
      SEED_SUBSCRIBER_PASS: SUBSCRIBER.password,
    });
    const users = await pool.query('SELECT username, role FROM users WHERE username IN ($1, $2)', [
      SUBSCRIBER.username,
      ADMIN.username,
    ]);
    assert.equal(users.rowCount, 2);

    // Unset env vars are skipped cleanly without inserting hardcoded fallbacks
    const skipped = await seedUsers(pool, {});
    assert.deepEqual(skipped, []);
  });

  it('GET /health checks PostgreSQL and returns 200', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, { status: 'ok', db: 'connected' });
  });

  it('GET /health returns 503 when PostgreSQL is unreachable', async () => {
    const failingApp = createApp({
      pool: {
        query: async () => {
          throw new Error('connection refused');
        },
      },
      config: {
        nodeEnv: 'test',
        isProduction: false,
        port: 0,
        databaseUrl: DATABASE_URL,
        sessionSecret: TEST_SECRET,
        baseUrl: 'http://127.0.0.1',
      },
    });
    const tmpServer = await new Promise((resolve) => {
      const s = failingApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const { port } = tmpServer.address();
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.deepEqual(body, { status: 'error', db: 'disconnected' });
    } finally {
      await new Promise((resolve) => tmpServer.close(resolve));
    }
  });

  it('GET / and GET /login render HTML with strict Helmet CSP header', async () => {
    const home = await fetch(`${baseUrl}/`);
    assert.equal(home.status, 200);
    const csp = home.headers.get('content-security-policy');
    assert.ok(csp, 'expected Content-Security-Policy header');
    assert.doesNotMatch(csp, /unsafe-inline/);
    const homeHtml = await home.text();
    assert.match(homeHtml, /P36 · Râul Cibin · Sibiu/);
    assert.doesNotMatch(homeHtml, /Bazinul Olt/i);
    assert.doesNotMatch(homeHtml, /\bstyle=/i);
    assert.match(homeHtml, /href="\/login"/);

    const css = await fetch(`${baseUrl}/public/styles.css`);
    assert.equal(css.status, 200);
    const cssText = await css.text();
    assert.match(cssText, /--color-status-normal-bg/);
    assert.match(cssText, /--color-status-atentie-bg/);
    assert.match(cssText, /--color-status-inundatie-bg/);
    assert.match(cssText, /--color-status-pericol-bg/);
    assert.match(cssText, /--color-status-stale-bg/);

    const login = await fetch(`${baseUrl}/login`);
    assert.equal(login.status, 200);
    const loginHtml = await login.text();
    assert.match(loginHtml, /P36 · Râul Cibin · Sibiu/);
    assert.doesNotMatch(loginHtml, /Bazinul Olt/i);
    assert.doesNotMatch(loginHtml, /\bstyle=/i);
    assert.match(loginHtml, /<form[^>]*>/i);
    assert.match(loginHtml, /name="username"/);
    assert.match(loginHtml, /name="password"/);
  });

  it('returns 401 for unauthenticated requests to /api/me and /api/admin/ping', async () => {
    const me = await fetch(`${baseUrl}/api/me`);
    assert.equal(me.status, 401);

    const adminPing = await fetch(`${baseUrl}/api/admin/ping`);
    assert.equal(adminPing.status, 401);
  });

  it('handles login (401/200), /api/me, RBAC 403/200, and logout', async () => {
    // Wrong password -> 401
    const bad = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '198.51.100.1',
      },
      body: JSON.stringify({ username: SUBSCRIBER.username, password: 'wrong-password' }),
    });
    assert.equal(bad.status, 401);

    // Valid subscriber login -> 200 + secure cookie attributes
    const subLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '198.51.100.1',
      },
      body: JSON.stringify({ username: SUBSCRIBER.username, password: SUBSCRIBER.password }),
    });
    assert.equal(subLogin.status, 200);
    const setCookie = subLogin.headers.get('set-cookie');
    assert.match(setCookie, /p36_session=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);
    const subCookie = extractCookiePair(subLogin);

    // /api/me -> 200 with username & role
    const me = await fetch(`${baseUrl}/api/me`, { headers: { cookie: subCookie } });
    assert.equal(me.status, 200);
    assert.deepEqual(await me.json(), { username: SUBSCRIBER.username, role: 'abonat' });

    // /api/admin/ping as abonat -> 403
    const subAdmin = await fetch(`${baseUrl}/api/admin/ping`, { headers: { cookie: subCookie } });
    assert.equal(subAdmin.status, 403);

    // Logout clears cookie
    const logout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { cookie: subCookie },
    });
    assert.equal(logout.status, 200);
    assert.match(logout.headers.get('set-cookie'), /Max-Age=0/i);

    // Admin login -> 200 on /api/admin/ping
    const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '198.51.100.2',
      },
      body: JSON.stringify({ username: ADMIN.username, password: ADMIN.password }),
    });
    assert.equal(adminLogin.status, 200);
    const adminCookie = extractCookiePair(adminLogin);

    const adminPing = await fetch(`${baseUrl}/api/admin/ping`, {
      headers: { cookie: adminCookie },
    });
    assert.equal(adminPing.status, 200);
    const adminBody = await adminPing.json();
    assert.equal(adminBody.role, 'admin');
  });

  it('persists login rate limit in PostgreSQL and returns 429 after 5 failed attempts', async () => {
    const attackerIp = '203.0.113.77';

    for (let i = 1; i <= 5; i += 1) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': attackerIp,
        },
        body: JSON.stringify({ username: SUBSCRIBER.username, password: `bad-${i}` }),
      });
      assert.equal(res.status, 401, `attempt ${i} should return 401`);
    }

    // Verify persisted in PostgreSQL table login_rate_limits
    const row = await pool.query(
      'SELECT attempts, window_expires_at FROM login_rate_limits WHERE key = $1',
      [`ip:${attackerIp}`]
    );
    assert.equal(row.rowCount, 1);
    assert.equal(row.rows[0].attempts, 5);
    assert.ok(new Date(row.rows[0].window_expires_at).getTime() > Date.now());

    // 6th attempt must return 429 even with valid credentials
    const blocked = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': attackerIp,
      },
      body: JSON.stringify({ username: SUBSCRIBER.username, password: SUBSCRIBER.password }),
    });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
  });

  it('sets HSTS and Secure cookie attributes in production behind an HTTPS proxy', async () => {
    const prodApp = createApp({
      pool,
      config: {
        nodeEnv: 'production',
        isProduction: true,
        port: 0,
        databaseUrl: DATABASE_URL,
        sessionSecret: TEST_SECRET,
        baseUrl: 'https://p36.onrender.com',
      },
    });

    const prodServer = await new Promise((resolve) => {
      const s = prodApp.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const { port } = prodServer.address();
      const prodBaseUrl = `http://127.0.0.1:${port}`;

      const health = await fetch(`${prodBaseUrl}/health`, {
        headers: { 'x-forwarded-proto': 'https' },
      });
      assert.equal(health.status, 200);
      const hsts = health.headers.get('strict-transport-security');
      assert.ok(hsts, 'expected Strict-Transport-Security header in production');
      assert.match(hsts, /max-age=31536000/i);
      assert.match(hsts, /includeSubDomains/i);

      const login = await fetch(`${prodBaseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-proto': 'https',
          'x-forwarded-for': '198.51.100.3',
        },
        body: JSON.stringify({ username: SUBSCRIBER.username, password: SUBSCRIBER.password }),
      });
      assert.equal(login.status, 200);
      const loginCookie = login.headers.get('set-cookie');
      assert.match(loginCookie, /p36_session=/);
      assert.match(loginCookie, /HttpOnly/i);
      assert.match(loginCookie, /SameSite=Lax/i);
      assert.match(loginCookie, /;\s*Secure\b/i);

      const logout = await fetch(`${prodBaseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: {
          'x-forwarded-proto': 'https',
          cookie: extractCookiePair(login),
        },
      });
      assert.equal(logout.status, 200);
      const logoutCookie = logout.headers.get('set-cookie');
      assert.match(logoutCookie, /Max-Age=0/i);
      assert.match(logoutCookie, /;\s*Secure\b/i);
    } finally {
      await new Promise((resolve, reject) =>
        prodServer.close((err) => (err ? reject(err) : resolve()))
      );
    }
  });
});
