import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStationTrends,
  evaluateStationSummary,
  renderStationHistorySvg,
} from '../src/domain/stationMetrics.js';
import {
  buildAlertDedupKey,
  createNotifier,
  maskDestination,
} from '../src/alerts/notifier.js';
import { renderSourceStatusBadge } from '../src/views/layout.js';

describe('Station metrics, trends & CSP-safe SVG chart (D-005, D-006, D-009)', () => {
  it('computes 6h / 12h / 24h trends without mixing cm and m3/s units', () => {
    const levelSeries = [
      { measured_at: '2026-12-14T12:00:00Z', level_cm: 120, discharge_m3s: null, is_forecast: false },
      { measured_at: '2026-12-15T00:00:00Z', level_cm: 135, discharge_m3s: null, is_forecast: false },
      { measured_at: '2026-12-15T06:00:00Z', level_cm: 155, discharge_m3s: null, is_forecast: false },
      { measured_at: '2026-12-15T12:00:00Z', level_cm: 175, discharge_m3s: null, is_forecast: false },
    ];

    const trends = computeStationTrends(levelSeries);
    assert.equal(trends.unit, 'cm');
    assert.equal(trends.delta6h, 20);
    assert.equal(trends.delta12h, 40);
    assert.equal(trends.delta24h, 55);

    const dischargeSeries = [
      { measured_at: '2026-12-13T00:00:00Z', level_cm: null, discharge_m3s: 2.5, is_forecast: false },
      { measured_at: '2026-12-14T00:00:00Z', level_cm: null, discharge_m3s: 3.1, is_forecast: false },
    ];
    const qTrends = computeStationTrends(dischargeSeries);
    assert.equal(qTrends.unit, 'm³/s');
    assert.equal(qTrends.delta6h, null);
    assert.equal(qTrends.delta12h, null);
    assert.equal(qTrends.delta24h, 0.6);
  });

  it('evaluates station hydrological status with Twist hysteresis, rapid-rise, and stale window', () => {
    const station = {
      ca_cm: 300,
      ci_cm: 350,
      cp_cm: null,
      hysteresis_drop_cm: 15,
      hysteresis_hold_hours: 3,
      rapid_rise_cm_per_hour: 15,
      rapid_rise_window_hours: 6,
    };

    const series = [
      { measured_at: '2026-12-15T08:00:00Z', level_cm: 270, discharge_m3s: null, is_forecast: false },
      { measured_at: '2026-12-15T10:00:00Z', level_cm: 312, discharge_m3s: null, is_forecast: false },
      { measured_at: '2026-12-15T11:00:00Z', level_cm: 292, discharge_m3s: null, is_forecast: false },
    ];

    const active = evaluateStationSummary(station, series, {
      nowMs: Date.parse('2026-12-15T12:00:00Z'),
    });
    assert.equal(active.status, 'atentie');
    assert.equal(active.hysteresis.hysteresisActive, true);
    assert.equal(active.rapidRise.rapidRise, true);
    assert.equal(active.isStale, false);

    const stale = evaluateStationSummary(station, series, {
      nowMs: Date.parse('2026-12-18T12:00:00Z'),
    });
    assert.equal(stale.isStale, true);
    assert.equal(stale.status, 'stale');
  });

  it('renders pure CSP-safe SVG charts with CA/CI/CP lines and zero inline style attributes', () => {
    const levelSvg = renderStationHistorySvg({
      measurements: [
        { measured_at: '2026-12-14T00:00:00Z', level_cm: 120, discharge_m3s: null, is_forecast: false },
        { measured_at: '2026-12-15T00:00:00Z', level_cm: 165, discharge_m3s: null, is_forecast: false },
      ],
      thresholds: { caCm: 150, ciCm: 250, cpCm: 300 },
      days: 7,
    });
    assert.match(levelSvg, /<svg\b/);
    assert.match(levelSvg, /CA 150 cm/);
    assert.match(levelSvg, /CI 250 cm/);
    assert.match(levelSvg, /CP 300 cm/);
    assert.doesNotMatch(levelSvg, /\bstyle=/i);

    const dischargeSvg = renderStationHistorySvg({
      measurements: [
        { measured_at: '2026-12-14T00:00:00Z', level_cm: null, discharge_m3s: 2.8, is_forecast: false },
        { measured_at: '2026-12-15T00:00:00Z', level_cm: null, discharge_m3s: 3.4, is_forecast: false },
      ],
      thresholds: { caCm: 300, ciCm: 350, cpCm: null },
      days: 30,
    });
    assert.match(dischargeSvg, /<svg\b/);
    assert.match(dischargeSvg, /m³\/s/);
    assert.doesNotMatch(dischargeSvg, /\bstyle=/i);
  });
});

