import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Eye,
  EyeOff,
  Play,
  Plus,
  Save,
  ShieldAlert,
  Square,
  Terminal,
  Trash2,
  Wand2,
} from 'lucide-react';
import type {
  ApiCollection,
  ApiEnvironment,
  ApiRequestItem,
  AssertionRule,
  AssertionType,
  AuthType,
  BodyMode,
  HttpMethod,
} from '../types/apiforge';
import { api } from '../utils/api';
import { buildEnvMap, buildPreviewUrl, findUnresolvedVariables } from '../utils/variables';
import { KeyValueTable } from './KeyValueTable';
import { JsonSyntaxView } from './JsonSyntaxView';
import { methodTextClass } from './Sidebar';

const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

const HEADER_PRESETS: Array<{ label: string; headers: Array<{ key: string; value: string }> }> = [
  {
    label: 'JSON API',
    headers: [
      { key: 'Content-Type', value: 'application/json' },
      { key: 'Accept', value: 'application/json' },
    ],
  },
  {
    label: 'Form Submit',
    headers: [{ key: 'Content-Type', value: 'application/x-www-form-urlencoded' }],
  },
  {
    label: 'No-Cache',
    headers: [
      { key: 'Cache-Control', value: 'no-cache, no-store' },
      { key: 'Pragma', value: 'no-cache' },
    ],
  },
  {
    label: 'Accept XML',
    headers: [{ key: 'Accept', value: 'application/xml, text/xml' }],
  },
];

const BODY_TEMPLATES: Array<{ label: string; json: string }> = [
  {
    label: 'User Payload',
    json: JSON.stringify({ name: 'Ada Lovelace', email: 'ada@example.com', role: 'engineer', active: true }, null, 2),
  },
  {
    label: 'Pagination Query',
    json: JSON.stringify({ page: 1, limit: 25, sortBy: 'createdAt', order: 'desc', filters: { status: 'open' } }, null, 2),
  },
  {
    label: 'Webhook Event',
    json: JSON.stringify({ event: 'order.created', id: 'evt_1042', payload: { orderId: 'ord_881', amount: 14900, currency: 'USD' } }, null, 2),
  },
  {
    label: 'Patch Update',
    json: JSON.stringify({ op: 'replace', status: 'verified', updatedBy: 'apiforge' }, null, 2),
  },
];

const ASSERTION_OPTIONS: Array<{ value: AssertionType; label: string; needsTarget: boolean; targetHint: string; expectedHint: string }> = [
  { value: 'status_equals', label: 'Status equals', needsTarget: false, targetHint: 'status', expectedHint: '200' },
  { value: 'status_range', label: 'Status in range', needsTarget: false, targetHint: 'status', expectedHint: '2xx' },
  { value: 'time_below', label: 'Response time < (ms)', needsTarget: false, targetHint: 'time', expectedHint: '500' },
  { value: 'header_exists', label: 'Header exists', needsTarget: true, targetHint: 'content-type', expectedHint: '' },
  { value: 'header_equals', label: 'Header contains', needsTarget: true, targetHint: 'content-type', expectedHint: 'application/json' },
  { value: 'json_exists', label: 'JSON path exists', needsTarget: true, targetHint: '$.data.id', expectedHint: '' },
  { value: 'json_equals', label: 'JSON path equals', needsTarget: true, targetHint: '$.status', expectedHint: 'ok' },
  { value: 'json_contains', label: 'JSON path contains', needsTarget: true, targetHint: '$.message', expectedHint: 'created' },
];

interface RequestBuilderProps {
  request: ApiRequestItem;
  collectionId: string | null;
  collections: ApiCollection[];
  activeEnv: ApiEnvironment | null;
  isSending: boolean;
  isDirty: boolean;
  onChange: (next: ApiRequestItem) => void;
  onSend: () => void;
  onCancel: () => void;
  onSave: (targetCollectionId?: string) => void;
  onOpenCurl: () => void;
}

