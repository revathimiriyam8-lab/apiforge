import assert from 'node:assert/strict';
import test from 'node:test';
import { executeHttpRequest, isBlockedIp } from './httpEngine.ts';
import { dispatchMockRequest } from './mockEngine.ts';
import { initStorage, sanitizeId } from './storage.ts';
import { runAssertions } from '../src/utils/assertions.ts';
import { generateCurlCommand, parseCurlCommand } from '../src/utils/curl.ts';
import { exportCollectionToOpenApi, importOpenApiSpec } from '../src/utils/openapi.ts';
import { buildPreviewUrl, resolveTemplateString } from '../src/utils/variables.ts';
import type { ApiCollection, ApiRequestItem } from '../src/types/apiforge.ts';

test('SSRF IP range checks block private, loopback, and metadata addresses', () => {
  assert.equal(isBlockedIp('127.0.0.1'), true);
  assert.equal(isBlockedIp('10.0.0.5'), true);
  assert.equal(isBlockedIp('172.16.12.1'), true);
  assert.equal(isBlockedIp('192.168.1.10'), true);
  assert.equal(isBlockedIp('169.254.169.254'), true);
  assert.equal(isBlockedIp('::1'), true);
  assert.equal(isBlockedIp('::ffff:127.0.0.1'), true);
  assert.equal(isBlockedIp('93.184.216.34'), false);
});

test('HTTP engine blocks localhost and file schemes', async () => {
  const resLocal = await executeHttpRequest({
    requestId: 't-local',
    method: 'GET',
    url: 'http://127.0.0.1:8080/secret',
    params: [],
    headers: [],
    auth: { type: 'none' },
    body: { mode: 'none', raw: '', formRows: [] },
    timeoutMs: 3000,
    followRedirects: false,
    maxRedirects: 0,
    verifyTls: true,
  });
  assert.equal(resLocal.ok, false);
  assert.equal(resLocal.errorCategory, 'blocked_target');

  const resFile = await executeHttpRequest({
    requestId: 't-file',
    method: 'GET',
    url: 'file:///etc/passwd',
    params: [],
    headers: [],
    auth: { type: 'none' },
    body: { mode: 'none', raw: '', formRows: [] },
    timeoutMs: 3000,
    followRedirects: false,
    maxRedirects: 0,
    verifyTls: true,
  });
  assert.equal(resFile.ok, false);
  assert.equal(resFile.errorCategory, 'blocked_target');
});

test('sanitizeId strips traversal sequences cleanly', () => {
  assert.equal(sanitizeId('../../etc/passwd'), 'etc-passwd');
  assert.throws(() => sanitizeId('...///'));
});

test('Isolated mock server matches routes and expands path params', async () => {
  initStorage();
  const out = await dispatchMockRequest({
    method: 'GET',
    fullMockPath: '/mock-server/demo-commerce/users/77',
    headers: { Authorization: 'Bearer super-secret' },
    body: '',
  });
  assert.equal(out.status, 200);
  const parsed = JSON.parse(out.body);
  assert.equal(parsed.id, '77');
});

test('Environment substitution and URL encoding work safely', () => {
  const resolved = resolveTemplateString('{{base_url}}/users/{{id}}', {
    base_url: 'https://api.example.com',
    id: '42',
  });
  assert.equal(resolved, 'https://api.example.com/users/42');

  const preview = buildPreviewUrl(
    '{{base_url}}/search',
    [{ id: '1', key: 'q', value: 'hello world', enabled: true }],
    {
      id: 'dev',
      name: 'Dev',
      kind: 'development',
      baseUrl: 'https://api.example.com',
      variables: [],
      updatedAt: '',
    }
  );
  assert.equal(preview, 'https://api.example.com/search?q=hello+world');
});

test('Assertions and restricted DSL evaluate response accurately', () => {
  const results = runAssertions(
    [
      { id: 'r1', enabled: true, type: 'status_equals', target: 'status', expected: '200' },
      { id: 'r2', enabled: true, type: 'json_equals', target: '$.user.role', expected: 'admin' },
    ],
    'expect status in 2xx\nexpect time < 500\nexpect header content-type contains json\nexpect json $.items.length > 1',
    {
      ok: true,
      targetType: 'mock',
      finalUrl: '/mock-server/demo/test',
      status: 200,
      statusText: 'OK',
      durationMs: 42,
      sizeBytes: 100,
      headers: { 'content-type': 'application/json' },
      contentType: 'application/json',
      body: JSON.stringify({ user: { role: 'admin' }, items: [1, 2, 3] }),
    }
  );
  assert.equal(results.length, 6);
  assert.equal(results.every((r) => r.passed), true);
});

test('cURL import parses method, headers, query params, and JSON body; export redacts secrets', () => {
  const parsed = parseCurlCommand(
    `curl -X POST 'https://api.example.com/items?limit=10' -H 'X-Trace: abc' -d '{"name":"widget"}'`
  );
  assert.equal(parsed.method, 'POST');
  assert.equal(parsed.url, 'https://api.example.com/items');
  assert.equal(parsed.params?.[0]?.key, 'limit');
  assert.equal(parsed.body?.mode, 'json');

  const req: ApiRequestItem = {
    id: '1',
    name: 'Auth Test',
    method: 'GET',
    url: 'https://api.example.com/me',
    params: [],
    headers: [],
    auth: { type: 'bearer', token: 'top-secret-value' },
    body: { mode: 'none', raw: '', formRows: [] },
    assertions: [],
    testScript: '',
    updatedAt: '',
  };
  const exported = generateCurlCommand(req, null, false);
  assert.equal(exported.includes('top-secret-value'), false);
  assert.equal(exported.includes('<BEARER_TOKEN>'), true);
});

test('OpenAPI 3.0 export and import roundtrip succeeds', () => {
  const col: ApiCollection = {
    id: 'sample',
    name: 'Sample API',
    description: 'Demo',
    baseUrl: 'https://api.example.com',
    folders: [{ id: 'f1', name: 'Users' }],
    requests: [
      {
        id: 'r1',
        name: 'List Users',
        folderId: 'f1',
        method: 'GET',
        url: 'https://api.example.com/v1/users',
        params: [{ id: 'p1', key: 'active', value: 'true', enabled: true }],
        headers: [],
        auth: { type: 'none' },
        body: { mode: 'none', raw: '', formRows: [] },
        assertions: [],
        testScript: '',
        updatedAt: '',
      },
    ],
    createdAt: '',
    updatedAt: '',
  };
  const yamlSpec = exportCollectionToOpenApi(col, 'yaml');
  const imported = importOpenApiSpec(yamlSpec);
  assert.equal(imported.name, 'Sample API');
  assert.equal(imported.requests.length, 1);
  assert.equal(imported.requests[0].method, 'GET');
});
