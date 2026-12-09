import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import type {
  ApiCollection,
  ApiEnvironment,
  ExecuteRequestPayload,
  HistoryEntry,
  MockServerConfig,
} from './src/types/apiforge.ts';
import { cancelInFlightRequest, executeHttpRequest } from './server/httpEngine.ts';
import { dispatchMockRequest } from './server/mockEngine.ts';
import {
  appendHistory,
  clearHistory,
  clearMockLogs,
  createBackup,
  deleteCollection,
  deleteEnvironment,
  getDocPage,
  getSettings,
  initStorage,
  listBackups,
  listCollections,
  listEnvironments,
  listHistory,
  listMockLogs,
  listMocks,
  restoreBackup,
  saveCollection,
  saveDocPage,
  saveEnvironment,
  saveMocks,
  saveSettings,
} from './server/storage.ts';

import {
  authenticateLocalUser,
  getLocalAuthStatus,
  registerLocalUser,
  revokeLocalSession,
} from './server/authStore.ts';

const DJANGO_PORT = Number(process.env.DJANGO_PORT) || 8081;
const FLASK_MOCK_PORT = Number(process.env.MOCK_PORT) || 5055;

const managedChildren: ChildProcess[] = [];

function waitForLocalHealth(port: number, healthPath: string, timeoutMs = 8000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const attempt = () => {
      const req = http.get({ host: '127.0.0.1', port, path: healthPath, timeout: 1000 }, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 400) {
          resolve(true);
        } else if (Date.now() < deadline) {
          setTimeout(attempt, 250);
        } else {
          resolve(false);
        }
      });
      req.on('error', () => {
        if (Date.now() < deadline) setTimeout(attempt, 250);
        else resolve(false);
      });
      req.on('timeout', () => {
        req.destroy();
        if (Date.now() < deadline) setTimeout(attempt, 250);
        else resolve(false);
      });
    };
    attempt();
  });
}

async function startPythonServices(): Promise<{ djangoReady: boolean; flaskReady: boolean }> {
  const candidates = [
    path.resolve(process.cwd(), '.venv', 'Scripts', 'python.exe'),
    path.resolve(process.cwd(), '.venv', 'bin', 'python'),
  ];
  const venvPython = candidates.find((p) => fs.existsSync(p));
  if (!venvPython) {
    return { djangoReady: false, flaskReady: false };
  }

  const projectsDir = path.resolve(process.cwd(), 'APIForgeProjects');
  const childEnv = {
    ...process.env,
    PYTHONUNBUFFERED: '1',
    APIFORGE_PROJECTS_DIR: projectsDir,
    APIFORGE_MOCK_URL: `http://127.0.0.1:${FLASK_MOCK_PORT}`,
    MOCK_PORT: String(FLASK_MOCK_PORT),
  };

  // Start Flask isolated mock service on loopback only if not already listening
  const flaskAlreadyUp = await waitForLocalHealth(FLASK_MOCK_PORT, '/health', 600);
  if (!flaskAlreadyUp) {
    const mockScript = path.resolve(process.cwd(), 'mock_service', 'app.py');
    const flaskProc = spawn(venvPython, [mockScript], {
      cwd: process.cwd(),
      env: childEnv,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    flaskProc.stderr?.on('data', (chunk: Buffer) => {
      const msg = chunk.toString('utf8').trim();
      if (msg && !msg.includes('WARNING: This is a development server')) {
        console.error('[Flask Mock]', msg);
      }
    });
    managedChildren.push(flaskProc);
  }

  // Start Django backend on loopback only if not already listening
  const djangoAlreadyUp = await waitForLocalHealth(DJANGO_PORT, '/api/health', 600);
  if (!djangoAlreadyUp) {
    const managePy = path.resolve(process.cwd(), 'backend', 'manage.py');
    const djangoProc = spawn(
      venvPython,
      [managePy, 'runserver', `127.0.0.1:${DJANGO_PORT}`, '--noreload'],
      {
        cwd: process.cwd(),
        env: childEnv,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );
    djangoProc.stderr?.on('data', (chunk: Buffer) => {
      const msg = chunk.toString('utf8').trim();
      if (msg && !msg.includes('GET /api/') && !msg.includes('POST /api/') && !msg.includes('PUT /api/') && !msg.includes('DELETE /api/')) {
        console.error('[Django]', msg);
      }
    });
    managedChildren.push(djangoProc);
  }

  const [flaskReady, djangoReady] = await Promise.all([
    waitForLocalHealth(FLASK_MOCK_PORT, '/health', 8000),
    waitForLocalHealth(DJANGO_PORT, '/api/health', 8000),
  ]);

  if (djangoReady) console.log(`Django backend active on http://127.0.0.1:${DJANGO_PORT}`);
  if (flaskReady) console.log(`Flask isolated mock service active on http://127.0.0.1:${FLASK_MOCK_PORT}`);
  return { djangoReady, flaskReady };
}

function cleanupChildren() {
  for (const child of managedChildren) {
    if (!child.killed) {
      try {
        child.kill('SIGTERM');
      } catch {
        // Ignore shutdown race
      }
    }
  }
}

process.on('exit', cleanupChildren);
process.on('SIGINT', () => {
  cleanupChildren();
  process.exit(0);
});
process.on('SIGTERM', () => {
  cleanupChildren();
  process.exit(0);
});

function createLocalProxyMiddleware(targetPort: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const headers: Record<string, string | string[]> = {};
    for (const [k, v] of Object.entries(req.headers)) {
      if (v !== undefined && k.toLowerCase() !== 'host') {
        headers[k] = v;
      }
    }
    headers['host'] = `127.0.0.1:${targetPort}`;

    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: targetPort,
        path: req.originalUrl,
        method: req.method,
        headers,
      },
      (proxyRes) => {
        res.status(proxyRes.statusCode || 502);
        for (const [k, v] of Object.entries(proxyRes.headers)) {
          if (v !== undefined) res.setHeader(k, v);
        }
        proxyRes.pipe(res);
      }
    );

    proxyReq.on('error', () => {
      // Seamless recovery: fall through to local Express handlers if Python service is restarting
      if (!res.headersSent) {
        next();
      }
    });

    req.pipe(proxyReq);
  };
}

