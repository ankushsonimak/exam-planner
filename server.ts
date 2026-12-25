import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GeminiServiceError,
  generateRetakeQuizWithGemini,
  generateTopicContentWithGemini,
  parseSyllabusWithGemini,
} from './server/gemini.ts';
import {
  validateParseSyllabusInput,
  validateRetakeQuizInput,
  validateTopicContentInput,
} from './server/validation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Lightweight in-memory request protection (no tracking, no cookies, no device fingerprints)
const COOLDOWN_MS = 1200;
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 20;

const lastCallByClientRoute = new Map<string, number>();
const windowCallsByClient = new Map<string, number[]>();
const inFlightFingerprints = new Set<string>();

function getClientBucket(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  const ip = typeof fwd === 'string' ? fwd.split(',')[0].trim() : req.socket.remoteAddress || 'local';
  return crypto.createHash('sha256').update(ip).digest('hex').slice(0, 16);
}

function hashBody(route: string, body: unknown): string {
  return crypto
    .createHash('sha256')
    .update(`${route}:${JSON.stringify(body ?? {})}`)
    .digest('hex')
    .slice(0, 24);
}

function checkRateLimitAndCooldown(
  bucket: string,
  route: string
): { ok: true } | { ok: false; message: string; status: number } {
  const now = Date.now();

  // Prune stale window entries periodically
  const existing = (windowCallsByClient.get(bucket) ?? []).filter((t) => now - t < WINDOW_MS);
  if (existing.length >= MAX_REQUESTS_PER_WINDOW) {
    windowCallsByClient.set(bucket, existing);
    return {
      ok: false,
      status: 429,
      message: 'The free limit is reached for now. Wait one minute and try again.',
    };
  }

  const routeKey = `${bucket}:${route}`;
  const lastAt = lastCallByClientRoute.get(routeKey) ?? 0;
  if (now - lastAt < COOLDOWN_MS) {
    return {
      ok: false,
      status: 429,
      message: 'Please wait a moment before sending another request.',
    };
  }

  lastCallByClientRoute.set(routeKey, now);
  windowCallsByClient.set(bucket, [...existing, now]);

  // Opportunistic cleanup so maps never grow unbounded
  if (windowCallsByClient.size > 500) {
    for (const [k, times] of windowCallsByClient) {
      const fresh = times.filter((t) => now - t < WINDOW_MS);
      if (fresh.length === 0) windowCallsByClient.delete(k);
      else windowCallsByClient.set(k, fresh);
    }
  }
  if (lastCallByClientRoute.size > 1000) {
    for (const [k, ts] of lastCallByClientRoute) {
      if (now - ts > WINDOW_MS) lastCallByClientRoute.delete(k);
    }
  }

  return { ok: true };
}

async function startServer() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers (no third-party scripts, fonts, trackers, or embeds)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()'
    );
    const cspConnect =
      "connect-src 'self' https://www.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebase.googleapis.com https://firebaseinstallations.googleapis.com https://accounts.google.com";
    const csp = IS_PROD
      ? `default-src 'self'; script-src 'self' https://apis.google.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://lh3.googleusercontent.com; font-src 'self'; ${cspConnect}; frame-src 'self' https://*.firebaseapp.com https://accounts.google.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self' https://aistudio.google.com https://*.run.app`
      : `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://lh3.googleusercontent.com; font-src 'self'; ${cspConnect} ws: wss:; frame-src 'self' https://*.firebaseapp.com https://accounts.google.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self' https://aistudio.google.com https://*.run.app`;
    res.setHeader('Content-Security-Policy', csp);
    next();
  });

  // Strict method & JSON Content-Type guard for /api/*
  app.use('/api', (req, res, next) => {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      res.status(405).json({ error: 'Only POST requests are accepted.', code: 'VALIDATION_ERROR' });
      return;
    }
    const contentType = req.headers['content-type'] ?? '';
    if (!contentType.toLowerCase().includes('application/json')) {
      res
        .status(415)
        .json({ error: 'Requests must use JSON format.', code: 'VALIDATION_ERROR' });
      return;
    }
    next();
  });

  app.use(express.json({ limit: '32kb' }));

  // Clean body-parse and payload-size errors without stack traces
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (
        err &&
        typeof err === 'object' &&
        'type' in err &&
        (err as { type?: string }).type === 'entity.parse.failed'
      ) {
        res.status(400).json({ error: 'Invalid JSON request body.', code: 'VALIDATION_ERROR' });
        return;
      }
      if (
        err &&
        typeof err === 'object' &&
        'type' in err &&
        (err as { type?: string }).type === 'entity.too.large'
      ) {
        res.status(413).json({ error: 'Request is too large.', code: 'VALIDATION_ERROR' });
        return;
      }
      next(err);
    }
  );

  const handleRouteError = (res: express.Response, err: unknown) => {
    if (err instanceof GeminiServiceError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    res.status(500).json({
      error: 'Something went wrong. Please try again.',
      code: 'UPSTREAM_ERROR',
    });
  };

  const withProtection = async (
    req: express.Request,
    res: express.Response,
    route: string,
    handler: () => Promise<void>
  ) => {
    const bucket = getClientBucket(req);
    const guard = checkRateLimitAndCooldown(bucket, route);
    if (!guard.ok) {
      res.status(guard.status).json({ error: guard.message, code: 'RATE_LIMIT' });
      return;
    }

    const fp = `${bucket}:${hashBody(route, req.body)}`;
    if (inFlightFingerprints.has(fp)) {
      res.status(429).json({
        error: 'A similar request is already running. Please wait a moment.',
        code: 'RATE_LIMIT',
      });
      return;
    }

    inFlightFingerprints.add(fp);
    try {
      await handler();
    } finally {
      inFlightFingerprints.delete(fp);
    }
  };

  app.post('/api/parse-syllabus', async (req, res) => {
    const valid = validateParseSyllabusInput(req.body);
    if (!valid.ok) {
      res.status(400).json({ error: valid.reason, code: 'VALIDATION_ERROR' });
      return;
    }
    await withProtection(req, res, 'parse-syllabus', async () => {
      try {
        const result = await parseSyllabusWithGemini(valid.data);
        res.json(result);
      } catch (err) {
        handleRouteError(res, err);
      }
    });
  });

  app.post('/api/topic-content', async (req, res) => {
    const valid = validateTopicContentInput(req.body);
    if (!valid.ok) {
      res.status(400).json({ error: valid.reason, code: 'VALIDATION_ERROR' });
      return;
    }
    await withProtection(req, res, 'topic-content', async () => {
      try {
        const result = await generateTopicContentWithGemini(valid.data);
        res.json(result);
      } catch (err) {
        handleRouteError(res, err);
      }
    });
  });

  app.post('/api/retake-quiz', async (req, res) => {
    const valid = validateRetakeQuizInput(req.body);
    if (!valid.ok) {
      res.status(400).json({ error: valid.reason, code: 'VALIDATION_ERROR' });
      return;
    }
    await withProtection(req, res, 'retake-quiz', async () => {
      try {
        const result = await generateRetakeQuizWithGemini(valid.data);
        res.json(result);
      } catch (err) {
        handleRouteError(res, err);
      }
    });
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'VALIDATION_ERROR' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Exam Planner Agent server listening on http://localhost:${PORT}`);
  });
}

startServer().catch(() => {
  console.error('Failed to start Exam Planner Agent server.');
  process.exit(1);
});
