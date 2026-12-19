import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ConsentLedger, ConsentRequiredError } from './consent-ledger.mjs';
import { AdaptiveEngine, PACER_PATTERNS, getAllWcagContrastAudits } from './adaptive-engine.mjs';
import { SmartSpectraBridge, getSdkInfo } from './smartspectra-bridge.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '../public');

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
});

function applySecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; worker-src 'self' blob:;",
  );
}

function sendJson(res, statusCode, payload) {
  applySecurityHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 64 * 1024) {
      const err = new Error('Request payload too large.');
      err.code = 'PAYLOAD_TOO_LARGE';
      throw err;
    }
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const err = new RangeError('Request body must be a JSON object.');
    err.code = 'INVALID_JSON_BODY';
    throw err;
  }
  return parsed;
}

/**
 * Creates a self-contained CalmPulse local HTTP + SSE server instance.
 * Binds strictly to localhost (127.0.0.1) by default for privacy.
 */
export function createCalmPulseServer(options = {}) {
  const consentLedger = options.consentLedger || new ConsentLedger(options.consentOptions);
  const adaptiveEngine = options.adaptiveEngine || new AdaptiveEngine(options.engineOptions);
  const bridge = options.bridge || new SmartSpectraBridge({
    consentLedger,
    adaptiveEngine,
    apiKey: options.apiKey ?? process.env.SMARTSPECTRA_API_KEY,
    sdkFactory: options.sdkFactory,
  });

  /** @type {Set<import('node:http').ServerResponse>} */
  const sseClients = new Set();

  function buildFullSnapshot() {
    return {
      app: {
        name: 'CalmPulse',
        version: '1.0.0',
        vendor: 'Webin Studio',
        nonMedicalNotice:
          'CalmPulse provides ergonomic UI comfort and wellbeing pacing cues only. It is not a medical device and makes no diagnosis or treatment claims.',
      },
      sdk: getSdkInfo(bridge.apiKey),
      session: bridge.getStatus(),
      consent: consentLedger.getStatus(),
      evaluation: adaptiveEngine.getSnapshot(),
      pacerPatterns: Object.values(PACER_PATTERNS),
      wcagAudit: getAllWcagContrastAudits(),
    };
  }

  function broadcast(eventName, data) {
    const serialized = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(serialized);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  bridge.on('sample', (payload) => {
    broadcast('sample', {
      ...payload,
      session: bridge.getStatus(),
      consent: consentLedger.getStatus(),
    });
  });

  bridge.on('status', () => broadcast('state', buildFullSnapshot()));
  bridge.on('validation', (hint) => broadcast('validation', hint));
  bridge.on('consentWiped', (receipt) => {
    broadcast('consentWiped', { receipt, snapshot: buildFullSnapshot() });
  });
  bridge.on('sdkError', (err) => broadcast('sdkError', err));

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = reqUrl.pathname;

      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          ok: true,
          service: 'calmpulse-smartspectra',
          sdkVersion: getSdkInfo(bridge.apiKey).version,
          consentGranted: consentLedger.isGranted(),
          mode: bridge.getStatus().mode,
        });
      }

      if (req.method === 'GET' && pathname === '/api/state') {
        return sendJson(res, 200, buildFullSnapshot());
      }

      if (req.method === 'GET' && pathname === '/api/cameras') {
        const sdk = getSdkInfo(bridge.apiKey);
        return sendJson(res, 200, {
          cameras: sdk.cameras,
          error: sdk.cameraDiscoveryError,
        });
      }

      if (req.method === 'GET' && pathname === '/api/events') {
        applySecurityHeaders(res);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        });
        sseClients.add(res);
        res.write(`event: state\ndata: ${JSON.stringify(buildFullSnapshot())}\n\n`);
        const keepAlive = setInterval(() => {
          try {
            res.write(': keep-alive\n\n');
          } catch {
            clearInterval(keepAlive);
            sseClients.delete(res);
          }
        }, 20_000);
        keepAlive.unref?.();
        req.on('close', () => {
          clearInterval(keepAlive);
          sseClients.delete(res);
        });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/consent/grant') {
        const body = await readJsonBody(req);
        const status = consentLedger.grant(body);
        broadcast('state', buildFullSnapshot());
        return sendJson(res, 200, { ok: true, consent: status });
      }

      if (req.method === 'POST' && pathname === '/api/consent/revoke') {
        const body = await readJsonBody(req);
        const receipt = await bridge.revokeConsentAndWipe(body.reason || 'user_api_revoke');
        return sendJson(res, 200, {
          ok: true,
          receipt,
          snapshot: buildFullSnapshot(),
        });
      }

      if (req.method === 'POST' && pathname === '/api/session/start') {
        const body = await readJsonBody(req);
        const status = await bridge.start({
          mode: body.mode,
          scenario: body.scenario,
          videoPath: body.videoPath,
          cameraId: body.cameraId,
          allowDemoFallback: Boolean(body.allowDemoFallback),
          intervalMs: body.intervalMs,
          extraMetrics: Array.isArray(body.extraMetrics) ? body.extraMetrics : undefined,
          enableExtendedMetrics: Boolean(body.enableExtendedMetrics),
        });
        broadcast('state', buildFullSnapshot());
        return sendJson(res, 200, {
          ok: true,
          session: status,
          evaluation: adaptiveEngine.getSnapshot(),
        });
      }

      if (req.method === 'POST' && pathname === '/api/session/stop') {
        await bridge.stop();
        broadcast('state', buildFullSnapshot());
        return sendJson(res, 200, { ok: true, session: bridge.getStatus() });
      }

      if (req.method === 'POST' && pathname === '/api/session/readiness') {
        const result = await bridge.checkDeviceReadiness();
        return sendJson(res, 200, { ok: true, readiness: result });
      }

      if (req.method === 'POST' && pathname === '/api/demo/scenario') {
        const body = await readJsonBody(req);
        const status = bridge.setDemoScenario(body.scenario);
        broadcast('state', buildFullSnapshot());
        return sendJson(res, 200, {
          ok: true,
          session: status,
          evaluation: adaptiveEngine.getSnapshot(),
        });
      }

      if (req.method === 'POST' && pathname === '/api/preferences') {
        const body = await readJsonBody(req);
        const evaluation = adaptiveEngine.setPreferences({
          darkSensoryGuard: body.darkSensoryGuard,
          highLegibilityFont: body.highLegibilityFont,
          pacerPatternId: body.pacerPatternId,
        });
        broadcast('state', buildFullSnapshot());
        return sendJson(res, 200, { ok: true, evaluation });
      }

      // Static frontend assets
      if (req.method === 'GET' || req.method === 'HEAD') {
        let decodedPath;
        try {
          decodedPath = decodeURIComponent(pathname);
        } catch {
          return sendJson(res, 400, { ok: false, code: 'BAD_REQUEST', error: 'Malformed URI path.' });
        }
        const targetRel = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
        const resolved = path.resolve(PUBLIC_DIR, targetRel);
        const relToPublic = path.relative(PUBLIC_DIR, resolved);
        if (relToPublic === '' || relToPublic.startsWith('..') || path.isAbsolute(relToPublic)) {
          return sendJson(res, 403, { ok: false, error: 'Forbidden' });
        }
        try {
          const stat = await fs.stat(resolved);
          if (!stat.isFile()) {
            return sendJson(res, 404, { ok: false, error: 'Not Found' });
          }
          const ext = path.extname(resolved).toLowerCase();
          applySecurityHeaders(res);
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Cache-Control': 'no-cache',
            'Content-Length': stat.size,
          });
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          const data = await fs.readFile(resolved);
          res.end(data);
          return;
        } catch {
          return sendJson(res, 404, { ok: false, error: 'Not Found' });
        }
      }

      return sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    } catch (err) {
      if (err instanceof ConsentRequiredError) {
        return sendJson(res, 403, {
          ok: false,
          code: err.code,
          error: err.message,
        });
      }
      if (err?.code === 'PAYLOAD_TOO_LARGE') {
        return sendJson(res, 413, {
          ok: false,
          code: err.code,
          error: err.message,
        });
      }
      const statusCode =
        err?.code === 'INVALID_VIDEO_PATH' ||
        err?.code === 'VIDEO_FILE_NOT_FOUND' ||
        err?.code === 'MISSING_API_KEY' ||
        err?.code === 'INVALID_JSON_BODY' ||
        err instanceof RangeError ||
        err instanceof SyntaxError
          ? 400
          : 500;
      return sendJson(res, statusCode, {
        ok: false,
        code: err?.code || 'INTERNAL_ERROR',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  async function listen(port = 4173, host = '127.0.0.1') {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        resolve();
      });
    });
    const addr = server.address();
    return {
      host: typeof addr === 'object' && addr ? addr.address : host,
      port: typeof addr === 'object' && addr ? addr.port : port,
      url: `http://${host}:${typeof addr === 'object' && addr ? addr.port : port}`,
    };
  }

  async function close() {
    for (const client of sseClients) {
      try {
        client.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    if (consentLedger.isGranted()) {
      await bridge.revokeConsentAndWipe('server_closed');
    } else {
      await bridge.stop();
    }
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return {
    server,
    consentLedger,
    adaptiveEngine,
    bridge,
    listen,
    close,
    getSnapshot: buildFullSnapshot,
  };
}
