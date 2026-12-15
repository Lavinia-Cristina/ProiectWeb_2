const DOUBLE_PROTOCOL_RE = /^https?:\/\/\s*https?:\/\//i;
const EMBEDDED_SCHEME_RE = /:\/\/[^/]*:\/\//;

export function normalizeBaseUrl(rawValue, { isProduction = false } = {}) {
  if (typeof rawValue !== 'string' || rawValue.trim() === '') {
    throw new Error('BASE_URL must be a non-empty URL');
  }

  const trimmed = rawValue.trim();
  if (DOUBLE_PROTOCOL_RE.test(trimmed) || EMBEDDED_SCHEME_RE.test(trimmed)) {
    throw new Error('BASE_URL must not contain duplicate protocols');
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('BASE_URL must be a valid absolute URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('BASE_URL must use http:// or https://');
  }

  if (!parsed.hostname || parsed.hostname === 'http' || parsed.hostname === 'https') {
    throw new Error('BASE_URL must have a valid hostname');
  }

  if (isProduction && parsed.protocol !== 'https:') {
    throw new Error('BASE_URL must use https:// in production');
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${cleanPath}`;
}

export function loadConfig(env = process.env) {
  const nodeEnv = (env.NODE_ENV || 'development').trim();
  const isProduction = nodeEnv === 'production';

  const rawPort = env.PORT === undefined || env.PORT === '' ? '3000' : String(env.PORT).trim();
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }

  const databaseUrl = typeof env.DATABASE_URL === 'string' ? env.DATABASE_URL.trim() : '';
  if (!databaseUrl || !/^postgres(ql)?:\/\//i.test(databaseUrl)) {
    throw new Error('DATABASE_URL is required and must be a PostgreSQL connection URL');
  }

  const sessionSecret = typeof env.SESSION_SECRET === 'string' ? env.SESSION_SECRET.trim() : '';
  if (!sessionSecret) {
    throw new Error('SESSION_SECRET is required (no fallback secret allowed)');
  }
  if (isProduction && sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET must be at least 32 characters in production');
  }

  const rawBaseUrl =
    (typeof env.BASE_URL === 'string' && env.BASE_URL.trim()) ||
    (typeof env.RENDER_EXTERNAL_URL === 'string' && env.RENDER_EXTERNAL_URL.trim()) ||
    (isProduction ? '' : `http://localhost:${port}`);

  if (!rawBaseUrl) {
    throw new Error('BASE_URL is required in production');
  }

  const baseUrl = normalizeBaseUrl(rawBaseUrl, { isProduction });

  const rawCronSecret = typeof env.CRON_SECRET === 'string' ? env.CRON_SECRET.trim() : '';
  if (rawCronSecret && isProduction && rawCronSecret.length < 32) {
    throw new Error('CRON_SECRET must be at least 32 characters in production');
  }
  const cronSecret = rawCronSecret || null;

  const rawTelegramToken =
    typeof env.TELEGRAM_BOT_TOKEN === 'string' ? env.TELEGRAM_BOT_TOKEN.trim() : '';
  const telegramBotToken = rawTelegramToken || null;

  const rawSmtpUrl = typeof env.SMTP_URL === 'string' ? env.SMTP_URL.trim() : '';
  if (rawSmtpUrl && !/^smtps?:\/\//i.test(rawSmtpUrl)) {
    throw new Error('SMTP_URL must use smtp:// or smtps://');
  }
  const smtpUrl = rawSmtpUrl || null;

  const rawResendApiKey =
    typeof env.RESEND_API_KEY === 'string' ? env.RESEND_API_KEY.trim() : '';
  const resendApiKey = rawResendApiKey || null;

  const rawAlertFromEmail =
    typeof env.ALERT_FROM_EMAIL === 'string' ? env.ALERT_FROM_EMAIL.trim() : '';
  if ((smtpUrl || resendApiKey) && (!rawAlertFromEmail || !rawAlertFromEmail.includes('@'))) {
    throw new Error('ALERT_FROM_EMAIL must be a valid email address when SMTP_URL or RESEND_API_KEY is configured');
  }
  if (rawAlertFromEmail && !rawAlertFromEmail.includes('@')) {
    throw new Error('ALERT_FROM_EMAIL must be a valid email address');
  }
  const alertFromEmail = rawAlertFromEmail || null;

  return {
    nodeEnv,
    isProduction,
    port,
    databaseUrl,
    sessionSecret,
    baseUrl,
    cronSecret,
    telegramBotToken,
    smtpUrl,
    resendApiKey,
    alertFromEmail,
  };
}
