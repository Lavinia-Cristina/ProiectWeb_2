import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { attachUser } from './middleware/auth.js';
import { createAuthRouter } from './routes/auth.js';
import { createDomainRouter } from './routes/domain.js';
import { createAlertsRouter } from './routes/alerts.js';
import { createAdminRouter } from './routes/admin.js';
import { createPagesRouter } from './routes/pages.js';
import { runIngestion } from './ingest/runner.js';
import { createNotifier } from './alerts/notifier.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');

export function createApp({
  pool,
  config,
  rateLimitOptions = {},
  ingestRunner = runIngestion,
  notifier = null,
}) {
  const app = express();
  const effectiveNotifier = notifier || createNotifier(config);

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
          formAction: ["'self'"],
        },
      },
      hsts: config.isProduction
        ? { maxAge: 31536000, includeSubDomains: true }
        : false,
    })
  );

  app.use(express.json({ limit: '16kb' }));
  app.use(express.urlencoded({ extended: false, limit: '16kb' }));
  app.use('/public', express.static(PUBLIC_DIR));

  app.get('/favicon.ico', (_req, res) => res.status(204).end());

  app.get('/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      return res.status(200).json({ status: 'ok', db: 'connected' });
    } catch {
      return res.status(503).json({ status: 'error', db: 'disconnected' });
    }
  });

  app.use(attachUser(config.sessionSecret));
  app.use('/', createPagesRouter({ pool, config, notifier: effectiveNotifier }));
  app.use('/api', createAuthRouter({ pool, config, rateLimitOptions }));
  app.use('/api', createDomainRouter({ pool, config, ingestRunner, notifier: effectiveNotifier }));
  app.use('/api', createAlertsRouter({ pool, notifier: effectiveNotifier }));
  app.use('/api', createAdminRouter({ pool, ingestRunner, notifier: effectiveNotifier }));

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'Resursa nu a fost găsită.' });
    }
    return res.status(404).type('text').send('Pagina nu a fost găsită.');
  });

  app.use((err, req, res, _next) => {
    if (config.nodeEnv !== 'test') {
      console.error('Unhandled request error:', err.message);
    }
    if (req.path.startsWith('/api/')) {
      return res.status(500).json({ error: 'Eroare internă de server.' });
    }
    return res.status(500).type('text').send('Eroare internă de server.');
  });

  return app;
}
