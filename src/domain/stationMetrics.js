import { detectRapidRise, evaluateHysteresisState } from './twist.js';

export const STALE_WINDOW_MS = 36 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export const STATUS_META = {
  normal: { code: 'normal', symbol: '●', label: 'Normal', shortLabel: 'Normal' },
  atentie: { code: 'atentie', symbol: '▲', label: 'Atenție · CA', shortLabel: 'Atenție' },
  inundatie: { code: 'inundatie', symbol: '◆', label: 'Inundație · CI', shortLabel: 'Inundație' },
  pericol: { code: 'pericol', symbol: '■', label: 'Pericol · CP', shortLabel: 'Pericol' },
  stale: { code: 'stale', symbol: '○', label: 'Fără date recente', shortLabel: 'Fără date recente' },
};

function getMeasuredAt(row) {
  return row?.measured_at ?? row?.measuredAt ?? null;
}

function getLevelCm(row) {
  const val = row?.level_cm ?? row?.levelCm;
  if (val === null || val === undefined || val === '') {
    return null;
  }
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function getDischargeM3s(row) {
  const val = row?.discharge_m3s ?? row?.dischargeM3s;
  if (val === null || val === undefined || val === '') {
    return null;
  }
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function isForecastRow(row) {
  return Boolean(row?.is_forecast ?? row?.isForecast);
}

function findPointNearHoursAgo(points, latestMs, targetHours) {
  const minSpanMs = targetHours * 0.75 * HOUR_MS;
  const maxSpanMs = targetHours * 1.5 * HOUR_MS;
  const targetMs = latestMs - targetHours * HOUR_MS;

  let best = null;
  let bestDist = Infinity;

  for (const pt of points) {
    const spanMs = latestMs - pt.tMs;
    if (spanMs < minSpanMs || spanMs > maxSpanMs) {
      continue;
    }
    const dist = Math.abs(pt.tMs - targetMs);
    if (dist < bestDist) {
      bestDist = dist;
      best = pt;
    }
  }
  return best;
}

/**
 * Computes 6h / 12h / 24h deltas strictly within one unit (cm OR m³/s, never mixed per D-006).
 */
export function computeStationTrends(measurements) {
  const observed = (measurements || [])
    .filter((row) => !isForecastRow(row))
    .map((row) => ({
      tMs: Date.parse(getMeasuredAt(row)),
      levelCm: getLevelCm(row),
      dischargeM3s: getDischargeM3s(row),
    }))
    .filter((pt) => Number.isFinite(pt.tMs))
    .sort((a, b) => a.tMs - b.tMs);

  const levelPts = observed
    .filter((pt) => pt.levelCm !== null)
    .map((pt) => ({ tMs: pt.tMs, value: pt.levelCm }));
  const dischargePts = observed
    .filter((pt) => pt.dischargeM3s !== null)
    .map((pt) => ({ tMs: pt.tMs, value: pt.dischargeM3s }));

  const useLevel = levelPts.length > 0;
  const activePts = useLevel ? levelPts : dischargePts;
  const unit = useLevel ? 'cm' : dischargePts.length > 0 ? 'm³/s' : null;

  if (activePts.length < 2) {
    return { unit, delta6h: null, delta12h: null, delta24h: null };
  }

  const latest = activePts[activePts.length - 1];
  const roundVal = (delta) => (useLevel ? Math.round(delta) : Number(delta.toFixed(2)));

  const computeDelta = (hours) => {
    const ref = findPointNearHoursAgo(activePts, latest.tMs, hours);
    if (!ref) {
      return null;
    }
    return roundVal(latest.value - ref.value);
  };

  return {
    unit,
    delta6h: computeDelta(6),
    delta12h: computeDelta(12),
    delta24h: computeDelta(24),
  };
}

export function isTimestampStale(measuredAt, nowMs = Date.now()) {
  if (!measuredAt) {
    return true;
  }
  const ts = Date.parse(measuredAt);
  if (!Number.isFinite(ts)) {
    return true;
  }
  return nowMs - ts > STALE_WINDOW_MS;
}

/**
 * Evaluates full hydrological status for a station using Twist pure functions (D-007).
 */
export function evaluateStationSummary(station, measurements, { nowMs = Date.now() } = {}) {
  const observed = (measurements || [])
    .filter((row) => !isForecastRow(row))
    .map((row) => ({
      measuredAt: getMeasuredAt(row),
      tMs: Date.parse(getMeasuredAt(row)),
      levelCm: getLevelCm(row),
      dischargeM3s: getDischargeM3s(row),
      sourceCode: row?.source_code ?? row?.sourceCode ?? null,
    }))
    .filter((pt) => Number.isFinite(pt.tMs))
    .sort((a, b) => a.tMs - b.tMs);

  const latest = observed.length > 0 ? observed[observed.length - 1] : null;
  const latestLevelRow = [...observed].reverse().find((pt) => pt.levelCm !== null) || null;
  const latestDischargeRow = [...observed].reverse().find((pt) => pt.dischargeM3s !== null) || null;

  const hysteresis = evaluateHysteresisState(observed, {
    caCm: station?.ca_cm ?? station?.caCm ?? null,
    ciCm: station?.ci_cm ?? station?.ciCm ?? null,
    cpCm: station?.cp_cm ?? station?.cpCm ?? null,
    hysteresisDropCm: Number(station?.hysteresis_drop_cm ?? station?.hysteresisDropCm ?? 15),
    hysteresisHoldHours: Number(
      station?.hysteresis_hold_hours ?? station?.hysteresisHoldHours ?? 3
    ),
  });

  const rapidRise = detectRapidRise(observed, {
    windowHours: Number(station?.rapid_rise_window_hours ?? station?.rapidRiseWindowHours ?? 6),
    rateThresholdCmPerHour: Number(
      station?.rapid_rise_cm_per_hour ?? station?.rapidRiseCmPerHour ?? 15
    ),
  });

  const trends = computeStationTrends(measurements);
  const isStale = isTimestampStale(latest?.measuredAt, nowMs);
  const status = isStale ? 'stale' : hysteresis.state;

  return {
    status,
    statusMeta: STATUS_META[status] || STATUS_META.stale,
    isStale,
    latestMeasuredAt: latest ? new Date(latest.tMs).toISOString() : null,
    latestLevelCm: latestLevelRow ? latestLevelRow.levelCm : null,
    latestLevelAt: latestLevelRow ? new Date(latestLevelRow.tMs).toISOString() : null,
    latestDischargeM3s: latestDischargeRow ? latestDischargeRow.dischargeM3s : null,
    latestDischargeAt: latestDischargeRow ? new Date(latestDischargeRow.tMs).toISOString() : null,
    latestSourceCode: latest?.sourceCode || null,
    hysteresis,
    rapidRise,
    trends,
  };
}

function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatShortDate(iso) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) {
    return '';
  }
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${day}.${month}`;
}

/**
 * Pure CSP-safe SVG history chart (zero inline style="..." attributes, CSS classes only).
 */
export function renderStationHistorySvg({ measurements = [], thresholds = {}, days = 30 } = {}) {
  const width = 760;
  const height = 280;
  const padLeft = 56;
  const padRight = 24;
  const padTop = 24;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const observed = measurements
    .filter((row) => !isForecastRow(row))
    .map((row) => ({
      tMs: Date.parse(getMeasuredAt(row)),
      iso: getMeasuredAt(row),
      levelCm: getLevelCm(row),
      dischargeM3s: getDischargeM3s(row),
    }))
    .filter((pt) => Number.isFinite(pt.tMs))
    .sort((a, b) => a.tMs - b.tMs);

  const levelPts = observed
    .filter((pt) => pt.levelCm !== null)
    .map((pt) => ({ tMs: pt.tMs, iso: pt.iso, value: pt.levelCm }));
  const dischargePts = observed
    .filter((pt) => pt.dischargeM3s !== null)
    .map((pt) => ({ tMs: pt.tMs, iso: pt.iso, value: pt.dischargeM3s }));

  const useLevel = levelPts.length > 0;
  const pts = useLevel ? levelPts : dischargePts;
  const unitLabel = useLevel ? 'cm' : 'm³/s';

  if (pts.length === 0) {
    return `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Grafic fără date disponibile">
      <rect class="chart-bg" x="0" y="0" width="${width}" height="${height}" rx="8"></rect>
      <text class="chart-empty-text" x="${width / 2}" y="${height / 2}" text-anchor="middle">Nu există citiri în intervalul selectat (${escapeXml(days)} zile).</text>
    </svg>`;
  }

  const caCm = thresholds?.caCm ?? thresholds?.ca_cm ?? null;
  const ciCm = thresholds?.ciCm ?? thresholds?.ci_cm ?? null;
  const cpCm = thresholds?.cpCm ?? thresholds?.cp_cm ?? null;

  const yValues = pts.map((p) => p.value);
  if (useLevel) {
    if (caCm !== null) yValues.push(caCm);
    if (ciCm !== null) yValues.push(ciCm);
    if (cpCm !== null) yValues.push(cpCm);
  }

  let minY = Math.min(...yValues);
  let maxY = Math.max(...yValues);
  if (minY === maxY) {
    minY -= 1;
    maxY += 1;
  } else {
    const pad = (maxY - minY) * 0.12;
    minY = useLevel ? Math.floor(minY - pad) : Math.max(0, minY - pad);
    maxY = useLevel ? Math.ceil(maxY + pad) : maxY + pad;
  }

  const minT = pts[0].tMs;
  const maxT = pts[pts.length - 1].tMs;
  const spanT = Math.max(1, maxT - minT);

  const scaleX = (tMs) =>
    pts.length === 1 ? padLeft + plotW / 2 : padLeft + ((tMs - minT) / spanT) * plotW;
  const scaleY = (val) => padTop + (1 - (val - minY) / (maxY - minY)) * plotH;

  const gridLines = [];
  const yTicks = 4;
  for (let i = 0; i <= yTicks; i += 1) {
    const val = minY + ((maxY - minY) * i) / yTicks;
    const y = scaleY(val).toFixed(1);
    const label = useLevel ? `${Math.round(val)}` : val.toFixed(1);
    gridLines.push(
      `<line class="chart-grid-line" x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}"></line>`,
      `<text class="chart-axis-label" x="${padLeft - 8}" y="${(Number(y) + 4).toFixed(1)}" text-anchor="end">${escapeXml(label)}</text>`
    );
  }

  const thresholdMarkup = [];
  if (useLevel) {
    const defs = [
      { key: 'ca', label: 'CA', val: caCm },
      { key: 'ci', label: 'CI', val: ciCm },
      { key: 'cp', label: 'CP', val: cpCm },
    ];
    for (const def of defs) {
      if (def.val === null || def.val === undefined) {
        continue;
      }
      const y = scaleY(def.val).toFixed(1);
      thresholdMarkup.push(
        `<line class="chart-threshold chart-threshold--${def.key}" x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}"></line>`,
        `<text class="chart-threshold-label chart-threshold-label--${def.key}" x="${width - padRight - 4}" y="${(Number(y) - 5).toFixed(1)}" text-anchor="end">${escapeXml(`${def.label} ${def.val} cm`)}</text>`
      );
    }
  }

  const polyPoints = pts
    .map((p) => `${scaleX(p.tMs).toFixed(1)},${scaleY(p.value).toFixed(1)}`)
    .join(' ');

  const circles = pts
    .map((p) => {
      const cx = scaleX(p.tMs).toFixed(1);
      const cy = scaleY(p.value).toFixed(1);
      const valText = useLevel ? `${p.value} cm` : `${p.value.toFixed(2)} m³/s`;
      return `<circle class="chart-point" cx="${cx}" cy="${cy}" r="3.5"><title>${escapeXml(`${formatShortDate(p.iso)}: ${valText}`)}</title></circle>`;
    })
    .join('');

  const xLabels = [];
  const labelIndices =
    pts.length <= 2
      ? pts.map((_, idx) => idx)
      : [0, Math.floor((pts.length - 1) / 2), pts.length - 1];
  for (const idx of [...new Set(labelIndices)]) {
    const pt = pts[idx];
    xLabels.push(
      `<text class="chart-axis-label" x="${scaleX(pt.tMs).toFixed(1)}" y="${height - 14}" text-anchor="middle">${escapeXml(formatShortDate(pt.iso))}</text>`
    );
  }

  return `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(`Evoluție istorică pe ${days} zile (${unitLabel})`)}">
    <rect class="chart-bg" x="0" y="0" width="${width}" height="${height}" rx="8"></rect>
    ${gridLines.join('\n    ')}
    <text class="chart-unit-label" x="${padLeft}" y="15">${escapeXml(`Unitate: ${unitLabel} · Fereastră ${days} zile`)}</text>
    ${thresholdMarkup.join('\n    ')}
    ${pts.length > 1 ? `<polyline class="chart-line" points="${polyPoints}"></polyline>` : ''}
    ${circles}
    ${xLabels.join('\n    ')}
  </svg>`;
}
