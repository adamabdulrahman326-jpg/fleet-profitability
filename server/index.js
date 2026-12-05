import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import db from './db.js';
import { attachUser, assertSessionSecret } from './auth.js';
import authRoutes from './routes/auth.js';
import fleetRoutes from './routes/fleet.js';
import tripRoutes from './routes/trips.js';
import fuelRoutes from './routes/fuel.js';
import maintenanceRoutes from './routes/maintenance.js';
import analyticsRoutes from './routes/analytics.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 3000);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.locals.log = (...args) => console.log('[fleetiq]', ...args);

app.use(express.json({ limit: '512kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self' data:; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
  );
  next();
});

/* --------------------------- basic rate limiting -------------------------- */

const buckets = new Map();
function rateLimit({ windowMs, max, key = 'auth' }) {
  return (req, res, next) => {
    const id = `${key}:${req.ip}`;
    const now = Date.now();
    const entry = buckets.get(id);
    if (!entry || now > entry.reset) {
      buckets.set(id, { count: 1, reset: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
    }
    next();
  };
}

const authLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 60, key: 'auth' });

app.use(attachUser);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'fleetiq', currency: 'KES', time: new Date().toISOString() });
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api', fleetRoutes);
app.use('/api', tripRoutes);
app.use('/api', fuelRoutes);
app.use('/api', maintenanceRoutes);
app.use('/api', analyticsRoutes);

app.use('/api', (req, res) => res.status(404).json({ error: `Unknown API endpoint: ${req.method} ${req.originalUrl}` }));

/* ------------------------------ static client ----------------------------- */

if (fs.existsSync(DIST_DIR)) {
  app.use(
    express.static(DIST_DIR, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    })
  );
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.status(200).send('FleetIQ API is running. Build the client with `npm run build`.');
  });
}

/* ------------------------------ error handler ----------------------------- */

app.use((err, _req, res, _next) => {
  app.locals.log('request error:', err?.message);
  if (res.headersSent) return;
  res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
});

// Fail fast: a production deployment without a strong SESSION_SECRET must not start,
// because the development fallback is published in this repository.
assertSessionSecret();

const server = app.listen(PORT, '0.0.0.0', () => {
  app.locals.log(`listening on http://0.0.0.0:${PORT} (db: ${db.path})`);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => {
      db.flush();
      process.exit(0);
    });
  });
}

export default app;