export const RequestBuilder: React.FC<RequestBuilderProps> = ({
  request,
  collectionId,
  collections,
  activeEnv,
  isSending,
  isDirty,
  onChange,
  onSend,
  onCancel,
  onSave,
  onOpenCurl,
}) => {
  const [activeTab, setActiveTab] = useState<'params' | 'headers' | 'auth' | 'body' | 'tests'>('params');
  const [showSecrets, setShowSecrets] = useState(false);
  const [jsonPreviewMode, setJsonPreviewMode] = useState(false);
  const [schemaOpen, setSchemaOpen] = useState(false);
  const [schemaDraft, setSchemaDraft] = useState(
    '{\n  "type": "object",\n  "required": ["title"]\n}'
  );
  const [schemaResult, setSchemaResult] = useState<{ valid: boolean; message: string } | null>(null);
  const [savePickerOpen, setSavePickerOpen] = useState(false);
  const [selectedSaveCol, setSelectedSaveCol] = useState<string>(collectionId || collections[0]?.id || '');

  const envMap = useMemo(() => buildEnvMap(activeEnv), [activeEnv]);
  const previewUrl = useMemo(
    () => buildPreviewUrl(request.url, request.params, activeEnv, request.auth),
    [request.url, request.params, activeEnv, request.auth]
  );
  const unresolvedVars = useMemo(() => findUnresolvedVariables(request.url, envMap), [request.url, envMap]);
  const isMockTarget = previewUrl.startsWith('/mock-server/');

  const jsonValidation = useMemo(() => {
    if (request.body.mode !== 'json' || !request.body.raw.trim()) return { valid: true, error: null };
    try {
      JSON.parse(request.body.raw);
      return { valid: true, error: null };
    } catch (err) {
      return { valid: false, error: err instanceof Error ? err.message : 'Invalid JSON' };
    }
  }, [request.body.mode, request.body.raw]);

  const applyHeaderPreset = (presetHeaders: Array<{ key: string; value: string }>) => {
    const existingKeys = new Set(request.headers.map((h) => h.key.toLowerCase()));
    const additions = presetHeaders
      .filter((p) => !existingKeys.has(p.key.toLowerCase()))
      .map((p, i) => ({
        id: `hp-${Date.now()}-${i}`,
        key: p.key,
        value: p.value,
        enabled: true,
        description: 'Preset',
      }));
    if (additions.length > 0) {
      onChange({ ...request, headers: [...request.headers, ...additions] });
    }
  };

  const formatJsonBody = (minify = false) => {
    try {
      const parsed = JSON.parse(request.body.raw);
      onChange({
        ...request,
        body: { ...request.body, raw: minify ? JSON.stringify(parsed) : JSON.stringify(parsed, null, 2) },
      });
    } catch {
      // Invalid JSON already highlighted
    }
  };

  const addAssertion = () => {
    const nextRule: AssertionRule = {
      id: `asr-${Date.now()}`,
      enabled: true,
      type: 'status_equals',
      target: 'status',
      expected: '200',
    };
    onChange({ ...request, assertions: [...(request.assertions || []), nextRule] });
  };

  const updateAssertion = (id: string, patch: Partial<AssertionRule>) => {
    onChange({
      ...request,
      assertions: (request.assertions || []).map((a) => (a.id === id ? { ...a, ...patch } : a)),
    });
  };

  const removeAssertion = (id: string) => {
    onChange({
      ...request,
      assertions: (request.assertions || []).filter((a) => a.id !== id),
    });
  };

  const enabledParamsCount = request.params.filter((p) => p.enabled && p.key.trim()).length;
  const enabledHeadersCount = request.headers.filter((h) => h.enabled && h.key.trim()).length;
  const enabledTestsCount =
    (request.assertions || []).filter((a) => a.enabled).length +
    (request.testScript || '')
      .split(/\r?\n/)
      .filter((l) => l.trim() && !l.trim().startsWith('#')).length;

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#25232A]">
      {/* Request name & URL bar */}
      <div className="p-3 border-b border-[#ECE9EF] dark:border-[#383440] space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <input
              type="text"
              value={request.name}
              onChange={(e) => onChange({ ...request, name: e.target.value })}
              placeholder="Untitled Request"
              className="text-sm font-semibold bg-transparent text-[#25232A] dark:text-[#F8F7F5] focus:outline-none border-b border-transparent focus:border-[#7253A6] dark:focus:border-[#C9B8E8] py-0.5 min-w-0 flex-1 max-w-md"
            />
            {isDirty && (
              <span className="text-[11px] text-[#B4691E] dark:text-[#E6B472] whitespace-nowrap shrink-0">
                Unsaved
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-mono text-[#6E667A] dark:text-[#A49CB2] whitespace-nowrap">
              {isMockTarget ? 'Target: Isolated Local Mock' : 'Target: External HTTP'}
            </span>
            <button
              type="button"
              onClick={onOpenCurl}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#DDD7E4] dark:border-[#413D4B] text-[#25232A] dark:text-[#F8F7F5] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] whitespace-nowrap cursor-pointer"
            >
              <Terminal className="w-3.5 h-3.5" />
              cURL
            </button>
            <button
              type="button"
              onClick={() => {
                if (collectionId) {
                  onSave(collectionId);
                } else {
                  setSelectedSaveCol(collections[0]?.id || '');
                  setSavePickerOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#DDD7E4] dark:border-[#413D4B] text-[#25232A] dark:text-[#F8F7F5] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] whitespace-nowrap cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save
            </button>
          </div>
        </div>

        {/* Method + URL + Send */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!isSending) onSend();
          }}
          className="flex items-stretch gap-2"
        >
          <select
            value={request.method}
            onChange={(e) => onChange({ ...request, method: e.target.value as HttpMethod })}
            aria-label="HTTP Method"
            className={`px-3 py-2 text-xs font-mono font-semibold rounded-md border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2D2A33] focus:outline-none focus:border-[#7253A6] dark:focus:border-[#C9B8E8] cursor-pointer ${methodTextClass(
              request.method
            )}`}
          >
            {HTTP_METHODS.map((m) => (
              <option key={m} value={m} className="bg-white dark:bg-[#2D2A33] text-[#25232A] dark:text-[#F8F7F5]">
                {m}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={request.url}
            onChange={(e) => onChange({ ...request, url: e.target.value })}
            placeholder="https://api.example.com/v1/resource or {{base_url}}/users"
            className="flex-1 px-3 py-2 font-mono text-xs rounded-md border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2D2A33] text-[#25232A] dark:text-[#F8F7F5] focus:outline-none focus:border-[#7253A6] dark:focus:border-[#C9B8E8]"
          />

          {isSending ? (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#B83B57] hover:bg-[#9E2F48] text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Cancel
            </button>
          ) : (
            <button
              type="submit"
              disabled={!request.url.trim()}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-md bg-[#7253A6] hover:bg-[#614492] disabled:opacity-50 text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Send
            </button>
          )}
        </form>

        {/* Resolved URL preview line */}
        <div className="flex items-center justify-between gap-2 text-[11px] text-[#6E667A] dark:text-[#9D95AB]">
          <div className="truncate font-mono">
            <span className="font-sans text-[#8A8296] mr-1.5">Resolved:</span>
            <span className={isMockTarget ? 'text-[#7253A6] dark:text-[#C9B8E8]' : ''}>
              {previewUrl || 'Enter an endpoint URL'}
            </span>
          </div>
          {unresolvedVars.length > 0 && (
            <span className="inline-flex items-center gap-1 text-[#B4691E] dark:text-[#E6B472] whitespace-nowrap shrink-0">
              <AlertTriangle className="w-3 h-3" />
              Unresolved: {unresolvedVars.join(', ')}
            </span>
          )}
        </div>
      </div>

      {/* Editor Sub-tabs */}
      <div className="flex items-center gap-1 px-3 border-b border-[#ECE9EF] dark:border-[#383440] bg-[#F8F7F5]/60 dark:bg-[#2A2730]">
        {[
          { id: 'params' as const, label: 'Params', count: enabledParamsCount },
          { id: 'headers' as const, label: 'Headers', count: enabledHeadersCount },
          { id: 'auth' as const, label: 'Auth', count: request.auth.type !== 'none' ? 1 : 0 },
          { id: 'body' as const, label: 'Body', count: request.body.mode !== 'none' ? 1 : 0 },
          { id: 'tests' as const, label: 'Tests', count: enabledTestsCount },
        ].map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-[#7253A6] dark:border-[#C9B8E8] text-[#25232A] dark:text-[#F8F7F5]'
                  : 'border-transparent text-[#625C6D] dark:text-[#A49CB2] hover:text-[#25232A] dark:hover:text-[#F8F7F5]'
              }`}
            >
              {t.label}
              {t.count > 0 && (
                <span className="ml-1.5 font-mono text-[11px] text-[#7253A6] dark:text-[#C9B8E8] tabular-nums">
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3">
        {activeTab === 'params' && (
          <div className="space-y-3">
            <KeyValueTable
              rows={request.params}
              onChange={(params) => onChange({ ...request, params })}
              keyPlaceholder="Parameter name"
              valuePlaceholder="Value (supports {{variable}})"
            />
            <div className="p-2.5 rounded border border-[#ECE9EF] dark:border-[#383440] bg-[#F8F7F5] dark:bg-[#2A2730] text-xs">
              <div className="text-[11px] text-[#6E667A] dark:text-[#9D95AB] mb-1">URL-encoded final query preview</div>
              <div className="font-mono text-[11.5px] break-all text-[#25232A] dark:text-[#F8F7F5]">
                {previewUrl || '—'}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'headers' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[#6E667A] dark:text-[#A49CB2]">Presets:</span>
              {HEADER_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyHeaderPreset(preset.headers)}
                  className="px-2.5 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] whitespace-nowrap cursor-pointer"
                >
                  + {preset.label}
                </button>
              ))}
            </div>
            <KeyValueTable
              rows={request.headers}
              onChange={(headers) => onChange({ ...request, headers })}
              keyPlaceholder="Header name"
              valuePlaceholder="Header value"
              validateHeaderNames
            />
          </div>
        )}

        {activeTab === 'auth' && (
          <div className="space-y-4 max-w-2xl">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-[#25232A] dark:text-[#F8F7F5]">Auth Type</label>
                <select
                  value={request.auth.type}
                  onChange={(e) => onChange({ ...request, auth: { ...request.auth, type: e.target.value as AuthType } })}
                  className="px-2.5 py-1.5 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2D2A33] focus:outline-none focus:border-[#7253A6]"
                >
                  <option value="none">No Authentication</option>
                  <option value="bearer">Bearer Token</option>
                  <option value="basic">Basic Auth</option>
                  <option value="apikey">API Key</option>
                  <option value="custom">Custom Authorization Header</option>
                </select>
              </div>
              {request.auth.type !== 'none' && (
                <button
                  type="button"
                  onClick={() => setShowSecrets((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                >
                  {showSecrets ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {showSecrets ? 'Hide secrets' : 'Reveal secrets'}
                </button>
              )}
            </div>

            {request.auth.type !== 'none' && (
              <div className="flex items-start gap-2.5 p-3 rounded border border-[#DDBBCB] dark:border-[#5D4858] bg-[#DDBBCB]/15 dark:bg-[#3A2D38]/60 text-xs text-[#4C3846] dark:text-[#EAD8E4]">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#A63D5E] dark:text-[#DDBBCB]" />
                <div>
                  Credentials stay in your local workspace only. Prefer referencing an environment secret like{' '}
                  <code className="font-mono">{'{{api_token}}'}</code>. Secrets are stripped automatically from collection
                  exports and request history.
                </div>
              </div>
            )}

            {request.auth.type === 'bearer' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium">Bearer Token</label>
                <input
                  type={showSecrets ? 'text' : 'password'}
                  value={request.auth.token || ''}
                  onChange={(e) => onChange({ ...request, auth: { ...request.auth, token: e.target.value } })}
                  placeholder="Enter token or {{api_token}}"
                  className="w-full px-3 py-2 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2D2A33] focus:outline-none focus:border-[#7253A6]"
                />
              </div>
            )}

            {request.auth.type === 'basic' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium">Username</label>
                  <input
                    type="text"
                    value={request.auth.username || ''}
                    onChange={(e) => onChange({ ...request, auth: { ...request.auth, username: e.target.value } })}
                    placeholder="Username"
                    className="w-full px-3 py-2 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2D2A33] focus:outline-none focus:border-[#7253A6]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium">Password</label>
                  <input
                    type={showSecrets ? 'text' : 'password'}
                    value={request.auth.password || ''}
                    onChange={(e) => onChange({ ...request, auth: { ...request.auth, password: e.target.value } })}
                    placeholder="Password"
                    className="w-full px-3 py-2 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2D2A33] focus:outline-none focus:border-[#7253A6]"
                  />
                </div>
              </div>
            )}

            {request.auth.type === 'apikey' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium">Key Name</label>
                  <input
                    type="text"
                    value={request.auth.apiKeyName || ''}
                    onChange={(e) => onChange({ ...request, auth: { ...request.auth, apiKeyName: e.target.value } })}
                    placeholder="X-API-Key"
                    className="w-full px-3 py-2 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2D2A33] focus:outline-none focus:border-[#7253A6]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium">Key Value</label>
                  <input
                    type={showSecrets ? 'text' : 'password'}
                    value={request.auth.apiKeyValue || ''}
                    onChange={(e) => onChange({ ...request, auth: { ...request.auth, apiKeyValue: e.target.value } })}
                    placeholder="Value or {{api_key}}"
                    className="w-full px-3 py-2 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2D2A33] focus:outline-none focus:border-[#7253A6]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium">Attach In</label>
                  <select
                    value={request.auth.apiKeyIn || 'header'}
                    onChange={(e) =>
                      onChange({ ...request, auth: { ...request.auth, apiKeyIn: e.target.value as 'header' | 'query' } })
                    }
                    className="w-full px-3 py-2 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2D2A33] focus:outline-none focus:border-[#7253A6]"
                  >
                    <option value="header">Request Header</option>
                    <option value="query">Query Parameter</option>
                  </select>
                </div>
              </div>
            )}

            {request.auth.type === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium">Header Name</label>
                  <input
                    type="text"
                    value={request.auth.customHeaderName || ''}
                    onChange={(e) =>
                      onChange({ ...request, auth: { ...request.auth, customHeaderName: e.target.value } })
                    }
                    placeholder="X-Custom-Auth"
                    className="w-full px-3 py-2 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2D2A33] focus:outline-none focus:border-[#7253A6]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium">Header Value</label>
                  <input
                    type={showSecrets ? 'text' : 'password'}
                    value={request.auth.customHeaderValue || ''}
                    onChange={(e) =>
                      onChange({ ...request, auth: { ...request.auth, customHeaderValue: e.target.value } })
                    }
                    placeholder="Signature or token"
                    className="w-full px-3 py-2 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2D2A33] focus:outline-none focus:border-[#7253A6]"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'body' && (
          <div className="flex flex-col h-full space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-0.5 rounded bg-[#ECE9EF] dark:bg-[#2D2A33]">
                {(
                  [
                    ['none', 'None'],
                    ['json', 'JSON'],
                    ['raw', 'Raw Text'],
                    ['urlencoded', 'Form URL-Encoded'],
                    ['multipart', 'Multipart Form'],
                  ] as Array<[BodyMode, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChange({ ...request, body: { ...request.body, mode } })}
                    className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap cursor-pointer ${
                      request.body.mode === mode
                        ? 'bg-white dark:bg-[#3F3B4A] text-[#25232A] dark:text-[#F8F7F5] font-medium'
                        : 'text-[#625C6D] dark:text-[#A49CB2] hover:text-[#25232A] dark:hover:text-[#F8F7F5]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {request.body.mode === 'json' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const tpl = BODY_TEMPLATES.find((t) => t.label === e.target.value);
                      if (tpl) {
                        onChange({ ...request, body: { ...request.body, raw: tpl.json } });
                      }
                      e.target.value = '';
                    }}
                    className="px-2 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#2D2A33]"
                  >
                    <option value="">Insert template...</option>
                    {BODY_TEMPLATES.map((t) => (
                      <option key={t.label} value={t.label}>
                        {t.label}
                      </option>
                    ))}
                  </select>
