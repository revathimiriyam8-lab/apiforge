import fs from 'node:fs';
import path from 'node:path';
import type {
  ApiCollection,
  ApiEnvironment,
  ApiSettings,
  BackupRecord,
  DocPage,
  HistoryEntry,
  MockRequestLog,
  MockServerConfig,
} from '../src/types/apiforge.ts';

const PROJECT_ROOT = path.resolve(process.cwd(), 'APIForgeProjects');
const DIRS = {
  root: PROJECT_ROOT,
  collections: path.join(PROJECT_ROOT, 'collections'),
  environments: path.join(PROJECT_ROOT, 'environments'),
  history: path.join(PROJECT_ROOT, 'history'),
  documentation: path.join(PROJECT_ROOT, 'documentation'),
  mocks: path.join(PROJECT_ROOT, 'mocks'),
  backups: path.join(PROJECT_ROOT, 'backups'),
};

const SETTINGS_FILE = path.join(PROJECT_ROOT, 'settings.json');
const HISTORY_FILE = path.join(DIRS.history, 'history.json');
const MOCKS_FILE = path.join(DIRS.mocks, 'mocks.json');
const MOCK_LOGS_FILE = path.join(DIRS.mocks, 'request-logs.json');

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
  if (!cleaned) {
    throw new Error('Invalid identifier');
  }
  return cleaned;
}

function safePath(baseDir: string, filename: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, filename);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Path escapes allowed project directory');
  }
  return resolvedTarget;
}

