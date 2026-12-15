import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, normalizeBaseUrl } from '../src/config.js';

const VALID_SECRET = '0123456789abcdef0123456789abcdef';
const VALID_DB = 'postgres://postgres:postgres@localhost:5432/p36_hidro';

describe('loadConfig — fail-fast env validation', () => {
  it('throws when DATABASE_URL is missing', () => {
    assert.throws(
      () => loadConfig({ NODE_ENV: 'development', SESSION_SECRET: VALID_SECRET }),
      /DATABASE_URL/
    );
  });

  it('throws when DATABASE_URL is not a postgres URL', () => {
    assert.throws(
      () =>
        loadConfig({
          NODE_ENV: 'development',
          DATABASE_URL: 'mysql://user:pass@localhost/db',
          SESSION_SECRET: VALID_SECRET,
        }),
      /DATABASE_URL/
    );
  });

  it('throws when SESSION_SECRET is missing (no fallback secret)', () => {
    assert.throws(
      () => loadConfig({ NODE_ENV: 'development', DATABASE_URL: VALID_DB }),
      /SESSION_SECRET/
    );
    assert.throws(
      () => loadConfig({ NODE_ENV: 'production', DATABASE_URL: VALID_DB, BASE_URL: 'https://p36.example.com' }),
      /SESSION_SECRET/
    );
  });

  it('throws when SESSION_SECRET is shorter than 32 chars in production', () => {
    assert.throws(
      () =>
        loadConfig({
          NODE_ENV: 'production',
          DATABASE_URL: VALID_DB,
          SESSION_SECRET: 'too-short-secret',
          BASE_URL: 'https://p36.example.com',
        }),
      /SESSION_SECRET/
    );
  });

  it('accepts valid production config and normalizes BASE_URL', () => {
    const cfg = loadConfig({
      NODE_ENV: 'production',
      PORT: '8080',
      DATABASE_URL: VALID_DB,
      SESSION_SECRET: VALID_SECRET,
      BASE_URL: '  https://p36.onrender.com///  ',
    });

    assert.equal(cfg.isProduction, true);
    assert.equal(cfg.port, 8080);
    assert.equal(cfg.databaseUrl, VALID_DB);
    assert.equal(cfg.sessionSecret, VALID_SECRET);
    assert.equal(cfg.baseUrl, 'https://p36.onrender.com');
  });

  it('defaults PORT to 3000 and NODE_ENV to development', () => {
    const cfg = loadConfig({
      DATABASE_URL: VALID_DB,
      SESSION_SECRET: VALID_SECRET,
    });

    assert.equal(cfg.nodeEnv, 'development');
    assert.equal(cfg.isProduction, false);
    assert.equal(cfg.port, 3000);
    assert.equal(cfg.baseUrl, 'http://localhost:3000');
    assert.equal(cfg.cronSecret, null);
  });

  it('loads CRON_SECRET without fallback and enforces >= 32 chars in production when set', () => {
    const devCfg = loadConfig({
      DATABASE_URL: VALID_DB,
      SESSION_SECRET: VALID_SECRET,
      CRON_SECRET: 'local-cron-token',
    });
    assert.equal(devCfg.cronSecret, 'local-cron-token');

    assert.throws(
      () =>
        loadConfig({
          NODE_ENV: 'production',
          DATABASE_URL: VALID_DB,
          SESSION_SECRET: VALID_SECRET,
          BASE_URL: 'https://p36.onrender.com',
          CRON_SECRET: 'too-short-cron-secret',
        }),
      /CRON_SECRET/
    );

    const prodCfg = loadConfig({
      NODE_ENV: 'production',
      DATABASE_URL: VALID_DB,
      SESSION_SECRET: VALID_SECRET,
      BASE_URL: 'https://p36.onrender.com',
      CRON_SECRET: VALID_SECRET,
    });
    assert.equal(prodCfg.cronSecret, VALID_SECRET);
  });
});

describe('normalizeBaseUrl', () => {
  it('strips trailing slashes from valid http and https URLs', () => {
    assert.equal(normalizeBaseUrl('http://localhost:3000/', { isProduction: false }), 'http://localhost:3000');
    assert.equal(normalizeBaseUrl('https://p36.onrender.com///', { isProduction: true }), 'https://p36.onrender.com');
  });

  it('rejects double protocols like https://https://', () => {
    assert.throws(
      () => normalizeBaseUrl('https://https://p36.onrender.com', { isProduction: true }),
      /BASE_URL/
    );
    assert.throws(
      () => normalizeBaseUrl('http://https://localhost:3000', { isProduction: false }),
      /BASE_URL/
    );
  });

  it('rejects non-HTTP(S) schemes and plain http in production', () => {
    assert.throws(() => normalizeBaseUrl('ftp://example.com', { isProduction: false }), /BASE_URL/);
    assert.throws(() => normalizeBaseUrl('javascript:alert(1)', { isProduction: false }), /BASE_URL/);
    assert.throws(() => normalizeBaseUrl('http://p36.onrender.com', { isProduction: true }), /BASE_URL/);
  });
});
