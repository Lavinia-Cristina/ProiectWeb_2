import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateHysteresisState,
  detectRapidRise,
  computeDownstreamPropagation,
} from '../src/domain/twist.js';

const HOUR_MS = 60 * 60 * 1000;
const MIN_MS = 60 * 1000;

function ts(iso) {
  return new Date(iso).toISOString();
}

describe('Twist — station hysteresis (TWIST-01)', () => {
  const sibiuThresholds = {
    caCm: 300,
    ciCm: 350,
    cpCm: null,
    hysteresisDropCm: 15,
    hysteresisHoldHours: 3,
  };

  it('enters atentie at >= CA, escalates at >= CI, and suppresses flapping above CA - X', () => {
    const series = [
      { measuredAt: ts('2026-12-13T00:00:00Z'), levelCm: 270 },
      { measuredAt: ts('2026-12-13T01:00:00Z'), levelCm: 302 }, // enters atentie
      { measuredAt: ts('2026-12-13T02:00:00Z'), levelCm: 292 }, // CA - 8 (> 285): stays atentie
      { measuredAt: ts('2026-12-13T03:00:00Z'), levelCm: 288 }, // still > 285: stays atentie
      { measuredAt: ts('2026-12-13T04:00:00Z'), levelCm: 355 }, // escalates to inundatie
    ];

    const res = evaluateHysteresisState(series, sibiuThresholds);
    assert.equal(res.state, 'inundatie');
    assert.equal(res.hysteresisActive, false);
    assert.deepEqual(
      res.transitions.map((t) => `${t.from}->${t.to}`),
      ['normal->atentie', 'atentie->inundatie']
    );

    // Check intermediate point without the final escalation: must stay atentie with hysteresisActive=true
    const mid = evaluateHysteresisState(series.slice(0, 4), sibiuThresholds);
    assert.equal(mid.state, 'atentie');
    assert.equal(mid.hysteresisActive, true);
    assert.equal(mid.exitThresholdCm, 285);
  });

  it('exits alert only when BOTH <= CA - X cm AND held continuously for >= Y hours', () => {
    const t0 = Date.parse('2026-12-13T00:00:00Z');
    const series = [
      { measuredAt: new Date(t0).toISOString(), levelCm: 305 }, // enters atentie
      { measuredAt: new Date(t0 + 1 * HOUR_MS).toISOString(), levelCm: 284 }, // starts hold (0h)
      { measuredAt: new Date(t0 + 2 * HOUR_MS).toISOString(), levelCm: 280 }, // 1h hold
      { measuredAt: new Date(t0 + 3 * HOUR_MS).toISOString(), levelCm: 279 }, // 2h hold (< 3h)
    ];

    const beforeHoldComplete = evaluateHysteresisState(series, sibiuThresholds);
    assert.equal(beforeHoldComplete.state, 'atentie');
    assert.equal(beforeHoldComplete.hysteresisActive, true);
    assert.equal(beforeHoldComplete.belowExitSince, new Date(t0 + 1 * HOUR_MS).toISOString());

    const afterHoldComplete = evaluateHysteresisState(
      [...series, { measuredAt: new Date(t0 + 4 * HOUR_MS).toISOString(), levelCm: 278 }], // 3h hold
      sibiuThresholds
    );
    assert.equal(afterHoldComplete.state, 'normal');
    assert.equal(afterHoldComplete.hysteresisActive, false);
    assert.deepEqual(
      afterHoldComplete.transitions.map((t) => `${t.from}->${t.to}`),
      ['normal->atentie', 'atentie->normal']
    );
  });

  it('resets the exit hold timer when water bounces back above CA - X before Y hours elapse', () => {
    const t0 = Date.parse('2026-12-13T00:00:00Z');
    const series = [
      { measuredAt: new Date(t0).toISOString(), levelCm: 310 }, // enters atentie
      { measuredAt: new Date(t0 + 1 * HOUR_MS).toISOString(), levelCm: 280 }, // hold starts
      { measuredAt: new Date(t0 + 2.5 * HOUR_MS).toISOString(), levelCm: 290 }, // bounce (> 285) resets hold!
      { measuredAt: new Date(t0 + 3 * HOUR_MS).toISOString(), levelCm: 282 }, // hold restarts at +3h
      { measuredAt: new Date(t0 + 5 * HOUR_MS).toISOString(), levelCm: 280 }, // only 2h since restart
    ];

    const stillInAlert = evaluateHysteresisState(series, sibiuThresholds);
    assert.equal(stillInAlert.state, 'atentie');
    assert.equal(stillInAlert.belowExitSince, new Date(t0 + 3 * HOUR_MS).toISOString());

    const exited = evaluateHysteresisState(
      [...series, { measuredAt: new Date(t0 + 6 * HOUR_MS).toISOString(), levelCm: 279 }], // 3h since restart
      sibiuThresholds
    );
    assert.equal(exited.state, 'normal');
  });
});

