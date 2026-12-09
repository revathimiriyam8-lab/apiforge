import * as yaml from 'js-yaml';
import type { ApiCollection, ApiRequestItem, HttpMethod, KeyValueRow } from '../types/apiforge';

const VALID_METHODS = new Set<string>(['get', 'post', 'put', 'patch', 'delete', 'head', 'options']);

export function importOpenApiSpec(rawContent: string): ApiCollection {
  let spec: Record<string, unknown>;
  try {
    spec = JSON.parse(rawContent) as Record<string, unknown>;
  } catch {
    try {
      const loaded = yaml.load(rawContent);
      if (!loaded || typeof loaded !== 'object') {
        throw new Error('Invalid YAML document');
      }
      spec = loaded as Record<string, unknown>;
    } catch (err) {
      throw new Error(`Could not parse OpenAPI specification as JSON or YAML: ${err instanceof Error ? err.message : 'Syntax error'}`);
    }
  }

  if (!spec.openapi && !spec.swagger) {
    throw new Error('Document is missing required "openapi" or "swagger" version field.');
  }

  const info = (spec.info as Record<string, unknown>) || {};
  const title = typeof info.title === 'string' && info.title.trim() ? info.title.trim() : 'Imported OpenAPI Collection';
  const description = typeof info.description === 'string' ? info.description : 'Imported from OpenAPI specification.';
  const servers = Array.isArray(spec.servers) ? (spec.servers as Array<{ url?: string }>) : [];
  const baseUrl = servers[0]?.url || '{{base_url}}';

  const paths = (spec.paths as Record<string, Record<string, unknown>>) || {};
  const foldersMap = new Map<string, { id: string; name: string }>();
  const requests: ApiRequestItem[] = [];
  const now = new Date().toISOString();

  for (const [routePath, pathItem] of Object.entries(paths)) {
    if (!pathItem || typeof pathItem !== 'object') continue;
    for (const [methodKey, opObj] of Object.entries(pathItem)) {
      if (!VALID_METHODS.has(methodKey.toLowerCase()) || !opObj || typeof opObj !== 'object') continue;
      const op = opObj as Record<string, unknown>;
      const method = methodKey.toUpperCase() as HttpMethod;
      const tags = Array.isArray(op.tags) ? (op.tags as string[]) : [];
      const tagName = tags[0] || 'General';
      const folderId = `folder-${tagName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      if (!foldersMap.has(folderId)) {
        foldersMap.set(folderId, { id: folderId, name: tagName });
      }

      const params: KeyValueRow[] = [];
      const headers: KeyValueRow[] = [{ id: `h-${Date.now()}-${requests.length}`, key: 'Accept', value: 'application/json', enabled: true }];
      const opParams = Array.isArray(op.parameters) ? (op.parameters as Array<Record<string, unknown>>) : [];
      for (const p of opParams) {
        const name = typeof p.name === 'string' ? p.name : '';
        if (!name) continue;
        const exampleVal = p.example !== undefined ? String(p.example) : '';
        if (p.in === 'query') {
          params.push({
            id: `p-${Date.now()}-${params.length}`,
            key: name,
            value: exampleVal,
            enabled: Boolean(p.required),
            description: typeof p.description === 'string' ? p.description : '',
          });
        } else if (p.in === 'header') {
          headers.push({
            id: `h-${Date.now()}-${headers.length}`,
            key: name,
            value: exampleVal,
            enabled: Boolean(p.required),
            description: typeof p.description === 'string' ? p.description : '',
          });
        }
      }

      let rawJsonBody = '';
      const reqBody = op.requestBody as Record<string, unknown> | undefined;
      const content = reqBody?.content as Record<string, Record<string, unknown>> | undefined;
      const jsonContent = content?.['application/json'];
      if (jsonContent) {
        headers.push({ id: `h-ct-${Date.now()}-${requests.length}`, key: 'Content-Type', value: 'application/json', enabled: true });
        if (jsonContent.example) {
          rawJsonBody = JSON.stringify(jsonContent.example, null, 2);
        } else if (jsonContent.schema && typeof jsonContent.schema === 'object') {
          const schema = jsonContent.schema as { properties?: Record<string, { type?: string; example?: unknown }> };
          if (schema.properties) {
            const sample: Record<string, unknown> = {};
            for (const [propName, propDef] of Object.entries(schema.properties)) {
              if (propDef.example !== undefined) sample[propName] = propDef.example;
              else if (propDef.type === 'number' || propDef.type === 'integer') sample[propName] = 0;
              else if (propDef.type === 'boolean') sample[propName] = true;
              else if (propDef.type === 'array') sample[propName] = [];
              else sample[propName] = '';
            }
            rawJsonBody = JSON.stringify(sample, null, 2);
          }
        }
      }

      const normalizedPath = routePath.replace(/\{([^}]+)\}/g, '{{$1}}');
      const fullUrl = `${baseUrl.replace(/\/$/, '')}${normalizedPath.startsWith('/') ? normalizedPath : `/${normalizedPath}`}`;
      const name =
        (typeof op.summary === 'string' && op.summary.trim()) ||
        (typeof op.operationId === 'string' && op.operationId.trim()) ||
        `${method} ${routePath}`;

      requests.push({
        id: `req-${Date.now()}-${requests.length}`,
        name,
        description: typeof op.description === 'string' ? op.description : '',
        folderId,
        method,
        url: fullUrl,
        params,
        headers,
        auth: { type: 'none' },
        body: rawJsonBody ? { mode: 'json', raw: rawJsonBody, formRows: [] } : { mode: 'none', raw: '', formRows: [] },
        assertions: [{ id: `a-${Date.now()}-${requests.length}`, enabled: true, type: 'status_range', target: 'status', expected: '2xx' }],
        testScript: 'expect status in 2xx',
        updatedAt: now,
      });
    }
  }

  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'openapi';
  return {
    id: `${slug}-${Date.now().toString(36)}`,
    name: title,
    description,
    baseUrl,
    folders: Array.from(foldersMap.values()),
    requests,
    createdAt: now,
    updatedAt: now,
  };
}

export function exportCollectionToOpenApi(collection: ApiCollection, format: 'json' | 'yaml' = 'yaml'): string {
  const paths: Record<string, Record<string, unknown>> = {};
  const folderNames = new Map(collection.folders.map((f) => [f.id, f.name]));

  for (const req of collection.requests) {
    let routePath = req.url;
    try {
      const stripped = req.url.replace(/\{\{[^}]+\}\}/g, 'placeholder');
      if (stripped.startsWith('http://') || stripped.startsWith('https://')) {
        const u = new URL(stripped);
        routePath = u.pathname;
      } else if (stripped.startsWith('/')) {
        routePath = stripped.split('?')[0];
      }
    } catch {
      routePath = req.url.replace(/^.*?(\/|$)/, '/');
    }
    if (!routePath.startsWith('/')) routePath = `/${routePath}`;

    if (!paths[routePath]) paths[routePath] = {};

    const parameters = [
      ...(req.params || [])
        .filter((p) => p.key.trim())
        .map((p) => ({
          name: p.key.trim(),
          in: 'query',
          required: p.enabled,
          description: p.description || '',
          schema: { type: 'string' },
          example: p.value,
        })),
      ...(req.headers || [])
        .filter((h) => h.key.trim() && !/^(authorization|content-type|accept)$/i.test(h.key.trim()))
        .map((h) => ({
          name: h.key.trim(),
          in: 'header',
          required: h.enabled,
          description: h.description || '',
          schema: { type: 'string' },
          example: h.value,
        })),
    ];

    const operation: Record<string, unknown> = {
      summary: req.name,
      description: req.description || '',
      tags: [req.folderId ? folderNames.get(req.folderId) || 'General' : 'General'],
      parameters,
      responses: {
        '200': {
          description: 'Successful response',
        },
      },
    };

    if (req.body.mode === 'json' && req.body.raw.trim()) {
      let example: unknown = req.body.raw;
      try {
        example = JSON.parse(req.body.raw);
      } catch {
        // leave string
      }
      operation.requestBody = {
        required: true,
        content: {
          'application/json': {
            schema: { type: 'object' },
            example,
          },
        },
      };
    }

    paths[routePath][req.method.toLowerCase()] = operation;
  }

  const doc = {
    openapi: '3.0.3',
    info: {
      title: collection.name,
      version: '1.0.0',
      description: collection.description || 'Generated by APIForge Studio',
    },
    servers: [{ url: collection.baseUrl || 'https://api.example.com' }],
    paths,
  };

  return format === 'yaml' ? yaml.dump(doc, { lineWidth: 100 }) : JSON.stringify(doc, null, 2);
}

export function exportCollectionToMarkdown(collection: ApiCollection, customNotes?: string): string {
  const folderNames = new Map(collection.folders.map((f) => [f.id, f.name]));
  const lines: string[] = [
    `# ${collection.name}`,
    '',
    collection.description || 'API reference documentation generated by APIForge.',
    '',
  ];

  if (collection.baseUrl) {
    lines.push(`**Base URL:** \`${collection.baseUrl}\``, '');
  }

  if (customNotes?.trim()) {
    lines.push('## Overview Notes', '', customNotes.trim(), '');
  }

  lines.push('## Endpoints', '');

  for (const req of collection.requests) {
    const folder = req.folderId ? folderNames.get(req.folderId) : null;
    lines.push(`### \`${req.method}\` ${req.name}`);
    if (folder) lines.push(`*Group: ${folder}*`);
    lines.push('', `**Endpoint:** \`${req.url}\``, '');
    if (req.description) lines.push(req.description, '');

    if (req.auth.type !== 'none') {
      lines.push(`**Authentication:** ${req.auth.type.toUpperCase()} *(credentials omitted)*`, '');
    }

    const activeParams = (req.params || []).filter((p) => p.key.trim());
    if (activeParams.length > 0) {
      lines.push('#### Query Parameters', '', '| Parameter | Example | Required | Description |', '| --- | --- | --- | --- |');
      for (const p of activeParams) {
        lines.push(`| \`${p.key}\` | \`${p.value}\` | ${p.enabled ? 'Yes' : 'Optional'} | ${p.description || '—'} |`);
      }
      lines.push('');
    }

    const activeHeaders = (req.headers || []).filter((h) => h.key.trim());
    if (activeHeaders.length > 0) {
      lines.push('#### Headers', '', '| Header | Value |', '| --- | --- |');
      for (const h of activeHeaders) {
        const val = /^(authorization|x-api-key|cookie)$/i.test(h.key) ? '<REDACTED>' : h.value;
        lines.push(`| \`${h.key}\` | \`${val}\` |`);
      }
      lines.push('');
    }

    if (req.body.mode === 'json' && req.body.raw.trim()) {
      lines.push('#### Request Body (JSON)', '', '```json', req.body.raw.trim(), '```', '');
    } else if (req.body.mode === 'raw' && req.body.raw.trim()) {
      lines.push('#### Request Body (Raw)', '', '```text', req.body.raw.trim(), '```', '');
    }

    if (req.exampleResponse?.trim()) {
      lines.push('#### Example Response', '', '```json', req.exampleResponse.trim().slice(0, 2000), '```', '');
    }

    lines.push('---', '');
  }

  return lines.join('\n');
}

export function stripCollectionSecrets(collection: ApiCollection): ApiCollection {
  return {
    ...collection,
    requests: collection.requests.map((r) => ({
      ...r,
      headers: r.headers.map((h) =>
        /^(authorization|x-api-key|cookie)$/i.test(h.key.trim()) ? { ...h, value: '' } : h
      ),
      auth:
        r.auth.type === 'none'
          ? r.auth
          : {
              ...r.auth,
              password: r.auth.password ? '' : undefined,
              token: r.auth.token ? '' : undefined,
              apiKeyValue: r.auth.apiKeyValue ? '' : undefined,
              customHeaderValue: r.auth.customHeaderValue ? '' : undefined,
            },
    })),
  };
}
