import type { ApiEnvironment, ApiRequestItem, AuthConfig, BodyConfig, HttpMethod, KeyValueRow } from '../types/apiforge';
import { buildEnvMap, resolveAuth, resolveBody, resolveKeyValueRows, resolveTemplateString } from './variables';

const VALID_METHODS = new Set<HttpMethod>(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);

function tokenizeShellCommand(cmd: string): string[] {
  // Normalize line continuations
  const normalized = cmd.replace(/\\\r?\n/g, ' ').trim();
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escape = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (escape) {
      current += ch;
      escape = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escape = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current) tokens.push(current);
  return tokens;
}

export function parseCurlCommand(curlText: string): Partial<ApiRequestItem> {
  const tokens = tokenizeShellCommand(curlText);
  if (tokens.length === 0) {
    throw new Error('Paste a cURL command to import.');
  }

  let idx = tokens[0].toLowerCase() === 'curl' ? 1 : 0;
  let method: HttpMethod | null = null;
  let rawUrl = '';
  const headers: KeyValueRow[] = [];
  const params: KeyValueRow[] = [];
  const auth: AuthConfig = { type: 'none' };
  const dataChunks: string[] = [];
  let isUrlEncoded = false;
  let isMultipart = false;
  const formRows: KeyValueRow[] = [];

  while (idx < tokens.length) {
    const tok = tokens[idx];
    if (tok === '-X' || tok === '--request') {
      const m = (tokens[++idx] || 'GET').toUpperCase() as HttpMethod;
      method = VALID_METHODS.has(m) ? m : 'GET';
    } else if (tok === '-H' || tok === '--header') {
      const headerStr = tokens[++idx] || '';
      const sep = headerStr.indexOf(':');
      if (sep > 0) {
        const key = headerStr.slice(0, sep).trim();
        const value = headerStr.slice(sep + 1).trim();
        if (key.toLowerCase() === 'authorization' && value.startsWith('Bearer ')) {
          auth.type = 'bearer';
          auth.token = value.slice(7).trim();
        } else {
          headers.push({ id: `h-${Date.now()}-${headers.length}`, key, value, enabled: true });
        }
      }
    } else if (tok === '-u' || tok === '--user') {
      const creds = tokens[++idx] || '';
      const colon = creds.indexOf(':');
      auth.type = 'basic';
      auth.username = colon >= 0 ? creds.slice(0, colon) : creds;
      auth.password = colon >= 0 ? creds.slice(colon + 1) : '';
    } else if (tok === '-d' || tok === '--data' || tok === '--data-raw' || tok === '--data-binary') {
      dataChunks.push(tokens[++idx] || '');
    } else if (tok === '--data-urlencode') {
      isUrlEncoded = true;
      const pair = tokens[++idx] || '';
      const eq = pair.indexOf('=');
      formRows.push({
        id: `f-${Date.now()}-${formRows.length}`,
        key: eq >= 0 ? pair.slice(0, eq) : pair,
        value: eq >= 0 ? pair.slice(eq + 1) : '',
        enabled: true,
      });
    } else if (tok === '-F' || tok === '--form') {
      isMultipart = true;
      const pair = tokens[++idx] || '';
      const eq = pair.indexOf('=');
      formRows.push({
        id: `f-${Date.now()}-${formRows.length}`,
        key: eq >= 0 ? pair.slice(0, eq) : pair,
        value: eq >= 0 ? pair.slice(eq + 1) : '',
        enabled: true,
      });
    } else if (tok === '-I' || tok === '--head') {
      method = 'HEAD';
    } else if (tok === '--url') {
      rawUrl = tokens[++idx] || '';
    } else if (!tok.startsWith('-') && !rawUrl) {
      rawUrl = tok;
    }
    idx++;
  }

  if (!rawUrl) {
    throw new Error('Could not find a target URL in the cURL command.');
  }

  // Extract query parameters cleanly
  let cleanUrl = rawUrl;
  try {
    const isMock = rawUrl.startsWith('/mock-server/');
    const parsed = new URL(isMock ? `http://mock.apiforge.local${rawUrl}` : rawUrl);
    parsed.searchParams.forEach((v, k) => {
      params.push({ id: `p-${Date.now()}-${params.length}`, key: k, value: v, enabled: true });
    });
    parsed.search = '';
    cleanUrl = isMock ? parsed.pathname : parsed.toString();
  } catch {
    // Keep template URL intact
  }

  const combinedData = dataChunks.join('&');
  if (!method) {
    method = combinedData || formRows.length > 0 ? 'POST' : 'GET';
  }

  let body: BodyConfig = { mode: 'none', raw: '', formRows: [] };
  if (isMultipart) {
    body = { mode: 'multipart', raw: '', formRows };
  } else if (isUrlEncoded) {
    body = { mode: 'urlencoded', raw: '', formRows };
  } else if (combinedData) {
    try {
      const parsedJson = JSON.parse(combinedData);
      body = { mode: 'json', raw: JSON.stringify(parsedJson, null, 2), formRows: [] };
    } catch {
      body = { mode: 'raw', raw: combinedData, formRows: [] };
    }
  }

  return {
    name: `Imported ${method} ${cleanUrl.split('/').filter(Boolean).pop() || 'Request'}`,
    method,
    url: cleanUrl,
    params,
    headers,
    auth,
    body,
  };
}

