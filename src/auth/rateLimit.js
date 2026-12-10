export const DEFAULT_MAX_ATTEMPTS = 5;
export const DEFAULT_WINDOW_SECONDS = 15 * 60;

export function rateLimitKey(ip) {
  const cleanIp = typeof ip === 'string' && ip.trim() !== '' ? ip.trim() : 'unknown';
  return `ip:${cleanIp}`;
}

export async function checkLoginRateLimit(
  pool,
  key,
  { maxAttempts = DEFAULT_MAX_ATTEMPTS } = {}
) {
  const { rows } = await pool.query(
    'SELECT attempts, window_expires_at FROM login_rate_limits WHERE key = $1',
    [key]
  );

  if (rows.length === 0) {
    return { blocked: false, retryAfterSeconds: 0 };
  }

  const { attempts, window_expires_at: expiresAt } = rows[0];
  const remainingMs = new Date(expiresAt).getTime() - Date.now();
  if (remainingMs <= 0) {
    return { blocked: false, retryAfterSeconds: 0 };
  }

  if (attempts >= maxAttempts) {
    return {
      blocked: true,
      retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
    };
  }

  return { blocked: false, retryAfterSeconds: 0 };
}

export async function recordLoginFailure(
  pool,
  key,
  { windowSeconds = DEFAULT_WINDOW_SECONDS } = {}
) {
  const { rows } = await pool.query(
    `INSERT INTO login_rate_limits (key, attempts, window_expires_at)
     VALUES ($1, 1, NOW() + ($2 * INTERVAL '1 second'))
     ON CONFLICT (key) DO UPDATE SET
       attempts = CASE
         WHEN login_rate_limits.window_expires_at <= NOW() THEN 1
         ELSE login_rate_limits.attempts + 1
       END,
       window_expires_at = CASE
         WHEN login_rate_limits.window_expires_at <= NOW() THEN NOW() + ($2 * INTERVAL '1 second')
         ELSE login_rate_limits.window_expires_at
       END
     RETURNING attempts, window_expires_at`,
    [key, windowSeconds]
  );
  return rows[0];
}

export async function resetLoginRateLimit(pool, key) {
  await pool.query('DELETE FROM login_rate_limits WHERE key = $1', [key]);
}
