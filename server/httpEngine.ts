import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { performance } from 'node:perf_hooks';
import type {
  ExecuteRequestPayload,
  ExecuteResponsePayload,
  HttpMethod,
} from '../src/types/apiforge.ts';
import { dispatchMockRequest } from './mockEngine.ts';

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB safety limit
const ALLOWED_METHODS = new Set<HttpMethod>(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);

const inFlightRequests = new Map<string, AbortController>();

export function cancelInFlightRequest(requestId: string): boolean {
  const controller = inFlightRequests.get(requestId);
  if (!controller) return false;
  controller.abort();
  inFlightRequests.delete(requestId);
  return true;
}

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function inCidrV4(ip: string, base: string, prefixLen: number): boolean {
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

export function isBlockedIp(rawIp: string): boolean {
  let ip = rawIp.trim().toLowerCase();
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      ip = mapped;
    }
  }

  if (net.isIPv4(ip)) {
    return (
      inCidrV4(ip, '0.0.0.0', 8) ||
      inCidrV4(ip, '10.0.0.0', 8) ||
      inCidrV4(ip, '100.64.0.0', 10) ||
      inCidrV4(ip, '127.0.0.0', 8) ||
      inCidrV4(ip, '169.254.0.0', 16) ||
      inCidrV4(ip, '172.16.0.0', 12) ||
      inCidrV4(ip, '192.0.0.0', 24) ||
      inCidrV4(ip, '192.168.0.0', 16) ||
      inCidrV4(ip, '198.18.0.0', 15) ||
      inCidrV4(ip, '224.0.0.0', 4) ||
      inCidrV4(ip, '240.0.0.0', 4)
    );
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    // Unique local fc00::/7 (fc.. / fd..) or link-local fe80::/10 (fe8.. - feb..) or multicast ff00::/8
    if (/^(fc|fd|fe8|fe9|fea|feb|ff)/i.test(ip)) return true;
    return false;
  }

  return true;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

async function assertSafeExternalUrl(urlStr: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw Object.assign(new Error('Invalid URL format. Include http:// or https:// (or /mock-server/<id>/... for local mocks).'), {
      category: 'invalid_request',
    });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw Object.assign(new Error(`Unsupported protocol "${parsed.protocol}". Only http: and https: are allowed.`), {
      category: 'blocked_target',
    });
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || BLOCKED_HOSTNAMES.has(host) || host.endsWith('.localhost') || host.endsWith('.internal')) {
    throw Object.assign(
      new Error(`Target host "${host}" is blocked by network boundary protection. Use the isolated Mock Server (/mock-server/<id>/...) for local testing.`),
      { category: 'blocked_target' }
    );
  }

  if (net.isIP(host)) {
    if (isBlockedIp(host)) {
      throw Object.assign(
        new Error(`Target IP "${host}" is in a private, loopback, or link-local range and is blocked for security.`),
        { category: 'blocked_target' }
      );
    }
    return parsed;
  }

  let records: { address: string; family: number }[];
  try {
    records = await dns.lookup(host, { all: true });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code || 'DNS_ERROR';
    throw Object.assign(new Error(`Could not resolve host "${host}" (${code}).`), {
      category: 'connection',
    });
  }

  if (!records.length) {
    throw Object.assign(new Error(`DNS returned no addresses for "${host}".`), {
      category: 'connection',
    });
  }

  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw Object.assign(
        new Error(`Host "${host}" resolves to a private or reserved address and is blocked by network boundary protection.`),
        { category: 'blocked_target' }
      );
    }
  }

  return parsed;
}

function buildFinalUrl(rawUrl: string, params: ExecuteRequestPayload['params'], auth: ExecuteRequestPayload['auth']): string {
  const isMockPath = rawUrl.trim().startsWith('/mock-server/');
  const dummyOrigin = 'http://mock.apiforge.local';
  const parsed = new URL(isMockPath ? `${dummyOrigin}${rawUrl.trim()}` : rawUrl.trim());

  for (const row of params || []) {
    if (row.enabled && row.key.trim()) {
      parsed.searchParams.append(row.key.trim(), row.value ?? '');
    }
  }

  if (auth?.type === 'apikey' && auth.apiKeyIn === 'query' && auth.apiKeyName?.trim()) {
    parsed.searchParams.set(auth.apiKeyName.trim(), auth.apiKeyValue ?? '');
  }

  return isMockPath ? `${parsed.pathname}${parsed.search}` : parsed.toString();
}

