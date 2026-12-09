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
