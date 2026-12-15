import crypto from 'node:crypto';
import { Router } from 'express';
import { ALLOWED_SCHEDULED_SOURCES, runIngestion } from '../ingest/runner.js';
import {
  getDataQuality,
  getLocalityDetail,
  getStationDetail,
  listLocalities,
  listStationsWithLatest,
  listWarnings,
} from '../db/queries.js';

function sha256Digest(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

function verifyCronSecret(provided, expected) {
  if (typeof provided !== 'string' || !provided || typeof expected !== 'string' || !expected) {
    return false;
  }
  return crypto.timingSafeEqual(sha256Digest(provided), sha256Digest(expected));
}

function extractCronToken(req) {
  const authHeader = req.get('authorization');
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cronHeader = req.get('x-cron-secret');
  if (typeof cronHeader === 'string' && cronHeader.trim()) {
    return cronHeader.trim();
  }
  return '';
}

function validateIngestBody(body) {
  if (body === undefined || body === null) {
    return { valid: true, options: {} };
  }
  if (typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, error: 'Payload JSON invalid.' };
  }

  const options = {};

  if (body.sources !== undefined) {
    if (
      !Array.isArray(body.sources) ||
      body.sources.length === 0 ||
      !body.sources.every(
        (s) => typeof s === 'string' && ALLOWED_SCHEDULED_SOURCES.includes(s)
      )
    ) {
      return {
        valid: false,
        error: `Parametrul sources acceptă doar: ${ALLOWED_SCHEDULED_SOURCES.join(', ')}.`,
      };
    }
    options.sources = body.sources;
  }

  if (body.pastDays !== undefined) {
    if (!Number.isInteger(body.pastDays) || body.pastDays < 1 || body.pastDays > 92) {
      return { valid: false, error: 'pastDays trebuie să fie un întreg între 1 și 92.' };
    }
    options.pastDays = body.pastDays;
  }

  if (body.forecastDays !== undefined) {
    if (!Number.isInteger(body.forecastDays) || body.forecastDays < 0 || body.forecastDays > 16) {
      return { valid: false, error: 'forecastDays trebuie să fie un întreg între 0 și 16.' };
    }
    options.forecastDays = body.forecastDays;
  }

  return { valid: true, options };
}

export function createDomainRouter({ pool, config, ingestRunner = runIngestion, notifier = null }) {
  const router = Router();

  router.post('/internal/ingest', async (req, res) => {
    if (!config.cronSecret) {
      return res.status(503).json({ error: 'Ingestia programată nu este configurată.' });
    }

    const token = extractCronToken(req);
    if (!verifyCronSecret(token, config.cronSecret)) {
      return res.status(401).json({ error: 'Neautorizat.' });
    }

    const validation = validateIngestBody(req.body);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    const summary = await ingestRunner(pool, {
      ...validation.options,
      notifier,
      evaluateAlerts: Boolean(notifier),
    });
    const statusCode = summary.allFailed ? 502 : 200;
    return res.status(statusCode).json(summary);
  });

  router.get('/stations', async (_req, res) => {
    const nowMs = Date.now();
    const stations = await listStationsWithLatest(pool, { nowMs });
    return res.status(200).json({
      stations,
      generated_at: new Date(nowMs).toISOString(),
    });
  });

  router.get('/stations/:slug', async (req, res) => {
    const requestedDays = Number.parseInt(String(req.query.days || '30'), 10);
    const days = requestedDays === 7 || requestedDays === 30 || requestedDays === 90 ? requestedDays : 30;
    const detail = await getStationDetail(pool, req.params.slug, { days });
    if (!detail) {
      return res.status(404).json({ error: 'Stația solicitată nu a fost găsită.' });
    }
    return res.status(200).json(detail);
  });

  router.get('/localities', async (_req, res) => {
    const nowMs = Date.now();
    const localities = await listLocalities(pool, { nowMs });
    return res.status(200).json({
      localities,
      generated_at: new Date(nowMs).toISOString(),
    });
  });

  router.get('/localities/:slug', async (req, res) => {
    const detail = await getLocalityDetail(pool, req.params.slug);
    if (!detail) {
      return res.status(404).json({ error: 'Localitatea solicitată nu a fost găsită.' });
    }
    return res.status(200).json(detail);
  });

  router.get('/warnings', async (req, res) => {
    const activeOnly = String(req.query.active || '').toLowerCase() === 'true';
    const nowMs = Date.now();
    const warnings = await listWarnings(pool, { activeOnly, nowMs });
    return res.status(200).json({
      warnings,
      generated_at: new Date(nowMs).toISOString(),
    });
  });

  router.get('/data-quality', async (_req, res) => {
    const payload = await getDataQuality(pool);
    return res.status(200).json(payload);
  });

  return router;
}
