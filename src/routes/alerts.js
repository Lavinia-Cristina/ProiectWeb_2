import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { maskDestination } from '../alerts/notifier.js';

const ALLOWED_CHANNELS = new Set(['email', 'telegram']);
const ALLOWED_SEVERITIES = new Set(['atentie', 'inundatie', 'pericol', 'rapid_rise']);

async function resolveCurrentUserId(pool, username) {
  const { rows } = await pool.query('SELECT id FROM users WHERE username = $1 LIMIT 1', [
    username,
  ]);
  return rows[0]?.id ?? null;
}

export function createAlertsRouter({ pool, notifier }) {
  const router = Router();

  router.get('/subscriptions', requireAuth, async (req, res) => {
    const userId = await resolveCurrentUserId(pool, req.user.username);
    if (!userId) {
      return res.status(401).json({ error: 'Autentificare necesară.' });
    }

    const { rows } = await pool.query(
      `SELECT
         sub.id,
         sub.channel,
         sub.destination,
         sub.min_severity,
         sub.is_active,
         sub.created_at,
         s.slug AS station_slug,
         s.name AS station_name,
         l.slug AS locality_slug,
         l.name AS locality_name
       FROM subscriptions sub
       LEFT JOIN stations s ON s.id = sub.station_id
       LEFT JOIN localities l ON l.id = sub.locality_id
       WHERE sub.user_id = $1
       ORDER BY sub.created_at DESC, sub.id DESC`,
      [userId]
    );

    const subscriptions = rows.map((row) => ({
      id: row.id,
      station_slug: row.station_slug,
      station_name: row.station_name,
      locality_slug: row.locality_slug,
      locality_name: row.locality_name,
      channel: row.channel,
      masked_destination: maskDestination(row.channel, row.destination),
      min_severity: row.min_severity,
      is_active: row.is_active,
      created_at: row.created_at,
    }));

    return res.status(200).json({
      subscriptions,
      channels_configured: {
        email: Boolean(notifier?.isChannelConfigured('email')),
        telegram: Boolean(notifier?.isChannelConfigured('telegram')),
      },
    });
  });

  router.post('/subscriptions', requireAuth, async (req, res) => {
    const userId = await resolveCurrentUserId(pool, req.user.username);
    if (!userId) {
      return res.status(401).json({ error: 'Autentificare necesară.' });
    }

    const stationSlug =
      typeof req.body?.station_slug === 'string' ? req.body.station_slug.trim() : '';
    const localitySlug =
      typeof req.body?.locality_slug === 'string' ? req.body.locality_slug.trim() : '';
    const channel = typeof req.body?.channel === 'string' ? req.body.channel.trim() : '';
    const destination =
      typeof req.body?.destination === 'string' ? req.body.destination.trim() : '';
    const minSeverity =
      typeof req.body?.min_severity === 'string' ? req.body.min_severity.trim() : 'atentie';

    if (!stationSlug && !localitySlug) {
      return res
        .status(400)
        .json({ error: 'Selectează cel puțin o stație hidrometrică sau o localitate.' });
    }
    if (!ALLOWED_CHANNELS.has(channel)) {
      return res.status(400).json({ error: 'Canal invalid. Alege email sau telegram.' });
    }
    if (!ALLOWED_SEVERITIES.has(minSeverity)) {
      return res.status(400).json({ error: 'Prag minim de alertă invalid.' });
    }
    if (!destination || destination.length > 160) {
      return res.status(400).json({ error: 'Destinația notificării este obligatorie.' });
    }
    if (channel === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination)) {
      return res.status(400).json({ error: 'Adresa de email introdusă nu este validă.' });
    }
    if (channel === 'telegram' && !/^-?\d{5,20}$/.test(destination)) {
      return res
        .status(400)
        .json({ error: 'Telegram chat_id trebuie să fie un identificator numeric valid.' });
    }

    let stationId = null;
    if (stationSlug) {
      const st = await pool.query('SELECT id FROM stations WHERE slug = $1 AND is_active = TRUE', [
        stationSlug,
      ]);
      if (st.rowCount === 0) {
        return res.status(400).json({ error: 'Stația selectată nu există.' });
      }
      stationId = st.rows[0].id;
    }

    let localityId = null;
    if (localitySlug) {
      const loc = await pool.query('SELECT id FROM localities WHERE slug = $1', [localitySlug]);
      if (loc.rowCount === 0) {
        return res.status(400).json({ error: 'Localitatea selectată nu există.' });
      }
      localityId = loc.rows[0].id;
    }

    const { rows } = await pool.query(
      `INSERT INTO subscriptions (user_id, station_id, locality_id, channel, destination, min_severity)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, channel, min_severity, is_active, created_at`,
      [userId, stationId, localityId, channel, destination, minSeverity]
    );

    const created = rows[0];
    return res.status(201).json({
      subscription: {
        id: created.id,
        station_slug: stationSlug || null,
        locality_slug: localitySlug || null,
        channel: created.channel,
        masked_destination: maskDestination(created.channel, destination),
        min_severity: created.min_severity,
        is_active: created.is_active,
        created_at: created.created_at,
      },
    });
  });

  router.delete('/subscriptions/:id', requireAuth, async (req, res) => {
    const userId = await resolveCurrentUserId(pool, req.user.username);
    if (!userId) {
      return res.status(401).json({ error: 'Autentificare necesară.' });
    }

    const subId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(subId) || subId <= 0) {
      return res.status(400).json({ error: 'ID abonament invalid.' });
    }

    const deleted = await pool.query(
      'DELETE FROM subscriptions WHERE id = $1 AND user_id = $2 RETURNING id',
      [subId, userId]
    );
    if (deleted.rowCount === 0) {
      return res.status(404).json({ error: 'Abonamentul nu a fost găsit.' });
    }
    return res.status(200).json({ ok: true, id: subId });
  });

  router.post('/subscriptions/:id/test', requireAuth, async (req, res) => {
    const userId = await resolveCurrentUserId(pool, req.user.username);
    if (!userId) {
      return res.status(401).json({ error: 'Autentificare necesară.' });
    }

    const subId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(subId) || subId <= 0) {
      return res.status(400).json({ error: 'ID abonament invalid.' });
    }

    const { rows } = await pool.query(
      `SELECT
         sub.id, sub.channel, sub.destination, sub.min_severity,
         s.name AS station_name, l.name AS locality_name
       FROM subscriptions sub
       LEFT JOIN stations s ON s.id = sub.station_id
       LEFT JOIN localities l ON l.id = sub.locality_id
       WHERE sub.id = $1 AND sub.user_id = $2`,
      [subId, userId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Abonamentul nu a fost găsit.' });
    }

    const sub = rows[0];
    if (!notifier || !notifier.isChannelConfigured(sub.channel)) {
      return res.status(503).json({
        error: `Canalul ${sub.channel} nu este configurat pe server.`,
      });
    }

    const targetLabel = sub.locality_name || sub.station_name || 'Râul Cibin';
    const result = await notifier.send({
      channel: sub.channel,
      destination: sub.destination,
      subject: `P36 · Test alertă hidrologică (${targetLabel})`,
      text:
        `Aceasta este o notificare de test P36 · Râul Cibin · Sibiu pentru ${targetLabel} ` +
        `(prag minim configurat: ${sub.min_severity}). Canalul ${sub.channel} funcționează corect.`,
    });

    if (!result.ok) {
      return res.status(result.configured === false ? 503 : 502).json({
        ok: false,
        error: result.error || 'Trimiterea notificării de test a eșuat.',
      });
    }

    return res.status(200).json({
      ok: true,
      channel: sub.channel,
      provider: result.provider,
      masked_destination: maskDestination(sub.channel, sub.destination),
    });
  });

  router.get('/alerts', requireAuth, async (req, res) => {
    const userId = await resolveCurrentUserId(pool, req.user.username);
    if (!userId) {
      return res.status(401).json({ error: 'Autentificare necesară.' });
    }

    const { rows } = await pool.query(
      `SELECT
         a.id,
         a.alert_type,
         a.severity,
         a.dedup_key,
         a.explanation,
         a.estimated_arrival_at,
         a.delivery_status,
         a.sent_at,
         a.created_at,
         s.slug AS station_slug,
         s.name AS station_name,
         l.slug AS locality_slug,
         l.name AS locality_name,
         sub.channel
       FROM alerts a
       JOIN subscriptions sub ON sub.id = a.subscription_id
       JOIN stations s ON s.id = a.station_id
       LEFT JOIN localities l ON l.id = a.locality_id
       WHERE sub.user_id = $1
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT 50`,
      [userId]
    );

    return res.status(200).json({ alerts: rows });
  });

  return router;
}
