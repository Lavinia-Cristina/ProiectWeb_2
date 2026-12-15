import { Router } from 'express';
import { requireRole } from '../middleware/auth.js';
import { runIngestion } from '../ingest/runner.js';
import { evaluateAndDispatchAlerts } from '../alerts/evaluator.js';

function parseNullableInt(value, fieldName) {
  if (value === undefined) {
    return { present: false, value: undefined };
  }
  if (value === null || value === '') {
    return { present: true, value: null };
  }
  const num = Number(value);
  if (!Number.isInteger(num)) {
    throw new Error(`${fieldName} trebuie să fie un număr întreg sau gol.`);
  }
  return { present: true, value: num };
}

export function createAdminRouter({ pool, ingestRunner = runIngestion, notifier = null }) {
  const router = Router();
  const adminOnly = requireRole('admin');

  router.patch('/admin/stations/:slug', adminOnly, async (req, res) => {
    const { rows: existingRows } = await pool.query(
      'SELECT * FROM stations WHERE slug = $1 LIMIT 1',
      [req.params.slug]
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Stația nu a fost găsită.' });
    }
    const current = existingRows[0];

    let caCm;
    let ciCm;
    let cpCm;
    let hysteresisDropCm;
    let hysteresisHoldHours;
    let rapidRiseCmPerHour;
    let rapidRiseWindowHours;

    try {
      const pCa = parseNullableInt(req.body?.ca_cm, 'ca_cm');
      const pCi = parseNullableInt(req.body?.ci_cm, 'ci_cm');
      const pCp = parseNullableInt(req.body?.cp_cm, 'cp_cm');
      caCm = pCa.present ? pCa.value : current.ca_cm;
      ciCm = pCi.present ? pCi.value : current.ci_cm;
      cpCm = pCp.present ? pCp.value : current.cp_cm;

      if (caCm !== null && ciCm !== null && caCm >= ciCm) {
        return res.status(400).json({ error: 'Pragurile trebuie să respecte CA < CI.' });
      }
      if (ciCm !== null && cpCm !== null && ciCm >= cpCm) {
        return res.status(400).json({ error: 'Pragurile trebuie să respecte CI < CP.' });
      }
      if (caCm !== null && cpCm !== null && caCm >= cpCm) {
        return res.status(400).json({ error: 'Pragurile trebuie să respecte CA < CP.' });
      }

      const pDrop = parseNullableInt(req.body?.hysteresis_drop_cm, 'hysteresis_drop_cm');
      hysteresisDropCm = pDrop.present ? pDrop.value : current.hysteresis_drop_cm;
      if (hysteresisDropCm === null || hysteresisDropCm < 0) {
        return res.status(400).json({ error: 'hysteresis_drop_cm trebuie să fie >= 0.' });
      }

      const pHold = parseNullableInt(req.body?.hysteresis_hold_hours, 'hysteresis_hold_hours');
      hysteresisHoldHours = pHold.present ? pHold.value : current.hysteresis_hold_hours;
      if (hysteresisHoldHours === null || hysteresisHoldHours < 0) {
        return res.status(400).json({ error: 'hysteresis_hold_hours trebuie să fie >= 0.' });
      }

      if (req.body?.rapid_rise_cm_per_hour !== undefined) {
        const rate = Number(req.body.rapid_rise_cm_per_hour);
        if (!Number.isFinite(rate) || rate <= 0) {
          return res.status(400).json({ error: 'rapid_rise_cm_per_hour trebuie să fie > 0.' });
        }
        rapidRiseCmPerHour = rate;
      } else {
        rapidRiseCmPerHour = Number(current.rapid_rise_cm_per_hour);
      }

      const pWin = parseNullableInt(req.body?.rapid_rise_window_hours, 'rapid_rise_window_hours');
      rapidRiseWindowHours = pWin.present ? pWin.value : current.rapid_rise_window_hours;
      if (rapidRiseWindowHours === null || rapidRiseWindowHours <= 0) {
        return res.status(400).json({ error: 'rapid_rise_window_hours trebuie să fie > 0.' });
      }
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }

    const { rows } = await pool.query(
      `UPDATE stations
       SET ca_cm = $1,
           ci_cm = $2,
           cp_cm = $3,
           hysteresis_drop_cm = $4,
           hysteresis_hold_hours = $5,
           rapid_rise_cm_per_hour = $6,
           rapid_rise_window_hours = $7,
           updated_at = NOW()
       WHERE slug = $8
       RETURNING id, slug, name, ca_cm, ci_cm, cp_cm,
                 hysteresis_drop_cm, hysteresis_hold_hours,
                 rapid_rise_cm_per_hour, rapid_rise_window_hours`,
      [
        caCm,
        ciCm,
        cpCm,
        hysteresisDropCm,
        hysteresisHoldHours,
        rapidRiseCmPerHour,
        rapidRiseWindowHours,
        req.params.slug,
      ]
    );

    const updated = rows[0];
    return res.status(200).json({
      station: {
        ...updated,
        rapid_rise_cm_per_hour: Number(updated.rapid_rise_cm_per_hour),
      },
    });
  });

  router.patch('/admin/localities/:slug', adminOnly, async (req, res) => {
    const { rows: existingRows } = await pool.query(
      'SELECT * FROM localities WHERE slug = $1 LIMIT 1',
      [req.params.slug]
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Localitatea nu a fost găsită.' });
    }
    const current = existingRows[0];

    let delayMinutes = current.propagation_delay_minutes;
    if (req.body?.propagation_delay_minutes !== undefined) {
      const parsed = Number(req.body.propagation_delay_minutes);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 1440) {
        return res
          .status(400)
          .json({ error: 'propagation_delay_minutes trebuie să fie un întreg între 0 și 1440.' });
      }
      delayMinutes = parsed;
    }

    const summary =
      typeof req.body?.plain_language_summary === 'string'
        ? req.body.plain_language_summary.trim()
        : current.plain_language_summary;

    const { rows } = await pool.query(
      `UPDATE localities
       SET propagation_delay_minutes = $1,
           plain_language_summary = $2
       WHERE slug = $3
       RETURNING id, slug, name, propagation_delay_minutes, plain_language_summary`,
      [delayMinutes, summary, req.params.slug]
    );

    return res.status(200).json({ locality: rows[0] });
  });

  router.post('/admin/ingest', adminOnly, async (req, res) => {
    const pastDays = Number.isInteger(req.body?.pastDays) ? req.body.pastDays : 30;
    const forecastDays = Number.isInteger(req.body?.forecastDays) ? req.body.forecastDays : 7;
    if (pastDays < 1 || pastDays > 92 || forecastDays < 0 || forecastDays > 16) {
      return res.status(400).json({ error: 'Parametri pastDays / forecastDays invalizi.' });
    }

    const summary = await ingestRunner(pool, {
      pastDays,
      forecastDays,
      notifier,
      evaluateAlerts: Boolean(notifier),
    });
    return res.status(summary.allFailed ? 502 : 200).json(summary);
  });

  router.post('/admin/alerts/evaluate', adminOnly, async (_req, res) => {
    const summary = await evaluateAndDispatchAlerts(pool, { notifier });
    return res.status(200).json(summary);
  });

  return router;
}