function sanitizeUrlForHistory(url: string, secrets: string[], storeSensitive: boolean): string {
  if (storeSensitive) return url;
  let cleaned = url;
  try {
    const isMock = cleaned.startsWith('/mock-server/');
    const parsed = new URL(isMock ? `http://mock.apiforge.local${cleaned}` : cleaned);
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (/(key|token|secret|pass|auth|sig|jwt)/i.test(key)) {
        parsed.searchParams.set(key, '[REDACTED]');
      }
    }
    cleaned = isMock ? `${parsed.pathname}${parsed.search}` : parsed.toString();
  } catch {
    // Keep original if unparseable
  }
  for (const secret of secrets) {
    if (secret && secret.length >= 4) {
      cleaned = cleaned.split(secret).join('[REDACTED]');
    }
  }
  return cleaned;
}

async function startServer() {
  initStorage();
  const services = await startPythonServices();

  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Primary path: forward /api/* to Python Django backend and /mock-server/* to isolated Flask mock service
  if (services.djangoReady) {
    app.use('/api', createLocalProxyMiddleware(DJANGO_PORT));
  }
  if (services.flaskReady) {
    app.use('/mock-server', createLocalProxyMiddleware(FLASK_MOCK_PORT));
  }

  // Resilient fallback middleware (used only if Python process is unavailable)
  app.use(express.json({ limit: '5mb' }));
  app.use(express.text({ type: ['text/*', 'application/xml', 'application/yaml', 'text/yaml'], limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, engine: 'node-fallback', database: 'none', storageDir: 'APIForgeProjects' });
  });

  const extractBearer = (req: Request): string | null => {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) {
      const token = auth.slice(7).trim();
      return token || null;
    }
    return null;
  };

  app.get('/api/auth/status', (req, res) => {
    res.json(getLocalAuthStatus(extractBearer(req)));
  });

  app.post('/api/auth/register', (req, res) => {
    try {
      const { name = '', email = '', password = '' } = req.body || {};
      const { user, token } = registerLocalUser(String(name), String(email), String(password));
      res.status(201).json({ authenticated: true, hasUsers: true, user, token });
    } catch (err) {
      const status = (err as { status?: number })?.status || 400;
      res.status(status).json({ error: err instanceof Error ? err.message : 'Registration failed' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const { email = '', password = '' } = req.body || {};
    const result = authenticateLocalUser(String(email), String(password));
    if (!result) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    res.json({ authenticated: true, hasUsers: true, user: result.user, token: result.token });
  });

  app.post('/api/auth/logout', (req, res) => {
    revokeLocalSession(extractBearer(req));
    res.json({ loggedOut: true });
  });

  app.get('/api/bootstrap', (_req, res) => {
    try {
      res.json({
        collections: listCollections(),
        environments: listEnvironments(),
        history: listHistory(),
        mocks: listMocks(),
        mockLogs: listMockLogs(),
        settings: getSettings(),
        backups: listBackups(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load workspace data' });
    }
  });

  app.post('/api/execute', async (req, res) => {
    try {
      const payload = req.body as ExecuteRequestPayload;
      if (!payload || typeof payload.url !== 'string' || !payload.url.trim()) {
        res.status(400).json({ error: 'Request URL is required.' });
        return;
      }

      const settings = getSettings();
      const result = await executeHttpRequest({
        ...payload,
        requestId: payload.requestId || `req-${Date.now()}`,
        timeoutMs: payload.timeoutMs ?? settings.defaultTimeoutMs,
        followRedirects: payload.followRedirects ?? settings.followRedirects,
        maxRedirects: payload.maxRedirects ?? settings.maxRedirects,
        verifyTls: payload.verifyTls ?? settings.verifyTls,
      });

      const secrets = Array.isArray(payload.secretValues) ? payload.secretValues : [];
      const historyEntry: HistoryEntry = {
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        method: payload.method,
        url: payload.rawUrlTemplate || sanitizeUrlForHistory(payload.url, secrets, settings.storeSensitiveInHistory),
        resolvedUrl: sanitizeUrlForHistory(result.finalUrl || payload.url, secrets, settings.storeSensitiveInHistory),
        targetType: result.targetType,
        statusCode: result.status,
        statusText: result.statusText,
        durationMs: result.durationMs,
        sizeBytes: result.sizeBytes,
        timestamp: new Date().toISOString(),
        collectionId: payload.collectionId ?? null,
        requestId: payload.savedRequestId ?? null,
        requestName: payload.requestName || '',
        errorCategory: result.errorCategory,
        errorMessage: result.errorMessage,
      };
      const history = appendHistory(historyEntry);

      res.json({ response: result, historyEntry, history });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Execution failure' });
    }
  });

  app.post('/api/execute/cancel', (req, res) => {
    const requestId = typeof req.body?.requestId === 'string' ? req.body.requestId : '';
    const cancelled = requestId ? cancelInFlightRequest(requestId) : false;
    res.json({ cancelled });
  });

  app.get('/api/collections', (_req, res) => res.json(listCollections()));
  app.post('/api/collections', (req, res) => {
    try {
      const col = req.body as ApiCollection;
      if (!col || typeof col.name !== 'string' || !col.name.trim()) {
        res.status(400).json({ error: 'Collection name is required.' });
        return;
      }
      res.json(
        saveCollection({
