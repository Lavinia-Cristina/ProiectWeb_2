// Pure hydrological Twist domain functions (D-007, PATTERN-004).
// Zero DB/HTTP I/O so uneven/gappy series edge cases are deterministically testable.

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

const STATE_RANK = {
  normal: 0,
  atentie: 1,
  inundatie: 2,
  pericol: 3,
};

const STATE_LABELS_RO = {
  normal: 'Normal',
  atentie: 'Atenție (CA)',
  inundatie: 'Inundație (CI)',
  pericol: 'Pericol (CP)',
};

function normalizeLevelSeries(series) {
  const valid = [];
  for (const item of series || []) {
    if (item === null || item === undefined) {
      continue;
    }
    const levelCm = item.levelCm;
    if (levelCm === null || levelCm === undefined || !Number.isFinite(levelCm)) {
      continue;
    }
    const tMs = Date.parse(item.measuredAt);
    if (!Number.isFinite(tMs)) {
      continue;
    }
    valid.push({ tMs, levelCm });
  }

  valid.sort((a, b) => a.tMs - b.tMs);

  // Deduplicate identical timestamps, keeping the latest reading
  const deduped = [];
  for (const pt of valid) {
    if (deduped.length > 0 && deduped[deduped.length - 1].tMs === pt.tMs) {
      deduped[deduped.length - 1] = pt;
    } else {
      deduped.push(pt);
    }
  }
  return deduped;
}

function classifyRawState(levelCm, { caCm, ciCm = null, cpCm = null }) {
  if (cpCm !== null && cpCm !== undefined && levelCm >= cpCm) {
    return 'pericol';
  }
  if (ciCm !== null && ciCm !== undefined && levelCm >= ciCm) {
    return 'inundatie';
  }
  if (caCm !== null && caCm !== undefined && levelCm >= caCm) {
    return 'atentie';
  }
  return 'normal';
}

/**
 * TWIST-01: Station hysteresis.
 * Enters alert state at >= CA (escalates at CI / CP), and exits back to normal only when
 * BOTH levelCm <= CA - hysteresisDropCm AND held continuously for >= hysteresisHoldHours.
 */
export function evaluateHysteresisState(series, thresholds) {
  const {
    caCm = null,
    ciCm = null,
    cpCm = null,
    hysteresisDropCm = 15,
    hysteresisHoldHours = 3,
  } = thresholds || {};

  const points = normalizeLevelSeries(series);
  const exitThresholdCm = caCm !== null && caCm !== undefined ? caCm - hysteresisDropCm : null;

  if (points.length === 0 || caCm === null || caCm === undefined) {
    return {
      state: 'normal',
      hysteresisActive: false,
      exitThresholdCm,
      belowExitSince: null,
      latestLevelCm: points.length > 0 ? points[points.length - 1].levelCm : null,
      transitions: [],
    };
  }

  const holdMs = hysteresisHoldHours * HOUR_MS;
  let currentState = 'normal';
  let belowExitSinceMs = null;
  const transitions = [];

  for (const pt of points) {
    const raw = classifyRawState(pt.levelCm, { caCm, ciCm, cpCm });

    if (currentState === 'normal') {
      if (STATE_RANK[raw] > 0) {
        transitions.push({
          from: currentState,
          to: raw,
          at: new Date(pt.tMs).toISOString(),
          levelCm: pt.levelCm,
        });
        currentState = raw;
        belowExitSinceMs = null;
      }
      continue;
    }

    // Currently in an alert state (atentie / inundatie / pericol)
    if (STATE_RANK[raw] > STATE_RANK[currentState]) {
      transitions.push({
        from: currentState,
        to: raw,
        at: new Date(pt.tMs).toISOString(),
        levelCm: pt.levelCm,
      });
      currentState = raw;
      belowExitSinceMs = null;
      continue;
    }

    if (pt.levelCm >= caCm) {
      belowExitSinceMs = null;
      continue;
    }

    // Below CA: check exit band (<= CA - X cm) and hold window (>= Y hours)
    if (pt.levelCm <= exitThresholdCm) {
      if (belowExitSinceMs === null) {
        belowExitSinceMs = pt.tMs;
      }
      if (pt.tMs - belowExitSinceMs >= holdMs) {
        transitions.push({
          from: currentState,
          to: 'normal',
          at: new Date(pt.tMs).toISOString(),
          levelCm: pt.levelCm,
        });
        currentState = 'normal';
        belowExitSinceMs = null;
      }
    } else {
      // Bounced back into hysteresis deadband (CA - X, CA): reset exit hold timer
      belowExitSinceMs = null;
    }
  }

  const latestLevelCm = points[points.length - 1].levelCm;
  return {
    state: currentState,
    hysteresisActive: currentState !== 'normal' && latestLevelCm < caCm,
    exitThresholdCm,
    belowExitSince: belowExitSinceMs !== null ? new Date(belowExitSinceMs).toISOString() : null,
    latestLevelCm,
    transitions,
  };
}