describe('Twist — rapid-rise detection on uneven & gappy series (TWIST-02)', () => {
  it('detects rapid rise across unevenly spaced timestamps without uniform step', () => {
    const t0 = Date.parse('2026-12-13T00:00:00Z');
    const series = [
      { measuredAt: new Date(t0).toISOString(), levelCm: 110 },
      { measuredAt: new Date(t0 + 80 * MIN_MS).toISOString(), levelCm: 132 }, // +1h20m
      { measuredAt: new Date(t0 + 125 * MIN_MS).toISOString(), levelCm: 155 }, // +45m (+45cm in 2h05m = 21.6 cm/h)
      { measuredAt: new Date(t0 + 270 * MIN_MS).toISOString(), levelCm: 162 }, // +2h25m (still <= 3h gap)
    ];

    const res = detectRapidRise(series);
    assert.equal(res.rapidRise, true);
    assert.equal(res.gapDetected, false);
    assert.ok(res.maxRateCmPerHour >= 15, `expected >= 15 cm/h, got ${res.maxRateCmPerHour}`);
    assert.ok(res.maxRiseCm >= 45);
  });

  it('flags large gaps (> maxGapHours) and does NOT falsely interpolate across a 5-hour gap', () => {
    const t0 = Date.parse('2026-12-13T00:00:00Z');
    const series = [
      { measuredAt: new Date(t0).toISOString(), levelCm: 100 },
      // 5-hour gap (> default maxGapHours = 3 h)
      { measuredAt: new Date(t0 + 5 * HOUR_MS).toISOString(), levelCm: 200 },
    ];

    const res = detectRapidRise(series);
    assert.equal(res.rapidRise, false);
    assert.equal(res.gapDetected, true);
    assert.equal(res.maxGapHoursObserved, 5);
  });

  it('ignores short sub-1h noise spikes but detects sustained climb after a gap', () => {
    const t0 = Date.parse('2026-12-13T00:00:00Z');

    // Case A: short 15-minute sensor glitch (+25 cm in 15 min) must NOT trigger rapidRise
    const noisySpike = [
      { measuredAt: new Date(t0).toISOString(), levelCm: 120 },
      { measuredAt: new Date(t0 + 15 * MIN_MS).toISOString(), levelCm: 145 },
    ];
    const spikeRes = detectRapidRise(noisySpike);
    assert.equal(spikeRes.rapidRise, false);
    assert.equal(spikeRes.gapDetected, false);

    // Case B: 4-hour gap earlier in the window, followed by valid continuous rise (+24 cm in 1.5 h = 16 cm/h)
    const postGapClimb = [
      { measuredAt: new Date(t0).toISOString(), levelCm: 80 },
      // 4h gap
      { measuredAt: new Date(t0 + 4 * HOUR_MS).toISOString(), levelCm: 130 },
      { measuredAt: new Date(t0 + 5.5 * HOUR_MS).toISOString(), levelCm: 154 },
    ];
    const postGapRes = detectRapidRise(postGapClimb);
    assert.equal(postGapRes.gapDetected, true);
    assert.equal(postGapRes.rapidRise, true);
    assert.equal(postGapRes.maxRiseCm, 24);
    assert.ok(Math.abs(postGapRes.maxRateCmPerHour - 16) < 0.01);
  });

  it('handles unsorted timestamps, negative levels, and null levelCm rows (discharge-only) safely', () => {
    const t0 = Date.parse('2026-12-13T00:00:00Z');
    const mixedSeries = [
      { measuredAt: new Date(t0 + 2 * HOUR_MS).toISOString(), levelCm: -20 },
      { measuredAt: new Date(t0 + 1 * HOUR_MS).toISOString(), levelCm: null, dischargeM3s: 4.81 },
      { measuredAt: new Date(t0).toISOString(), levelCm: -66 }, // ABA Olt Cornet negative gauge reading
    ];

    const res = detectRapidRise(mixedSeries);
    assert.equal(res.gapDetected, false);
    assert.equal(res.rapidRise, true);
    assert.equal(res.maxRiseCm, 46);
    assert.equal(res.maxRateCmPerHour, 23);
  });
});

describe('Twist — downstream propagation along Râul Cibin (TWIST-03)', () => {
  it('computes estimated arrival time and clear Romanian explanation for downstream localities', () => {
    const measuredAt = '2026-12-13T10:00:00.000Z';
    const result = computeDownstreamPropagation({
      upstreamStationName: 'Sibiu (Râul Cibin)',
      localityName: 'Tălmaciu',
      riverName: 'Cibin',
      state: 'atentie',
      levelCm: 312,
      thresholdCm: 300,
      measuredAt,
      propagationDelayMinutes: 150,
    });

    assert.equal(result.estimatedArrivalAt, '2026-12-13T12:30:00.000Z');
    assert.equal(result.propagationDelayMinutes, 150);
    assert.match(result.explanation, /Sibiu \(Râul Cibin\)/);
    assert.match(result.explanation, /Tălmaciu/);
    assert.match(result.explanation, /312 cm/);
    assert.match(result.explanation, /3,12 m/);
    assert.match(result.explanation, /2 ore și 30 minute|150 min/);
    assert.match(result.explanation, /estimat/i);
  });
});
