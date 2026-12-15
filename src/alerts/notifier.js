import nodemailer from 'nodemailer';

const TELEGRAM_API_ORIGIN = 'https://api.telegram.org';
const RESEND_API_URL = 'https://api.resend.com/emails';

export function buildAlertDedupKey({
  subscriptionId,
  stationSlug,
  alertType,
  severity,
  measuredAt,
}) {
  const ts = Date.parse(measuredAt);
  const hourBucket = Number.isFinite(ts)
    ? new Date(ts).toISOString().slice(0, 13)
    : new Date().toISOString().slice(0, 13);
  return `sub:${subscriptionId}:${stationSlug}:${alertType}:${severity}:${hourBucket}`;
}

export function maskDestination(channel, destination) {
  const value = String(destination || '').trim();
  if (!value) {
    return '***';
  }
  if (channel === 'email' && value.includes('@')) {
    const [local, domain] = value.split('@');
    const prefix = local.slice(0, Math.min(2, local.length));
    return `${prefix}***@${domain}`;
  }
  if (value.length <= 4) {
    return '***';
  }
  return `***${value.slice(-4)}`;
}

function sanitizeSecretText(message, secrets) {
  let output = String(message || 'Eroare livrare notificare');
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret.length > 0) {
      output = output.split(secret).join('[REDACTED]');
    }
  }
  return output;
}

export function createNotifier(config = {}, { fetchImpl = fetch, smtpTransport = null } = {}) {
  const telegramBotToken = config.telegramBotToken || null;
  const resendApiKey = config.resendApiKey || null;
  const smtpUrl = config.smtpUrl || null;
  const alertFromEmail = config.alertFromEmail || null;

  const secretsToRedact = [telegramBotToken, resendApiKey, smtpUrl].filter(Boolean);
  let cachedTransport = smtpTransport;

  function isChannelConfigured(channel) {
    if (channel === 'telegram') {
      return Boolean(telegramBotToken);
    }
    if (channel === 'email') {
      return Boolean((resendApiKey || smtpUrl) && alertFromEmail);
    }
    return false;
  }

  async function sendTelegram({ destination, subject, text }) {
    if (!telegramBotToken) {
      return {
        ok: false,
        configured: false,
        provider: 'telegram',
        error: 'Canalul Telegram nu este configurat (TELEGRAM_BOT_TOKEN lipsă).',
      };
    }

    const messageText = subject ? `${subject}\n\n${text}` : text;
    try {
      const response = await fetchImpl(
        `${TELEGRAM_API_ORIGIN}/bot${telegramBotToken}/sendMessage`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            chat_id: String(destination).trim(),
            text: messageText,
            disable_web_page_preview: true,
          }),
          signal: AbortSignal.timeout(15000),
        }
      );

      if (!response.ok) {
        return {
          ok: false,
          configured: true,
          provider: 'telegram',
          error: `Telegram API HTTP ${response.status}`,
        };
      }

      const payload = await response.json().catch(() => ({}));
      if (payload && payload.ok === false) {
        return {
          ok: false,
          configured: true,
          provider: 'telegram',
          error: sanitizeSecretText(payload.description || 'Telegram API error', secretsToRedact),
        };
      }

      return { ok: true, configured: true, provider: 'telegram' };
    } catch (err) {
      return {
        ok: false,
        configured: true,
        provider: 'telegram',
        error: sanitizeSecretText(err.message, secretsToRedact),
      };
    }
  }

  async function sendEmail({ destination, subject, text }) {
    if (!isChannelConfigured('email')) {
      return {
        ok: false,
        configured: false,
        provider: 'email',
        error: 'Canalul Email nu este configurat (RESEND_API_KEY sau SMTP_URL + ALERT_FROM_EMAIL lipsă).',
      };
    }

    if (resendApiKey) {
      try {
        const response = await fetchImpl(RESEND_API_URL, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${resendApiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            from: alertFromEmail,
            to: [String(destination).trim()],
            subject: subject || 'Alertă hidrologică P36',
            text,
          }),
          signal: AbortSignal.timeout(15000),
        });

        if (!response.ok) {
          return {
            ok: false,
            configured: true,
            provider: 'resend',
            error: `Email API HTTP ${response.status}`,
          };
        }
        return { ok: true, configured: true, provider: 'resend' };
      } catch (err) {
        return {
          ok: false,
          configured: true,
          provider: 'resend',
          error: sanitizeSecretText(err.message, secretsToRedact),
        };
      }
    }

    try {
      if (!cachedTransport) {
        cachedTransport = nodemailer.createTransport(smtpUrl);
      }
      await cachedTransport.sendMail({
        from: alertFromEmail,
        to: String(destination).trim(),
        subject: subject || 'Alertă hidrologică P36',
        text,
      });
      return { ok: true, configured: true, provider: 'smtp' };
    } catch (err) {
      return {
        ok: false,
        configured: true,
        provider: 'smtp',
        error: sanitizeSecretText(err.message, secretsToRedact),
      };
    }
  }

  return {
    isChannelConfigured,
    async send({ channel, destination, subject, text }) {
      if (channel === 'telegram') {
        return sendTelegram({ destination, subject, text });
      }
      if (channel === 'email') {
        return sendEmail({ destination, subject, text });
      }
      return {
        ok: false,
        configured: false,
        provider: 'unknown',
        error: `Canal necunoscut: ${channel}`,
      };
    },
  };
}