function atomicWriteJson(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const DEFAULT_SETTINGS: ApiSettings = {
  theme: 'dark',
  defaultTimeoutMs: 15000,
  verifyTls: true,
  followRedirects: true,
  maxRedirects: 5,
  maxHistoryEntries: 200,
  storeSensitiveInHistory: false,
  projectDir: 'APIForgeProjects',
};

function seedInitialData(): void {
  Object.values(DIRS).forEach((dir) => fs.mkdirSync(dir, { recursive: true }));

  if (!fs.existsSync(SETTINGS_FILE)) {
    atomicWriteJson(SETTINGS_FILE, DEFAULT_SETTINGS);
  }

  const existingCollections = fs.readdirSync(DIRS.collections).filter((f) => f.endsWith('.json'));
  if (existingCollections.length === 0) {
    const now = new Date().toISOString();

    const publicSuite: ApiCollection = {
      id: 'public-http-suite',
      name: 'Public HTTP Inspection Suite',
      description: 'Real external HTTP endpoints for verifying methods, JSON payloads, query parameters, and assertions.',
      baseUrl: '{{base_url}}',
      folders: [
        { id: 'folder-json', name: 'JSON Placeholder', description: 'Live REST resource endpoints' },
        { id: 'folder-httpbin', name: 'HTTP Inspection', description: 'Echo and status verification endpoints' },
      ],
      requests: [
        {
          id: 'req-list-users',
          name: 'List Users',
          description: 'Fetch user records from the live JSONPlaceholder REST endpoint.',
          folderId: 'folder-json',
          method: 'GET',
          url: '{{base_url}}/users',
          params: [{ id: 'p-1', key: '_limit', value: '5', enabled: true, description: 'Max records returned' }],
          headers: [{ id: 'h-1', key: 'Accept', value: 'application/json', enabled: true }],
          auth: { type: 'none' },
          body: { mode: 'none', raw: '', formRows: [] },
          assertions: [
            { id: 'a-1', enabled: true, type: 'status_equals', target: 'status', expected: '200' },
            { id: 'a-2', enabled: true, type: 'time_below', target: 'time', expected: '4000' },
            { id: 'a-3', enabled: true, type: 'header_exists', target: 'content-type', expected: '' },
          ],
          testScript: 'expect status == 200\nexpect header content-type contains json',
          updatedAt: now,
        },
        {
          id: 'req-get-post',
          name: 'Get Single Post',
          description: 'Retrieve a specific post using the active environment user_id variable.',
          folderId: 'folder-json',
          method: 'GET',
          url: '{{base_url}}/posts/{{user_id}}',
          params: [],
          headers: [{ id: 'h-2', key: 'Accept', value: 'application/json', enabled: true }],
          auth: { type: 'none' },
          body: { mode: 'none', raw: '', formRows: [] },
          assertions: [
            { id: 'a-4', enabled: true, type: 'status_equals', target: 'status', expected: '200' },
            { id: 'a-5', enabled: true, type: 'json_exists', target: '$.title', expected: '' },
          ],
          testScript: 'expect status == 200\nexpect json $.id == 1',
          updatedAt: now,
        },
        {
          id: 'req-create-post',
          name: 'Create Post (JSON)',
          description: 'Send a structured JSON payload via POST and verify the created resource.',
          folderId: 'folder-json',
          method: 'POST',
          url: '{{base_url}}/posts',
          params: [],
          headers: [
            { id: 'h-3', key: 'Content-Type', value: 'application/json', enabled: true },
            { id: 'h-4', key: 'Accept', value: 'application/json', enabled: true },
          ],
          auth: { type: 'none' },
          body: {
            mode: 'json',
            raw: JSON.stringify(
              {
                title: 'APIForge integration test',
                body: 'Verifying live JSON POST execution and header serialization.',
                userId: 1,
              },
              null,
              2
            ),
            formRows: [],
          },
          assertions: [
            { id: 'a-6', enabled: true, type: 'status_equals', target: 'status', expected: '201' },
            { id: 'a-7', enabled: true, type: 'json_equals', target: '$.title', expected: 'APIForge integration test' },
          ],
          testScript: 'expect status == 201\nexpect json $.userId == 1',
          updatedAt: now,
        },
        {
          id: 'req-httpbin-anything',
          name: 'Echo Request Details',
          description: 'Inspect echoed query params, headers, and JSON body via httpbin.org.',
          folderId: 'folder-httpbin',
          method: 'POST',
          url: '{{httpbin_url}}/anything',
          params: [{ id: 'p-2', key: 'trace', value: 'apiforge', enabled: true }],
          headers: [
            { id: 'h-5', key: 'Content-Type', value: 'application/json', enabled: true },
            { id: 'h-6', key: 'X-Client-Studio', value: 'APIForge', enabled: true },
          ],
          auth: { type: 'none' },
          body: {
            mode: 'json',
            raw: JSON.stringify({ environment: 'development', check: true }, null, 2),
            formRows: [],
          },
          assertions: [
            { id: 'a-8', enabled: true, type: 'status_equals', target: 'status', expected: '200' },
            { id: 'a-9', enabled: true, type: 'json_equals', target: '$.args.trace', expected: 'apiforge' },
          ],
          testScript: 'expect status == 200',
          updatedAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    const mockSuite: ApiCollection = {
      id: 'local-mock-suite',
      name: 'Local Mock Commerce API',
      description: 'Targets the isolated local APIForge mock server without making external network calls.',
      baseUrl: '{{mock_base_url}}',
      folders: [{ id: 'folder-mock-core', name: 'Mock Endpoints', description: 'Isolated local mock routes' }],
      requests: [
        {
          id: 'req-mock-health',
          name: 'Mock Health Check',
          description: 'Check local isolated mock server availability.',
          folderId: 'folder-mock-core',
          method: 'GET',
          url: '{{mock_base_url}}/health',
          params: [],
          headers: [{ id: 'hm-1', key: 'Accept', value: 'application/json', enabled: true }],
          auth: { type: 'none' },
          body: { mode: 'none', raw: '', formRows: [] },
          assertions: [
            { id: 'am-1', enabled: true, type: 'status_equals', target: 'status', expected: '200' },
            { id: 'am-2', enabled: true, type: 'json_equals', target: '$.status', expected: 'ok' },
          ],
          testScript: 'expect status == 200\nexpect json $.isolated == true',
          updatedAt: now,
        },
        {
          id: 'req-mock-users',
          name: 'Mock List Accounts',
          description: 'Returns structured account fixtures from the local mock server.',
          folderId: 'folder-mock-core',
          method: 'GET',
          url: '{{mock_base_url}}/users',
          params: [{ id: 'pm-1', key: 'role', value: 'engineer', enabled: true }],
          headers: [{ id: 'hm-2', key: 'Accept', value: 'application/json', enabled: true }],
          auth: { type: 'none' },
          body: { mode: 'none', raw: '', formRows: [] },
          assertions: [
            { id: 'am-3', enabled: true, type: 'status_equals', target: 'status', expected: '200' },
            { id: 'am-4', enabled: true, type: 'json_exists', target: '$.data', expected: '' },
          ],
          testScript: 'expect status == 200\nexpect time < 500',
          updatedAt: now,
        },
        {
          id: 'req-mock-create-order',
          name: 'Mock Create Order',
          description: 'Test POST route matching and 201 JSON response on the isolated mock server.',
          folderId: 'folder-mock-core',
          method: 'POST',
          url: '{{mock_base_url}}/orders',
          params: [],
          headers: [{ id: 'hm-3', key: 'Content-Type', value: 'application/json', enabled: true }],
          auth: { type: 'none' },
          body: {
            mode: 'json',
            raw: JSON.stringify({ sku: 'AF-PRO-100', quantity: 2, currency: 'USD' }, null, 2),
            formRows: [],
          },
          assertions: [
            { id: 'am-5', enabled: true, type: 'status_equals', target: 'status', expected: '201' },
            { id: 'am-6', enabled: true, type: 'json_equals', target: '$.state', expected: 'accepted' },
          ],
          testScript: 'expect status == 201',
          updatedAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    atomicWriteJson(safePath(DIRS.collections, `${publicSuite.id}.json`), publicSuite);
    atomicWriteJson(safePath(DIRS.collections, `${mockSuite.id}.json`), mockSuite);
  }

  const existingEnvs = fs.readdirSync(DIRS.environments).filter((f) => f.endsWith('.json'));
  if (existingEnvs.length === 0) {
    const now = new Date().toISOString();
    const envs: ApiEnvironment[] = [
      {
        id: 'development',
        name: 'Development',
        kind: 'development',
        baseUrl: 'https://jsonplaceholder.typicode.com',
        variables: [
          { id: 'ev-1', key: 'base_url', value: 'https://jsonplaceholder.typicode.com', enabled: true, secret: false, description: 'Primary JSON REST endpoint' },
          { id: 'ev-2', key: 'httpbin_url', value: 'https://httpbin.org', enabled: true, secret: false, description: 'HTTP echo inspection host' },
          { id: 'ev-3', key: 'mock_base_url', value: '/mock-server/demo-commerce', enabled: true, secret: false, description: 'Isolated local mock server prefix' },
          { id: 'ev-4', key: 'user_id', value: '1', enabled: true, secret: false, description: 'Sample resource identifier' },
          { id: 'ev-5', key: 'api_token', value: 'local-dev-placeholder-token', enabled: true, secret: true, description: 'Stored locally only; excluded from exports by default' },
        ],
        updatedAt: now,
      },
      {
        id: 'testing',
        name: 'Testing',
        kind: 'testing',
        baseUrl: 'https://httpbin.org',
        variables: [
          { id: 'ev-10', key: 'base_url', value: 'https://jsonplaceholder.typicode.com', enabled: true, secret: false },
          { id: 'ev-11', key: 'httpbin_url', value: 'https://httpbin.org', enabled: true, secret: false },
          { id: 'ev-12', key: 'mock_base_url', value: '/mock-server/demo-commerce', enabled: true, secret: false },
          { id: 'ev-13', key: 'user_id', value: '2', enabled: true, secret: false },
        ],
        updatedAt: now,
      },
      {
        id: 'production',
        name: 'Production',
        kind: 'production',
        baseUrl: 'https://api.github.com',
        variables: [
          { id: 'ev-20', key: 'base_url', value: 'https://api.github.com', enabled: true, secret: false },
          { id: 'ev-21', key: 'httpbin_url', value: 'https://httpbin.org', enabled: true, secret: false },
          { id: 'ev-22', key: 'mock_base_url', value: '/mock-server/demo-commerce', enabled: true, secret: false },
          { id: 'ev-23', key: 'user_id', value: 'octocat', enabled: true, secret: false },
        ],
        updatedAt: now,
      },
    ];
    for (const env of envs) {
      atomicWriteJson(safePath(DIRS.environments, `${env.id}.json`), env);
    }
  }

  if (!fs.existsSync(MOCKS_FILE)) {
    const now = new Date().toISOString();
    const initialMocks: MockServerConfig[] = [
      {
        id: 'demo-commerce',
        name: 'Commerce Sandbox Mock',
        description: 'Isolated local mock endpoints for testing account lookups and order creation offline.',
        running: true,
        routes: [
          {
            id: 'mr-1',
            name: 'Health Check',
            method: 'GET',
            path: '/health',
            statusCode: 200,
            delayMs: 25,
            headers: [{ id: 'mrh-1', key: 'X-Mock-Service', value: 'demo-commerce', enabled: true }],
            body: JSON.stringify({ status: 'ok', isolated: true, service: 'Commerce Sandbox Mock' }, null, 2),
            enabled: true,
          },
          {
            id: 'mr-2',
            name: 'List Accounts',
            method: 'GET',
            path: '/users',
            statusCode: 200,
            delayMs: 40,
            headers: [{ id: 'mrh-2', key: 'Cache-Control', value: 'no-store', enabled: true }],
            body: JSON.stringify(
              {
                data: [
                  { id: 101, name: 'Elena Rostova', role: 'engineer', active: true },
                  { id: 102, name: 'Marcus Vance', role: 'architect', active: true },
                  { id: 103, name: 'Priya Nair', role: 'qa-lead', active: true },
                ],
                meta: { total: 3, source: 'local-mock' },
              },
              null,
              2
            ),
            enabled: true,
          },
          {
            id: 'mr-3',
            name: 'Get Account by ID',
            method: 'GET',
            path: '/users/:id',
            statusCode: 200,
            delayMs: 30,
            headers: [],
            body: JSON.stringify(
              {
                id: '{{$param.id}}',
                name: 'Account {{$param.id}}',
                role: 'engineer',
                permissions: ['read:orders', 'write:webhooks'],
              },
              null,
              2
            ),
            enabled: true,
          },
          {
            id: 'mr-4',
            name: 'Create Order',
            method: 'POST',
            path: '/orders',
            statusCode: 201,
            delayMs: 60,
            headers: [{ id: 'mrh-4', key: 'X-Order-Pipeline', value: 'sandbox', enabled: true }],
            body: JSON.stringify(
              {
                orderId: 'ord_local_88421',
                state: 'accepted',
                estimatedDispatchHours: 24,
              },
              null,
              2
            ),
            enabled: true,
          },
        ],
        createdAt: now,
        updatedAt: now,
      },
    ];
    atomicWriteJson(MOCKS_FILE, initialMocks);
  }

  if (!fs.existsSync(HISTORY_FILE)) {
    atomicWriteJson(HISTORY_FILE, []);
  }
  if (!fs.existsSync(MOCK_LOGS_FILE)) {
    atomicWriteJson(MOCK_LOGS_FILE, []);
  }
}

export function initStorage(): void {
  seedInitialData();
}

// Collections
export function listCollections(): ApiCollection[] {
  initStorage();
  const files = fs.readdirSync(DIRS.collections).filter((f) => f.endsWith('.json'));
  return files
    .map((file) => readJsonSafe<ApiCollection | null>(safePath(DIRS.collections, file), null))
    .filter((c): c is ApiCollection => c !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function saveCollection(collection: ApiCollection): ApiCollection {
  initStorage();
  const safeId = sanitizeId(collection.id);
  const next: ApiCollection = {
    ...collection,
    id: safeId,
    updatedAt: new Date().toISOString(),
    createdAt: collection.createdAt || new Date().toISOString(),
  };
  atomicWriteJson(safePath(DIRS.collections, `${safeId}.json`), next);
  return next;
}

export function deleteCollection(id: string): boolean {
  initStorage();
  const safeId = sanitizeId(id);
  const filePath = safePath(DIRS.collections, `${safeId}.json`);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
    return true;
  }
  return false;
}

// Environments
export function listEnvironments(): ApiEnvironment[] {
  initStorage();
  const files = fs.readdirSync(DIRS.environments).filter((f) => f.endsWith('.json'));
  return files
    .map((file) => readJsonSafe<ApiEnvironment | null>(safePath(DIRS.environments, file), null))
    .filter((e): e is ApiEnvironment => e !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function saveEnvironment(env: ApiEnvironment): ApiEnvironment {
  initStorage();
  const safeId = sanitizeId(env.id);
  const next: ApiEnvironment = {
    ...env,
    id: safeId,
    updatedAt: new Date().toISOString(),
  };
  atomicWriteJson(safePath(DIRS.environments, `${safeId}.json`), next);
  return next;
}

export function deleteEnvironment(id: string): boolean {
  initStorage();
  const safeId = sanitizeId(id);
  const filePath = safePath(DIRS.environments, `${safeId}.json`);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
    return true;
  }
  return false;
}

// History
export function listHistory(): HistoryEntry[] {
  initStorage();
  return readJsonSafe<HistoryEntry[]>(HISTORY_FILE, []);
}

export function appendHistory(entry: HistoryEntry): HistoryEntry[] {
  initStorage();
  const settings = getSettings();
  const current = listHistory();
  const next = [entry, ...current].slice(0, Math.max(10, Math.min(settings.maxHistoryEntries || 200, 1000)));
  atomicWriteJson(HISTORY_FILE, next);
  return next;
}

export function clearHistory(): void {
  initStorage();
  atomicWriteJson(HISTORY_FILE, []);
}

// Documentation
export function getDocPage(collectionId: string): DocPage {
  initStorage();
  const safeId = sanitizeId(collectionId);
  const filePath = safePath(DIRS.documentation, `${safeId}.json`);
  return readJsonSafe<DocPage>(filePath, {
    collectionId: safeId,
    markdown: '',
    updatedAt: new Date().toISOString(),
  });
}

export function saveDocPage(collectionId: string, markdown: string): DocPage {
  initStorage();
  const safeId = sanitizeId(collectionId);
  const page: DocPage = {
    collectionId: safeId,
    markdown,
    updatedAt: new Date().toISOString(),
  };
  atomicWriteJson(safePath(DIRS.documentation, `${safeId}.json`), page);
  return page;
}

// Mocks
export function listMocks(): MockServerConfig[] {
  initStorage();
  return readJsonSafe<MockServerConfig[]>(MOCKS_FILE, []);
}

export function saveMocks(mocks: MockServerConfig[]): MockServerConfig[] {
  initStorage();
  const sanitized = mocks.map((m) => ({
    ...m,
    id: sanitizeId(m.id),
    updatedAt: new Date().toISOString(),
  }));
  atomicWriteJson(MOCKS_FILE, sanitized);
  return sanitized;
}

export function listMockLogs(serverId?: string): MockRequestLog[] {
  initStorage();
  const logs = readJsonSafe<MockRequestLog[]>(MOCK_LOGS_FILE, []);
  return serverId ? logs.filter((l) => l.serverId === serverId) : logs;
}

export function appendMockLog(log: MockRequestLog): void {
  initStorage();
  const logs = readJsonSafe<MockRequestLog[]>(MOCK_LOGS_FILE, []);
  const next = [log, ...logs].slice(0, 200);
  atomicWriteJson(MOCK_LOGS_FILE, next);
}

export function clearMockLogs(serverId?: string): void {
  initStorage();
  if (!serverId) {
    atomicWriteJson(MOCK_LOGS_FILE, []);
    return;
  }
  const logs = readJsonSafe<MockRequestLog[]>(MOCK_LOGS_FILE, []);
  atomicWriteJson(MOCK_LOGS_FILE, logs.filter((l) => l.serverId !== serverId));
}

// Settings
export function getSettings(): ApiSettings {
  initStorage();
  const stored = readJsonSafe<Partial<ApiSettings>>(SETTINGS_FILE, {});
  return { ...DEFAULT_SETTINGS, ...stored, projectDir: 'APIForgeProjects' };
}

export function saveSettings(partial: Partial<ApiSettings>): ApiSettings {
  initStorage();
  const current = getSettings();
  const next: ApiSettings = {
    ...current,
    ...partial,
    defaultTimeoutMs: Math.max(1000, Math.min(Number(partial.defaultTimeoutMs ?? current.defaultTimeoutMs) || 15000, 120000)),
    maxRedirects: Math.max(0, Math.min(Number(partial.maxRedirects ?? current.maxRedirects) || 5, 15)),
    maxHistoryEntries: Math.max(10, Math.min(Number(partial.maxHistoryEntries ?? current.maxHistoryEntries) || 200, 1000)),
    projectDir: 'APIForgeProjects',
  };
  atomicWriteJson(SETTINGS_FILE, next);
  return next;
}

// Backups
export function listBackups(): BackupRecord[] {
  initStorage();
  const files = fs.readdirSync(DIRS.backups).filter((f) => f.endsWith('.json'));
  return files
    .map((filename) => {
      const fp = safePath(DIRS.backups, filename);
      const stat = fs.statSync(fp);
      const parsed = readJsonSafe<{
        createdAt?: string;
        collections?: ApiCollection[];
        environments?: ApiEnvironment[];
        mocks?: MockServerConfig[];
      }>(fp, {});
      return {
        id: filename.replace(/\.json$/, ''),
        filename,
        createdAt: parsed.createdAt || stat.mtime.toISOString(),
        sizeBytes: stat.size,
        collectionsCount: parsed.collections?.length ?? 0,
        environmentsCount: parsed.environments?.length ?? 0,
        mocksCount: parsed.mocks?.length ?? 0,
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function createBackup(): BackupRecord {
  initStorage();
  const createdAt = new Date().toISOString();
  const stamp = createdAt.replace(/[:.]/g, '-');
  const id = sanitizeId(`backup-${stamp}`);
  const filename = `${id}.json`;
  const collections = listCollections();
  const environments = listEnvironments();
  const mocks = listMocks();
  const settings = getSettings();

  const snapshot = {
    schema: 'apiforge-backup-v1',
    createdAt,
    collections,
    environments,
    mocks,
    settings,
  };
  const fp = safePath(DIRS.backups, filename);
  atomicWriteJson(fp, snapshot);
  const stat = fs.statSync(fp);

  return {
    id,
    filename,
    createdAt,
    sizeBytes: stat.size,
    collectionsCount: collections.length,
    environmentsCount: environments.length,
    mocksCount: mocks.length,
  };
}

export function restoreBackup(id: string): { collections: number; environments: number; mocks: number } {
  initStorage();
  const safeId = sanitizeId(id);
  const fp = safePath(DIRS.backups, `${safeId}.json`);
  if (!fs.existsSync(fp)) {
    throw new Error('Backup file not found');
  }
  const snapshot = readJsonSafe<{
    schema?: string;
    collections?: ApiCollection[];
    environments?: ApiEnvironment[];
    mocks?: MockServerConfig[];
    settings?: Partial<ApiSettings>;
  }>(fp, {});

  if (snapshot.schema !== 'apiforge-backup-v1') {
    throw new Error('Invalid backup file schema');
  }

  const collections = Array.isArray(snapshot.collections) ? snapshot.collections : [];
  const environments = Array.isArray(snapshot.environments) ? snapshot.environments : [];
  const mocks = Array.isArray(snapshot.mocks) ? snapshot.mocks : [];

  // Replace collection files cleanly
  for (const f of fs.readdirSync(DIRS.collections).filter((x) => x.endsWith('.json'))) {
    fs.unlinkSync(safePath(DIRS.collections, f));
  }
  for (const col of collections) {
    saveCollection(col);
  }

  for (const f of fs.readdirSync(DIRS.environments).filter((x) => x.endsWith('.json'))) {
    fs.unlinkSync(safePath(DIRS.environments, f));
  }
  for (const env of environments) {
    saveEnvironment(env);
  }

  saveMocks(mocks);
  if (snapshot.settings) {
    saveSettings(snapshot.settings);
  }

  return {
    collections: collections.length,
    environments: environments.length,
    mocks: mocks.length,
  };
}
