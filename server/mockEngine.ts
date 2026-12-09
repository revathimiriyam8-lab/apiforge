import http from 'node:http';
import { performance } from 'node:perf_hooks';
import type { MockRequestLog, MockRoute } from '../src/types/apiforge.ts';
import { appendMockLog, listMocks } from './storage.ts';

function normalizePath(p: string): string {
  const cleaned = p.trim().split('?')[0];
  if (!cleaned.startsWith('/')) return `/${cleaned}`;
  return cleaned.length > 1 && cleaned.endsWith('/') ? cleaned.slice(0, -1) : cleaned;
}

function matchRoutePath(pattern: string, actualPath: string): Record<string, string> | null {
  const patSegs = normalizePath(pattern).split('/').filter(Boolean);
  const actSegs = normalizePath(actualPath).split('/').filter(Boolean);
  if (patSegs.length !== actSegs.length) return null;

  const params: Record<string, string> = {};
  for (let i = 0; i < patSegs.length; i++) {
    const p = patSegs[i];
    const a = actSegs[i];
    if (p.startsWith(':')) {
      params[p.slice(1)] = decodeURIComponent(a);
    } else if (p !== a) {
      return null;
    }
  }
  return params;
}

function redactHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    const lower = k.toLowerCase();
    if (lower === 'authorization' || lower === 'cookie' || lower === 'x-api-key' || lower === 'proxy-authorization') {
      out[k] = '[REDACTED]';
    } else {
      out[k] = v;
    }
  }
  return out;
}

function renderTemplateBody(template: string, params: Record<string, string>, query: Record<string, string>): string {
  return template.replace(/\{\{\$(param|query)\.([a-zA-Z0-9_-]+)\}\}/g, (_match, source, key) => {
    if (source === 'param') return params[key] ?? '';
    if (source === 'query') return query[key] ?? '';
    return '';
  });
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(Object.assign(new Error('Request cancelled by user.'), { category: 'cancelled' }));
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface MockDispatchInput {
  method: string;
  fullMockPath: string; // e.g. /mock-server/demo-commerce/users?role=engineer
  headers: Record<string, string>;
  body: string;
  signal?: AbortSignal;
}

export interface MockDispatchOutput {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: string;
  durationMs: number;
}

export async function dispatchMockRequest(input: MockDispatchInput): Promise<MockDispatchOutput> {
  const start = performance.now();
  const parsed = new URL(`http://mock.apiforge.local${input.fullMockPath}`);
  const match = /^\/mock-server\/([a-zA-Z0-9_-]+)(\/.*)?$/.exec(parsed.pathname);

  if (!match) {
    return {
      status: 404,
      statusText: 'Not Found',
      headers: { 'content-type': 'application/json', 'x-apiforge-mock': 'isolated' },
      body: JSON.stringify({ error: 'Invalid mock server path. Expected /mock-server/<serverId>/<route>.' }, null, 2),
      durationMs: Math.round(performance.now() - start),
    };
  }

  const serverId = match[1];
  const subPath = normalizePath(match[2] || '/');
  const query: Record<string, string> = {};
  parsed.searchParams.forEach((v, k) => {
    query[k] = v;
  });

  const mocks = listMocks();
  const server = mocks.find((m) => m.id === serverId);

  if (!server) {
    return {
      status: 404,
      statusText: 'Mock Server Not Found',
      headers: { 'content-type': 'application/json', 'x-apiforge-mock': 'isolated' },
      body: JSON.stringify({ error: `No mock server found with ID "${serverId}".` }, null, 2),
      durationMs: Math.round(performance.now() - start),
    };
  }

  if (!server.running) {
    const durationMs = Math.round(performance.now() - start);
    const log: MockRequestLog = {
      id: `mlog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      serverId,
      timestamp: new Date().toISOString(),
      method: input.method.toUpperCase(),
      path: subPath,
      query,
      headers: redactHeaders(input.headers),
      body: input.body.slice(0, 4000),
      matchedRouteId: null,
      matchedRouteName: null,
      statusCode: 503,
      durationMs,
    };
    appendMockLog(log);

    return {
      status: 503,
      statusText: 'Mock Server Stopped',
      headers: { 'content-type': 'application/json', 'x-apiforge-mock': 'isolated' },
      body: JSON.stringify(
        { error: `Mock server "${server.name}" is currently stopped. Start it in the Mock Server module to serve routes.` },
        null,
        2
      ),
      durationMs,
    };
  }

  const lowerHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.headers)) {
    lowerHeaders[k.toLowerCase()] = v;
  }

  let matchedRoute: MockRoute | null = null;
  let matchedParams: Record<string, string> = {};

  for (const route of server.routes) {
    if (!route.enabled) continue;
    if (route.method.toUpperCase() !== input.method.toUpperCase()) continue;
    const params = matchRoutePath(route.path, subPath);
    if (!params) continue;

    if (route.matchQueryKey?.trim()) {
      const qVal = query[route.matchQueryKey.trim()];
      if (qVal === undefined) continue;
      if (route.matchQueryValue && qVal !== route.matchQueryValue) continue;
    }

    if (route.matchHeaderKey?.trim()) {
      const hVal = lowerHeaders[route.matchHeaderKey.trim().toLowerCase()];
      if (hVal === undefined) continue;
      if (route.matchHeaderValue && hVal !== route.matchHeaderValue) continue;
    }

    matchedRoute = route;
    matchedParams = params;
    break;
  }

  if (!matchedRoute) {
    const durationMs = Math.round(performance.now() - start);
    appendMockLog({
      id: `mlog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      serverId,
      timestamp: new Date().toISOString(),
      method: input.method.toUpperCase(),
      path: subPath,
      query,
      headers: redactHeaders(input.headers),
      body: input.body.slice(0, 4000),
      matchedRouteId: null,
      matchedRouteName: null,
      statusCode: 404,
      durationMs,
    });

    return {
      status: 404,
      statusText: 'Mock Route Not Found',
      headers: { 'content-type': 'application/json', 'x-apiforge-mock': 'isolated' },
      body: JSON.stringify(
        {
          error: `No enabled route matched ${input.method.toUpperCase()} ${subPath} on mock server "${server.name}".`,
          availableRoutes: server.routes.filter((r) => r.enabled).map((r) => `${r.method} ${r.path}`),
        },
        null,
        2
      ),
      durationMs,
    };
  }

  const boundedDelay = Math.max(0, Math.min(Number(matchedRoute.delayMs) || 0, 3000));
  if (boundedDelay > 0) {
    await sleep(boundedDelay, input.signal);
  }

  const outHeaders: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'x-apiforge-mock': server.id,
  };
  for (const row of matchedRoute.headers || []) {
    if (row.enabled && row.key.trim()) {
      outHeaders[row.key.trim().toLowerCase()] = row.value ?? '';
    }
  }

  const renderedBody = renderTemplateBody(matchedRoute.body ?? '', matchedParams, query);
  const statusCode = Math.max(100, Math.min(Number(matchedRoute.statusCode) || 200, 599));
  const durationMs = Math.round(performance.now() - start);

  appendMockLog({
    id: `mlog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    serverId,
    timestamp: new Date().toISOString(),
    method: input.method.toUpperCase(),
    path: subPath,
    query,
    headers: redactHeaders(input.headers),
    body: input.body.slice(0, 4000),
    matchedRouteId: matchedRoute.id,
    matchedRouteName: matchedRoute.name,
    statusCode,
    durationMs,
  });

  return {
    status: statusCode,
    statusText: http.STATUS_CODES[statusCode] || 'Mock Response',
    headers: outHeaders,
    body: renderedBody,
    durationMs,
  };
}
