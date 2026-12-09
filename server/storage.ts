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