/**
 * TWIST-02: Rapid-rise detection on sliding window with uneven timestamps and gaps.
 * Never interpolates across gaps > maxGapHours; splits into contiguous sub-segments instead.
 */
export function detectRapidRise(series, options = {}) {
  const {
    windowHours = 6,
    minSpanHours = 1,
    maxGapHours = 3,
    rateThresholdCmPerHour = 15,
    totalRiseThresholdCm = 30,
  } = options;

  const points = normalizeLevelSeries(series);
  if (points.length < 2) {
    return {
      rapidRise: false,
      gapDetected: false,
      maxGapHoursObserved: 0,
      maxRateCmPerHour: 0,
      maxRiseCm: 0,
      evaluatedPoints: points.length,
    };
  }

  const latestMs = points[points.length - 1].tMs;
  const windowStartMs = latestMs - windowHours * HOUR_MS;
  const inWindow = points.filter((pt) => pt.tMs >= windowStartMs);

  if (inWindow.length < 2) {
    return {
      rapidRise: false,
      gapDetected: false,
      maxGapHoursObserved: 0,
      maxRateCmPerHour: 0,
      maxRiseCm: 0,
      evaluatedPoints: inWindow.length,
    };
  }

  let maxGapHoursObserved = 0;
  let gapDetected = false;
  const segments = [[inWindow[0]]];

  for (let i = 1; i < inWindow.length; i += 1) {
    const gapHours = (inWindow[i].tMs - inWindow[i - 1].tMs) / HOUR_MS;
    if (gapHours > maxGapHoursObserved) {
      maxGapHoursObserved = gapHours;
    }
    if (gapHours > maxGapHours) {
      gapDetected = true;
      segments.push([inWindow[i]]);
    } else {
      segments[segments.length - 1].push(inWindow[i]);
    }
  }

  let maxRateCmPerHour = 0;
  let maxRiseCm = 0;

  for (const seg of segments) {
    for (let i = 0; i < seg.length; i += 1) {
      for (let j = i + 1; j < seg.length; j += 1) {
        const spanHours = (seg[j].tMs - seg[i].tMs) / HOUR_MS;
        if (spanHours < minSpanHours || spanHours > windowHours) {
          continue;
        }
        const riseCm = seg[j].levelCm - seg[i].levelCm;
        if (riseCm > maxRiseCm) {
          maxRiseCm = riseCm;
        }
        const rate = riseCm / spanHours;
        if (rate > maxRateCmPerHour) {
          maxRateCmPerHour = rate;
        }
      }
    }
  }

  const rapidRise =
    maxRateCmPerHour >= rateThresholdCmPerHour || maxRiseCm >= totalRiseThresholdCm;

  return {
    rapidRise,
    gapDetected,
    maxGapHoursObserved: Number(maxGapHoursObserved.toFixed(2)),
    maxRateCmPerHour: Number(maxRateCmPerHour.toFixed(2)),
    maxRiseCm,
    evaluatedPoints: inWindow.length,
  };
}

function formatDurationRo(minutes) {
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  if (hours === 0) {
    return `${rem} minute`;
  }
  const hourWord = hours === 1 ? '1 oră' : `${hours} ore`;
  if (rem === 0) {
    return hourWord;
  }
  return `${hourWord} și ${rem} minute`;
}

function formatMetersRo(levelCm) {
  return `${(levelCm / 100).toFixed(2).replace('.', ',')} m`;
}

/**
 * TWIST-03: Downstream propagation estimate and plain-language Romanian alert explanation.
 */
export function computeDownstreamPropagation({
  upstreamStationName,
  localityName,
  riverName,
  state,
  levelCm,
  thresholdCm = null,
  measuredAt,
  propagationDelayMinutes,
}) {
  const measuredMs = Date.parse(measuredAt);
  if (!Number.isFinite(measuredMs)) {
    throw new Error('measuredAt must be a valid ISO timestamp');
  }
  if (!Number.isFinite(propagationDelayMinutes) || propagationDelayMinutes < 0) {
    throw new Error('propagationDelayMinutes must be a non-negative number');
  }

  const estimatedArrivalAt = new Date(
    measuredMs + propagationDelayMinutes * MINUTE_MS
  ).toISOString();
  const stateLabel = STATE_LABELS_RO[state] || state;
  const durationLabel = formatDurationRo(propagationDelayMinutes);
  const thresholdPart =
    thresholdCm !== null && thresholdCm !== undefined
      ? ` (prag ${thresholdCm} cm)`
      : '';

  const explanation =
    `Ai primit alerta pentru ${localityName} deoarece la stația din amonte ` +
    `${upstreamStationName} (râul ${riverName}) s-a înregistrat cota de ` +
    `${levelCm} cm (${formatMetersRo(levelCm)})${thresholdPart} — stare ${stateLabel}. ` +
    `Timp estimat de propagare în aval: ${durationLabel} (${propagationDelayMinutes} min).`;

  return {
    upstreamStationName,
    localityName,
    riverName,
    state,
    propagationDelayMinutes,
    estimatedArrivalAt,
    explanation,
  };
}