describe('Alert deduplication & SEC-06 notifier hygiene (D-009, SEC-06)', () => {
  it('builds deterministic dedup keys and masks private destinations', () => {
    const k1 = buildAlertDedupKey({
      subscriptionId: 42,
      stationSlug: 'sibiu-cibin',
      alertType: 'threshold_enter',
      severity: 'atentie',
      measuredAt: '2026-12-15T10:15:00Z',
    });
    const k2 = buildAlertDedupKey({
      subscriptionId: 42,
      stationSlug: 'sibiu-cibin',
      alertType: 'threshold_enter',
      severity: 'atentie',
      measuredAt: '2026-12-15T10:45:00Z',
    });
    const k3 = buildAlertDedupKey({
      subscriptionId: 42,
      stationSlug: 'sibiu-cibin',
      alertType: 'threshold_escalate',
      severity: 'inundatie',
      measuredAt: '2026-12-15T10:45:00Z',
    });

    assert.equal(k1, k2);
    assert.notEqual(k1, k3);
    assert.equal(maskDestination('email', 'abonat@p36.ro'), 'ab***@p36.ro');
    assert.equal(maskDestination('telegram', '9988776655'), '***6655');
  });

  it('dispatches Telegram & Email without leaking secrets and reports unconfigured channels cleanly', async () => {
    const calls = [];
    const fakeToken = '999999:SUPER-SECRET-TG-TOKEN';
    const notifier = createNotifier(
      {
        telegramBotToken: fakeToken,
        resendApiKey: 're_super_secret_key',
        smtpUrl: null,
        alertFromEmail: 'alerte@p36.ro',
      },
      {
        fetchImpl: async (url, init) => {
          calls.push({ url, init });
          if (String(url).includes('api.telegram.org')) {
            return new Response(JSON.stringify({ ok: true, result: { message_id: 101 } }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          if (String(url).includes('api.resend.com')) {
            return new Response(JSON.stringify({ id: 'email_101' }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            });
          }
          return new Response('Not Found', { status: 404 });
        },
      }
    );

    const tgRes = await notifier.send({
      channel: 'telegram',
      destination: '12345678',
      subject: 'Alertă P36',
      text: 'Cota a depășit CA la Sibiu.',
    });
    assert.equal(tgRes.ok, true);
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /api\.telegram\.org\/bot/);

    const emailRes = await notifier.send({
      channel: 'email',
      destination: 'locuitor@example.com',
      subject: 'Alertă P36',
      text: 'Cota a depășit CA la Sibiu.',
    });
    assert.equal(emailRes.ok, true);
    assert.equal(calls.length, 2);
    assert.match(calls[1].url, /api\.resend\.com\/emails/);

    // Verify secret token is stripped if Telegram API fails
    const failingNotifier = createNotifier(
      {
        telegramBotToken: fakeToken,
        resendApiKey: null,
        smtpUrl: null,
        alertFromEmail: null,
      },
      {
        fetchImpl: async () => {
          throw new Error(`network fail on https://api.telegram.org/bot${fakeToken}/sendMessage`);
        },
      }
    );
    const failedTg = await failingNotifier.send({
      channel: 'telegram',
      destination: '12345678',
      subject: 'Test',
      text: 'Test',
    });
    assert.equal(failedTg.ok, false);
    assert.doesNotMatch(failedTg.error, /SUPER-SECRET-TG-TOKEN/);

    const unconfiguredEmail = await failingNotifier.send({
      channel: 'email',
      destination: 'locuitor@example.com',
      subject: 'Test',
      text: 'Test',
    });
    assert.equal(unconfiguredEmail.ok, false);
    assert.equal(unconfiguredEmail.configured, false);
  });
});

describe('UI source status badges & citizen-facing hygiene', () => {
  it('renders ingestion source status badges without hydrological CP/CA/Normal labels', () => {
    const okBadge = renderSourceStatusBadge('ok');
    assert.match(okBadge, /status-badge--normal/);
    assert.match(okBadge, /Activ \/ OK/);
    assert.doesNotMatch(okBadge, />Normal</);
    assert.doesNotMatch(okBadge, /\bstyle=/i);

    const partialBadge = renderSourceStatusBadge('partial');
    assert.match(partialBadge, /status-badge--atentie/);
    assert.match(partialBadge, /Parțial/);
    assert.doesNotMatch(partialBadge, /Atenție/);

    const errBadge = renderSourceStatusBadge('error');
    assert.match(errBadge, /status-badge--pericol/);
    assert.match(errBadge, /Eroare sursă/);
    assert.doesNotMatch(errBadge, /Pericol/);
    assert.doesNotMatch(errBadge, /CP/);
  });
});