function buildHeadersAndBody(payload: ExecuteRequestPayload): {
  headers: Record<string, string>;
  bodyBuffer?: Buffer;
} {
  const headers: Record<string, string> = {};

  for (const row of payload.headers || []) {
    if (row.enabled && row.key.trim()) {
      const cleanKey = row.key.trim();
      if (/^[\w-]+$/.test(cleanKey)) {
        headers[cleanKey] = String(row.value ?? '').replace(/[\r\n]/g, '');
      }
    }
  }

  // Apply authentication
  const auth = payload.auth;
  if (auth) {
    if (auth.type === 'bearer' && auth.token) {
      headers['Authorization'] = `Bearer ${auth.token.replace(/[\r\n]/g, '')}`;
    } else if (auth.type === 'basic') {
      const encoded = Buffer.from(`${auth.username ?? ''}:${auth.password ?? ''}`, 'utf8').toString('base64');
      headers['Authorization'] = `Basic ${encoded}`;
    } else if (auth.type === 'apikey' && auth.apiKeyIn !== 'query' && auth.apiKeyName?.trim()) {
      headers[auth.apiKeyName.trim()] = (auth.apiKeyValue ?? '').replace(/[\r\n]/g, '');
    } else if (auth.type === 'custom' && auth.customHeaderName?.trim()) {
      headers[auth.customHeaderName.trim()] = (auth.customHeaderValue ?? '').replace(/[\r\n]/g, '');
    }
  }

  if (!Object.keys(headers).some((k) => k.toLowerCase() === 'user-agent')) {
    headers['User-Agent'] = 'APIForge-Studio/1.0';
  }

  const method = payload.method;
  if (method === 'GET' || method === 'HEAD') {
    return { headers };
  }

  const body = payload.body;
  if (!body || body.mode === 'none') {
    return { headers };
  }

  const hasContentType = Object.keys(headers).some((k) => k.toLowerCase() === 'content-type');

  if (body.mode === 'json') {
    if (!hasContentType) headers['Content-Type'] = 'application/json';
    return { headers, bodyBuffer: Buffer.from(body.raw ?? '', 'utf8') };
  }

  if (body.mode === 'raw') {
    if (!hasContentType) headers['Content-Type'] = 'text/plain; charset=utf-8';
    return { headers, bodyBuffer: Buffer.from(body.raw ?? '', 'utf8') };
  }

  if (body.mode === 'urlencoded') {
    const usp = new URLSearchParams();
    for (const row of body.formRows || []) {
      if (row.enabled && row.key.trim()) {
        usp.append(row.key.trim(), row.value ?? '');
      }
    }
    if (!hasContentType) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    return { headers, bodyBuffer: Buffer.from(usp.toString(), 'utf8') };
  }

  if (body.mode === 'multipart') {
    const boundary = `----APIForgeBoundary${Date.now().toString(16)}`;
    const chunks: string[] = [];
    for (const row of body.formRows || []) {
      if (row.enabled && row.key.trim()) {
        const safeName = row.key.trim().replace(/"/g, '\\"');
        chunks.push(`--${boundary}\r\nContent-Disposition: form-data; name="${safeName}"\r\n\r\n${row.value ?? ''}\r\n`);
      }
    }
    chunks.push(`--${boundary}--\r\n`);
    headers['Content-Type'] = `multipart/form-data; boundary=${boundary}`;
    return { headers, bodyBuffer: Buffer.from(chunks.join(''), 'utf8') };
  }

  return { headers };
}

function isRasterImageContentType(ct: string): boolean {
  const lower = ct.toLowerCase();
  return (
    lower.includes('image/png') ||
    lower.includes('image/jpeg') ||
    lower.includes('image/jpg') ||
    lower.includes('image/gif') ||
    lower.includes('image/webp')
  );
}

function sendSingleHttpRequest(
  targetUrl: URL,
  method: HttpMethod,
  headers: Record<string, string>,
  bodyBuffer: Buffer | undefined,
  timeoutMs: number,
  verifyTls: boolean,
  signal: AbortSignal
): Promise<{
  status: number;
  statusText: string;
  headers: Record<string, string>;
  bodyBuffer: Buffer;
}> {
  return new Promise((resolve, reject) => {
    const isHttps = targetUrl.protocol === 'https:';
    const transport = isHttps ? https : http;

    const reqHeaders = { ...headers };
    if (bodyBuffer && bodyBuffer.length > 0) {
      reqHeaders['Content-Length'] = String(bodyBuffer.length);
    }

    const agent = isHttps
      ? new https.Agent({
          rejectUnauthorized: verifyTls,
          keepAlive: false,
        })
      : undefined;

    const req = transport.request(
      {
        protocol: targetUrl.protocol,
        hostname: targetUrl.hostname,
        port: targetUrl.port || (isHttps ? 443 : 80),
        path: `${targetUrl.pathname}${targetUrl.search}`,
        method,
        headers: reqHeaders,
        agent,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let totalBytes = 0;

        res.on('data', (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > MAX_RESPONSE_BYTES) {
            req.destroy();
            reject(
              Object.assign(new Error(`Response exceeded ${MAX_RESPONSE_BYTES / (1024 * 1024)} MB safety limit.`), {
                category: 'application',
              })
            );
            return;
          }
          chunks.push(chunk);
        });

        res.on('end', () => {
          const outHeaders: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.headers)) {
            if (Array.isArray(v)) outHeaders[k] = v.join(', ');
            else if (typeof v === 'string') outHeaders[k] = v;
          }
          resolve({
            status: res.statusCode ?? 0,
            statusText: res.statusMessage || '',
            headers: outHeaders,
            bodyBuffer: Buffer.concat(chunks),
          });
        });

        res.on('error', (err) => reject(err));
      }
    );

    const onAbort = () => {
      req.destroy();
      reject(Object.assign(new Error('Request cancelled by user.'), { category: 'cancelled' }));
    };

    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });

    req.on('timeout', () => {
      req.destroy();
      reject(Object.assign(new Error(`Request timed out after ${timeoutMs} ms.`), { category: 'timeout' }));
    });

    req.on('error', (err: NodeJS.ErrnoException) => {
      signal.removeEventListener('abort', onAbort);
      const code = err.code || '';
      if (
        code.includes('CERT') ||
        code.includes('TLS') ||
        code.includes('SSL') ||
        code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
        code === 'DEPTH_ZERO_SELF_SIGNED_CERT'
      ) {
        reject(
          Object.assign(new Error(`TLS certificate verification failed (${code}): ${err.message}`), {
            category: 'tls',
          })
        );
        return;
      }
      reject(
        Object.assign(new Error(`Network connection failed (${code || 'NETWORK'}): ${err.message}`), {
          category: 'connection',
        })
      );
    });

    req.on('close', () => {
      signal.removeEventListener('abort', onAbort);
      agent?.destroy();
    });

    if (bodyBuffer && bodyBuffer.length > 0) {
      req.write(bodyBuffer);
    }
    req.end();
  });
}