function escapeShellSingle(val: string): string {
  return val.replace(/'/g, `'\\''`);
}

export function generateCurlCommand(
  req: ApiRequestItem,
  env: ApiEnvironment | null | undefined,
  includeSecrets = false
): string {
  const envMap = buildEnvMap(env);
  if (!includeSecrets && env) {
    for (const v of env.variables) {
      if (v.secret && v.key.trim()) {
        envMap[v.key.trim()] = `<${v.key.trim()}>`;
      }
    }
  }

  const resolvedUrl = resolveTemplateString(req.url.trim(), envMap);
  const resolvedParams = resolveKeyValueRows(req.params || [], envMap);
  const resolvedHeaders = resolveKeyValueRows(req.headers || [], envMap);
  const resolvedAuth = resolveAuth(req.auth, envMap);
  const resolvedBody = resolveBody(req.body, envMap);

  let fullUrl = resolvedUrl;
  try {
    const isMock = resolvedUrl.startsWith('/mock-server/');
    const parsed = new URL(isMock ? `http://localhost:3000${resolvedUrl}` : resolvedUrl);
    for (const p of resolvedParams) {
      if (p.enabled && p.key.trim()) {
        parsed.searchParams.append(p.key.trim(), p.value ?? '');
      }
    }
    if (resolvedAuth.type === 'apikey' && resolvedAuth.apiKeyIn === 'query' && resolvedAuth.apiKeyName?.trim()) {
      parsed.searchParams.set(
        resolvedAuth.apiKeyName.trim(),
        includeSecrets ? resolvedAuth.apiKeyValue || '' : '<API_KEY>'
      );
    }
    fullUrl = parsed.toString();
  } catch {
    // Keep as-is
  }

  const lines: string[] = [`curl -X ${req.method} '${escapeShellSingle(fullUrl)}'`];

  for (const h of resolvedHeaders) {
    if (h.enabled && h.key.trim()) {
      const isSensitive = /^(authorization|x-api-key|cookie)$/i.test(h.key.trim());
      const val = isSensitive && !includeSecrets ? '<REDACTED>' : h.value;
      lines.push(`  -H '${escapeShellSingle(`${h.key.trim()}: ${val}`)}'`);
    }
  }

  if (resolvedAuth.type === 'bearer' && resolvedAuth.token) {
    const tok = includeSecrets ? resolvedAuth.token : '<BEARER_TOKEN>';
    lines.push(`  -H 'Authorization: Bearer ${escapeShellSingle(tok)}'`);
  } else if (resolvedAuth.type === 'basic') {
    const user = resolvedAuth.username || '';
    const pass = includeSecrets ? resolvedAuth.password || '' : '<PASSWORD>';
    lines.push(`  -u '${escapeShellSingle(`${user}:${pass}`)}'`);
  } else if (resolvedAuth.type === 'apikey' && resolvedAuth.apiKeyIn !== 'query' && resolvedAuth.apiKeyName) {
    const val = includeSecrets ? resolvedAuth.apiKeyValue || '' : '<API_KEY>';
    lines.push(`  -H '${escapeShellSingle(`${resolvedAuth.apiKeyName}: ${val}`)}'`);
  } else if (resolvedAuth.type === 'custom' && resolvedAuth.customHeaderName) {
    const val = includeSecrets ? resolvedAuth.customHeaderValue || '' : '<REDACTED>';
    lines.push(`  -H '${escapeShellSingle(`${resolvedAuth.customHeaderName}: ${val}`)}'`);
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    if (resolvedBody.mode === 'json' && resolvedBody.raw.trim()) {
      lines.push(`  -H 'Content-Type: application/json'`);
      lines.push(`  -d '${escapeShellSingle(resolvedBody.raw)}'`);
    } else if (resolvedBody.mode === 'raw' && resolvedBody.raw.trim()) {
      lines.push(`  -d '${escapeShellSingle(resolvedBody.raw)}'`);
    } else if (resolvedBody.mode === 'urlencoded') {
      for (const row of resolvedBody.formRows || []) {
        if (row.enabled && row.key.trim()) {
          lines.push(`  --data-urlencode '${escapeShellSingle(`${row.key}=${row.value}`)}'`);
        }
      }
    } else if (resolvedBody.mode === 'multipart') {
      for (const row of resolvedBody.formRows || []) {
        if (row.enabled && row.key.trim()) {
          lines.push(`  -F '${escapeShellSingle(`${row.key}=${row.value}`)}'`);
        }
      }
    }
  }

  return lines.join(' \\\n');
}
