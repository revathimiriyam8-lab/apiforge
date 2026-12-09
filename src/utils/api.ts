import type {
  ApiCollection,
  ApiEnvironment,
  ApiSettings,
  AuthStatusResponse,
  AuthUser,
  BackupRecord,
  DocPage,
  ExecuteRequestPayload,
  ExecuteResponsePayload,
  HistoryEntry,
  MockRequestLog,
  MockServerConfig,
} from '../types/apiforge';

// In-memory session token only (never persisted in localStorage or sessionStorage)
let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token;
}

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const authHeaders: Record<string, string> = inMemoryAuthToken
    ? { Authorization: `Bearer ${inMemoryAuthToken}` }
    : {};
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface BootstrapData {
  collections: ApiCollection[];
  environments: ApiEnvironment[];
  history: HistoryEntry[];
  mocks: MockServerConfig[];
  mockLogs: MockRequestLog[];
  settings: ApiSettings;
  backups: BackupRecord[];
}

export const api = {
  bootstrap: () => jsonFetch<BootstrapData>('/api/bootstrap'),

  execute: (payload: ExecuteRequestPayload) =>
    jsonFetch<{ response: ExecuteResponsePayload; historyEntry: HistoryEntry; history: HistoryEntry[] }>(
      '/api/execute',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  cancelExecution: (requestId: string) =>
    jsonFetch<{ cancelled: boolean }>('/api/execute/cancel', {
      method: 'POST',
      body: JSON.stringify({ requestId }),
    }),

  saveCollection: (col: ApiCollection) =>
    jsonFetch<ApiCollection>(`/api/collections/${encodeURIComponent(col.id)}`, {
      method: 'PUT',
      body: JSON.stringify(col),
    }),

  createCollection: (col: Partial<ApiCollection>) =>
    jsonFetch<ApiCollection>('/api/collections', {
      method: 'POST',
      body: JSON.stringify(col),
    }),

  deleteCollection: (id: string) =>
    jsonFetch<{ deleted: boolean }>(`/api/collections/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  saveEnvironment: (env: ApiEnvironment) =>
    jsonFetch<ApiEnvironment>(`/api/environments/${encodeURIComponent(env.id)}`, {
      method: 'PUT',
      body: JSON.stringify(env),
    }),

  createEnvironment: (env: Partial<ApiEnvironment>) =>
    jsonFetch<ApiEnvironment>('/api/environments', {
      method: 'POST',
      body: JSON.stringify(env),
    }),

  deleteEnvironment: (id: string) =>
    jsonFetch<{ deleted: boolean }>(`/api/environments/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  clearHistory: () => jsonFetch<{ cleared: boolean }>('/api/history', { method: 'DELETE' }),

  getDoc: (collectionId: string) => jsonFetch<DocPage>(`/api/docs/${encodeURIComponent(collectionId)}`),

  saveDoc: (collectionId: string, markdown: string) =>
    jsonFetch<DocPage>(`/api/docs/${encodeURIComponent(collectionId)}`, {
      method: 'PUT',
      body: JSON.stringify({ markdown }),
    }),

  saveMocks: (mocks: MockServerConfig[]) =>
    jsonFetch<MockServerConfig[]>('/api/mocks', {
      method: 'PUT',
      body: JSON.stringify(mocks),
    }),

  listMockLogs: (serverId?: string) =>
    jsonFetch<MockRequestLog[]>(serverId ? `/api/mock-logs?serverId=${encodeURIComponent(serverId)}` : '/api/mock-logs'),

  clearMockLogs: (serverId?: string) =>
    jsonFetch<{ cleared: boolean }>(
      serverId ? `/api/mock-logs?serverId=${encodeURIComponent(serverId)}` : '/api/mock-logs',
      { method: 'DELETE' }
    ),

  saveSettings: (settings: Partial<ApiSettings>) =>
    jsonFetch<ApiSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  createBackup: () => jsonFetch<BackupRecord>('/api/backups', { method: 'POST' }),

  restoreBackup: (id: string) =>
    jsonFetch<{
      restored: { collections: number; environments: number; mocks: number };
      collections: ApiCollection[];
      environments: ApiEnvironment[];
      mocks: MockServerConfig[];
      settings: ApiSettings;
    }>(`/api/backups/${encodeURIComponent(id)}/restore`, { method: 'POST' }),

  health: () =>
    jsonFetch<{ ok: boolean; engine: string; database: string; storageDir: string }>('/api/health'),

  validateJson: (payload: string, schema?: string) =>
    jsonFetch<{ valid: boolean; formatted?: string; errorType?: string; message?: string }>(
      '/api/validate/json',
      {
        method: 'POST',
        body: JSON.stringify({ payload, schema }),
      }
    ),

  importOpenApi: (content: string) =>
    jsonFetch<ApiCollection>('/api/import/openapi', {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),

  importCurl: (command: string) =>
    jsonFetch<Partial<import('../types/apiforge').ApiRequestItem>>('/api/import/curl', {
      method: 'POST',
      body: JSON.stringify({ command }),
    }),

  authStatus: () => jsonFetch<AuthStatusResponse>('/api/auth/status'),

  authRegister: (name: string, email: string, password: string) =>
    jsonFetch<{ authenticated: boolean; hasUsers: boolean; user: AuthUser; token: string }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify({ name, email, password }),
      }
    ),

  authLogin: (email: string, password: string) =>
    jsonFetch<{ authenticated: boolean; hasUsers: boolean; user: AuthUser; token: string }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }
    ),

  authLogout: () =>
    jsonFetch<{ loggedOut: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),
};
