import { computeDownstreamPropagation } from '../domain/twist.js';
import { evaluateStationSummary } from '../domain/stationMetrics.js';
import { buildAlertDedupKey } from './notifier.js';

const SEVERITY_RANK = {
  normal: 0,
  atentie: 1,
  inundatie: 2,
  pericol: 3,
};

function selectTriggeredThreshold(station, state) {
  if (state === 'pericol') return station.cp_cm;
  if (state === 'inundatie') return station.ci_cm;
  if (state === 'atentie') return station.ca_cm;
  return null;
}

function buildStationExplanation({ station, summary, alertType }) {
  if (alertType === 'rapid_rise') {
    return (
      `Ai primit alerta pentru ${station.name} (râul ${station.river_name}) deoarece s-a detectat ` +
      `creștere rapidă: +${summary.rapidRise.maxRiseCm} cm (${summary.rapidRise.maxRateCmPerHour} cm/h) ` +
      `în ultimele ${station.rapid_rise_window_hours} ore.`
    );
  }
  const threshold = selectTriggeredThreshold(station, summary.status);
  const thresholdTxt = threshold !== null ? ` (prag ${threshold} cm)` : '';
  const hysteresisTxt = summary.hysteresis.hysteresisActive
    ? ` Histereza menține alerta până când nivelul scade stabil sub ${summary.hysteresis.exitThresholdCm} cm timp de ${station.hysteresis_hold_hours} ore.`
    : '';
  return (
    `Ai primit alerta pentru ${station.name} (râul ${station.river_name}) deoarece cota a atins ` +
    `${summary.latestLevelCm} cm${thresholdTxt} — stare ${summary.statusMeta.label}.${hysteresisTxt}`
  );
}

/**
 * Evaluates all active stations via Twist rules, creates deduplicated alerts (UNIQUE dedup_key),
 * and dispatches notifications for newly created alerts only.
 */
export async function evaluateAndDispatchAlerts(
  pool,
  { notifier = null, now = new Date() } = {}
) {
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);

  const [{ rows: stations }, { rows: localities }, { rows: subscriptions }] = await Promise.all([
    pool.query('SELECT * FROM stations WHERE is_active = TRUE ORDER BY id ASC'),
    pool.query('SELECT * FROM localities ORDER BY id ASC'),
    pool.query('SELECT * FROM subscriptions WHERE is_active = TRUE ORDER BY id ASC'),
  ]);

  const stationById = new Map(stations.map((s) => [String(s.id), s]));
  const localityById = new Map(localities.map((l) => [String(l.id), l]));

  const summaryByStationId = new Map();
  for (const station of stations) {
    const { rows: measurements } = await pool.query(
      `SELECT measured_at, source_code, level_cm, discharge_m3s, is_forecast
       FROM measurements
       WHERE station_id = $1 AND is_forecast = FALSE
       ORDER BY measured_at DESC
       LIMIT 120`,
      [station.id]
    );
    summaryByStationId.set(
      String(station.id),
      evaluateStationSummary(station, measurements, { nowMs })
    );
  }

  let alertsCreated = 0;
  let alertsSent = 0;
  let alertsSuppressed = 0;
  let alertsFailed = 0;

  for (const sub of subscriptions) {
    const locality = sub.locality_id ? localityById.get(String(sub.locality_id)) : null;
    const targetStationId = sub.station_id
      ? String(sub.station_id)
      : locality
        ? String(locality.reference_station_id)
        : null;
    if (!targetStationId) {
      continue;
    }

    const station = stationById.get(targetStationId);
    const summary = summaryByStationId.get(targetStationId);
    if (!station || !summary || summary.isStale || summary.latestLevelCm === null) {
      continue;
    }

    const candidates = [];
    const currentRank = SEVERITY_RANK[summary.status] || 0;
    const minRank = SEVERITY_RANK[sub.min_severity] || 1;

    if (sub.min_severity !== 'rapid_rise' && currentRank >= minRank && currentRank > 0) {
      let alertType = locality ? 'downstream_propagation' : 'threshold_enter';
      if (!locality && currentRank >= 2) {
        alertType = 'threshold_escalate';
      }

      let explanation;
      let estimatedArrivalAt = null;
      if (locality) {
        const prop = computeDownstreamPropagation({
          upstreamStationName: station.name,
          localityName: locality.name,
          riverName: station.river_name,
          state: summary.status,
          levelCm: summary.latestLevelCm,
          thresholdCm: selectTriggeredThreshold(station, summary.status),
          measuredAt: summary.latestLevelAt || summary.latestMeasuredAt,
          propagationDelayMinutes: locality.propagation_delay_minutes,
        });
        explanation = prop.explanation;
        estimatedArrivalAt = prop.estimatedArrivalAt;
      } else {
        explanation = buildStationExplanation({ station, summary, alertType });
      }

      candidates.push({
        alertType,
        severity: summary.status,
        explanation,
        estimatedArrivalAt,
        measuredAt: summary.latestLevelAt || summary.latestMeasuredAt,
      });
    }

    if (summary.rapidRise.rapidRise) {
      candidates.push({
        alertType: 'rapid_rise',
        severity: currentRank > 0 ? summary.status : 'atentie',
        explanation: buildStationExplanation({ station, summary, alertType: 'rapid_rise' }),
        estimatedArrivalAt: null,
        measuredAt: summary.latestLevelAt || summary.latestMeasuredAt,
      });
    }

    for (const candidate of candidates) {
      const dedupKey = buildAlertDedupKey({
        subscriptionId: sub.id,
        stationSlug: station.slug,
        alertType: candidate.alertType,
        severity: candidate.severity,
        measuredAt: candidate.measuredAt,
      });

      const inserted = await pool.query(
        `INSERT INTO alerts (
           station_id, locality_id, subscription_id, alert_type, severity,
           dedup_key, explanation, estimated_arrival_at, delivery_status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
         ON CONFLICT (dedup_key) DO NOTHING
         RETURNING id`,
        [
          station.id,
          locality ? locality.id : null,
          sub.id,
          candidate.alertType,
          candidate.severity,
          dedupKey,
          candidate.explanation,
          candidate.estimatedArrivalAt,
        ]
      );

      if (inserted.rowCount !== 1) {
        continue;
      }

      alertsCreated += 1;
      const alertId = inserted.rows[0].id;

      if (!notifier || !notifier.isChannelConfigured(sub.channel)) {
        await pool.query("UPDATE alerts SET delivery_status = 'suppressed' WHERE id = $1", [
          alertId,
        ]);
        alertsSuppressed += 1;
        continue;
      }

      const subject = `P36 Alertă hidrologică (${candidate.severity.toUpperCase()}) — ${locality ? locality.name : station.name}`;
      const delivery = await notifier.send({
        channel: sub.channel,
        destination: sub.destination,
        subject,
        text: candidate.explanation,
      });

      if (delivery.ok) {
        await pool.query(
          "UPDATE alerts SET delivery_status = 'sent', sent_at = NOW() WHERE id = $1",
          [alertId]
        );
        alertsSent += 1;
      } else {
        await pool.query(
          'UPDATE alerts SET delivery_status = $1 WHERE id = $2',
          [delivery.configured === false ? 'suppressed' : 'failed', alertId]
        );
        if (delivery.configured === false) {
          alertsSuppressed += 1;
        } else {
          alertsFailed += 1;
        }
      }
    }
  }

  return {
    evaluatedStations: stations.length,
    alertsCreated,
    alertsSent,
    alertsSuppressed,
    alertsFailed,
    evaluatedAt: new Date(nowMs).toISOString(),
  };
}