export async function executeHttpRequest(payload: ExecuteRequestPayload): Promise<ExecuteResponsePayload> {
  const start = performance.now();
  const method = payload.method;

  if (!ALLOWED_METHODS.has(method)) {
    return {
      ok: false,
      targetType: 'external',
      finalUrl: payload.url,
      status: null,
      statusText: 'Invalid Method',
      durationMs: Math.round(performance.now() - start),
      sizeBytes: 0,
      headers: {},
      contentType: '',
      body: '',
      errorCategory: 'invalid_request',
      errorMessage: `Unsupported HTTP method: ${method}`,
    };
  }

  let finalUrl: string;
  try {
    finalUrl = buildFinalUrl(payload.url, payload.params, payload.auth);
  } catch (err) {
    return {
      ok: false,
      targetType: 'external',
      finalUrl: payload.url,
      status: null,
      statusText: 'Invalid URL',
      durationMs: Math.round(performance.now() - start),
      sizeBytes: 0,
      headers: {},
      contentType: '',
      body: '',
      errorCategory: 'invalid_request',
      errorMessage: err instanceof Error ? err.message : 'Invalid URL',
    };
  }

  const { headers, bodyBuffer } = buildHeadersAndBody(payload);

  // Isolated Local Mock Server path — handled directly in-process without opening loopback sockets
  if (finalUrl.startsWith('/mock-server/')) {
    const controller = new AbortController();
    inFlightRequests.set(payload.requestId, controller);
    try {
      const mockResult = await dispatchMockRequest({
        method,
        fullMockPath: finalUrl,
        headers,
        body: bodyBuffer ? bodyBuffer.toString('utf8') : '',
        signal: controller.signal,
      });
      return {
        ok: mockResult.status >= 200 && mockResult.status < 400,
        targetType: 'mock',
        finalUrl,
        status: mockResult.status,
        statusText: mockResult.statusText,
        durationMs: mockResult.durationMs,
        sizeBytes: Buffer.byteLength(mockResult.body, 'utf8'),
        headers: mockResult.headers,
        contentType: mockResult.headers['content-type'] || 'application/json',
        body: mockResult.body,
        errorCategory: mockResult.status >= 400 ? 'http_error' : undefined,
      };
    } catch (err) {
      const category = (err as { category?: ExecuteResponsePayload['errorCategory'] })?.category || 'application';
      return {
        ok: false,
        targetType: 'mock',
        finalUrl,
        status: null,
        statusText: category === 'cancelled' ? 'Cancelled' : 'Mock Error',
        durationMs: Math.round(performance.now() - start),
        sizeBytes: 0,
        headers: {},
        contentType: '',
        body: '',
        errorCategory: category,
        errorMessage: err instanceof Error ? err.message : 'Mock execution error',
      };
    } finally {
      inFlightRequests.delete(payload.requestId);
    }
  }

  // Real External HTTP Request
  const controller = new AbortController();
  inFlightRequests.set(payload.requestId, controller);
  const timeoutMs = Math.max(1000, Math.min(payload.timeoutMs || 15000, 120000));
  const maxRedirects = payload.followRedirects ? Math.max(0, Math.min(payload.maxRedirects ?? 5, 15)) : 0;
  const verifyTls = payload.verifyTls !== false;

  try {
    let currentUrl = await assertSafeExternalUrl(finalUrl);
    let currentMethod: HttpMethod = method;
    let currentBody = bodyBuffer;
    let redirectCount = 0;

    let response = await sendSingleHttpRequest(
      currentUrl,
      currentMethod,
      headers,
      currentBody,
      timeoutMs,
      verifyTls,
      controller.signal
    );

    while (
      payload.followRedirects &&
      redirectCount < maxRedirects &&
      [301, 302, 303, 307, 308].includes(response.status) &&
      response.headers['location']
    ) {
      const nextUrlStr = new URL(response.headers['location'], currentUrl).toString();
      currentUrl = await assertSafeExternalUrl(nextUrlStr);
      redirectCount += 1;
      if (response.status === 303 || ((response.status === 301 || response.status === 302) && currentMethod === 'POST')) {
        currentMethod = 'GET';
        currentBody = undefined;
      }
      response = await sendSingleHttpRequest(
        currentUrl,
        currentMethod,
        headers,
        currentBody,
        timeoutMs,
        verifyTls,
        controller.signal
      );
    }

    const durationMs = Math.round(performance.now() - start);
    const contentType = response.headers['content-type'] || 'text/plain';
    const isImage = isRasterImageContentType(contentType);
    const bodyString = isImage ? response.bodyBuffer.toString('base64') : response.bodyBuffer.toString('utf8');

    return {
      ok: response.status >= 200 && response.status < 400,
      targetType: 'external',
      finalUrl: currentUrl.toString(),
      status: response.status,
      statusText: response.statusText || http.STATUS_CODES[response.status] || '',
      durationMs,
      sizeBytes: response.bodyBuffer.length,
      headers: response.headers,
      contentType,
      body: bodyString,
      isBase64: isImage,
      redirected: redirectCount > 0,
      redirectCount,
      errorCategory: response.status >= 400 ? 'http_error' : undefined,
      tlsWarning: !verifyTls && currentUrl.protocol === 'https:',
    };
  } catch (err) {
    const durationMs = Math.round(performance.now() - start);
    const category = (err as { category?: ExecuteResponsePayload['errorCategory'] })?.category || 'application';
    return {
      ok: false,
      targetType: 'external',
      finalUrl,
      status: null,
      statusText: category === 'cancelled' ? 'Cancelled' : 'Request Failed',
      durationMs,
      sizeBytes: 0,
      headers: {},
      contentType: '',
      body: '',
      errorCategory: category,
      errorMessage: err instanceof Error ? err.message : 'Unexpected HTTP execution error',
    };
  } finally {
    inFlightRequests.delete(payload.requestId);
  }
}
