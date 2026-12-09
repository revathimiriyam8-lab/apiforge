import type { ApiEnvironment, AuthConfig, BodyConfig, KeyValueRow } from '../types/apiforge';

export function buildEnvMap(env: ApiEnvironment | null | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!env) return map;
  if (env.baseUrl) {
    map['base_url'] = env.baseUrl;
  }
  for (const v of env.variables) {
    if (v.enabled && v.key.trim()) {
      map[v.key.trim()] = v.value;
    }
  }
  return map;
}

export function getSecretValues(env: ApiEnvironment | null | undefined, auth?: AuthConfig): string[] {
  const secrets: string[] = [];
  if (env) {
    for (const v of env.variables) {
      if (v.enabled && v.secret && v.value) {
        secrets.push(v.value);
      }
    }
  }
  if (auth) {
    if (auth.password) secrets.push(auth.password);
    if (auth.token) secrets.push(auth.token);
    if (auth.apiKeyValue) secrets.push(auth.apiKeyValue);
    if (auth.customHeaderValue) secrets.push(auth.customHeaderValue);
  }
  return secrets.filter((s) => s.length >= 3);
}

export function resolveTemplateString(input: string, envMap: Record<string, string>): string {
  if (!input) return input;
  return input.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, key) => {
    if (Object.prototype.hasOwnProperty.call(envMap, key)) {
      return envMap[key];
    }
    return match;
  });
}

export function findUnresolvedVariables(input: string, envMap: Record<string, string>): string[] {
  const missing: string[] = [];
  if (!input) return missing;
  const regex = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(input)) !== null) {
    const key = m[1];
    if (!Object.prototype.hasOwnProperty.call(envMap, key) && !missing.includes(key)) {
      missing.push(key);
    }
  }
  return missing;
}

export function resolveKeyValueRows(rows: KeyValueRow[], envMap: Record<string, string>): KeyValueRow[] {
  return rows.map((row) => ({
    ...row,
    key: resolveTemplateString(row.key, envMap),
    value: resolveTemplateString(row.value, envMap),
  }));
}

export function resolveAuth(auth: AuthConfig, envMap: Record<string, string>): AuthConfig {
  return {
    ...auth,
    username: auth.username ? resolveTemplateString(auth.username, envMap) : auth.username,
    password: auth.password ? resolveTemplateString(auth.password, envMap) : auth.password,
    token: auth.token ? resolveTemplateString(auth.token, envMap) : auth.token,
    apiKeyName: auth.apiKeyName ? resolveTemplateString(auth.apiKeyName, envMap) : auth.apiKeyName,
    apiKeyValue: auth.apiKeyValue ? resolveTemplateString(auth.apiKeyValue, envMap) : auth.apiKeyValue,
    customHeaderName: auth.customHeaderName ? resolveTemplateString(auth.customHeaderName, envMap) : auth.customHeaderName,
    customHeaderValue: auth.customHeaderValue ? resolveTemplateString(auth.customHeaderValue, envMap) : auth.customHeaderValue,
  };
}

export function resolveBody(body: BodyConfig, envMap: Record<string, string>): BodyConfig {
  return {
    ...body,
    raw: resolveTemplateString(body.raw, envMap),
    formRows: resolveKeyValueRows(body.formRows || [], envMap),
  };
}

export function buildPreviewUrl(urlTemplate: string, params: KeyValueRow[], env: ApiEnvironment | null | undefined, auth?: AuthConfig): string {
  const envMap = buildEnvMap(env);
  const resolvedBase = resolveTemplateString(urlTemplate.trim(), envMap);
  if (!resolvedBase) return '';

  const activeParams = (params || [])
    .filter((p) => p.enabled && p.key.trim())
    .map((p) => [resolveTemplateString(p.key.trim(), envMap), resolveTemplateString(p.value ?? '', envMap)] as const);

  const authQueryParam =
    auth?.type === 'apikey' && auth.apiKeyIn === 'query' && auth.apiKeyName?.trim()
      ? [resolveTemplateString(auth.apiKeyName.trim(), envMap), '[API_KEY]'] as const
      : null;

  try {
    const isMock = resolvedBase.startsWith('/mock-server/');
    const parsed = new URL(isMock ? `http://mock.apiforge.local${resolvedBase}` : resolvedBase);
    for (const [k, v] of activeParams) {
      parsed.searchParams.append(k, v);
    }
    if (authQueryParam) {
      parsed.searchParams.set(authQueryParam[0], authQueryParam[1]);
    }
    return isMock ? `${parsed.pathname}${parsed.search}` : parsed.toString();
  } catch {
    const queryStr = activeParams.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
    if (!queryStr) return resolvedBase;
    return `${resolvedBase}${resolvedBase.includes('?') ? '&' : '?'}${queryStr}`;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
