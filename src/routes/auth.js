import { Router } from 'express';
import { verifyPassword } from '../auth/password.js';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  signSessionToken,
} from '../auth/session.js';
import {
  checkLoginRateLimit,
  rateLimitKey,
  recordLoginFailure,
  resetLoginRateLimit,
} from '../auth/rateLimit.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export function createAuthRouter({ pool, config, rateLimitOptions = {} }) {
  const router = Router();

  router.post('/auth/login', async (req, res) => {
    const key = rateLimitKey(req.ip);
    const status = await checkLoginRateLimit(pool, key, rateLimitOptions);

    if (status.blocked) {
      res.set('Retry-After', String(status.retryAfterSeconds));
      return res
        .status(429)
        .json({ error: 'Prea multe încercări eșuate. Încearcă din nou mai târziu.' });
    }

    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!rawUsername || !password) {
      await recordLoginFailure(pool, key, rateLimitOptions);
      return res.status(401).json({ error: 'Date de autentificare invalide.' });
    }

    const username = rawUsername.toLowerCase();
    const { rows } = await pool.query(
      'SELECT username, password_hash, role FROM users WHERE username = $1',
      [username]
    );

    const user = rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      await recordLoginFailure(pool, key, rateLimitOptions);
      return res.status(401).json({ error: 'Date de autentificare invalide.' });
    }

    await resetLoginRateLimit(pool, key);

    const token = signSessionToken(
      { username: user.username, role: user.role },
      config.sessionSecret
    );
    res.set('Set-Cookie', buildSessionCookie(token, { isProduction: config.isProduction }));
    return res.status(200).json({ username: user.username, role: user.role });
  });

  router.post('/auth/logout', (_req, res) => {
    res.set('Set-Cookie', buildClearSessionCookie({ isProduction: config.isProduction }));
    return res.status(200).json({ ok: true });
  });

  router.get('/me', requireAuth, (req, res) => {
    return res.status(200).json({
      username: req.user.username,
      role: req.user.role,
    });
  });

  router.get('/admin/ping', requireRole('admin'), (req, res) => {
    return res.status(200).json({ ok: true, role: req.user.role });
  });

  return router;
}
