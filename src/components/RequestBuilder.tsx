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
                  <button
                    type="button"
                    onClick={() => formatJsonBody(false)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                  >
                    <Wand2 className="w-3 h-3" />
                    Format
                  </button>
                  <button
                    type="button"
                    onClick={() => formatJsonBody(true)}
                    className="px-2 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                  >
                    Minify
                  </button>
                  <button
                    type="button"
                    onClick={() => setJsonPreviewMode((v) => !v)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                  >
                    <Code2 className="w-3 h-3" />
                    {jsonPreviewMode ? 'Edit' : 'Highlight'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSchemaOpen((v) => !v)}
                    className={`px-2 py-1 text-xs rounded border cursor-pointer ${
                      schemaOpen
                        ? 'border-[#7253A6] dark:border-[#C9B8E8] bg-[#7253A6]/12 text-[#7253A6] dark:text-[#C9B8E8]'
                        : 'border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D]'
                    }`}
                  >
                    JSON Schema
                  </button>
                </div>
              )}
            </div>

            {request.body.mode === 'json' && schemaOpen && (
              <div className="p-2.5 rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2A2730] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold">Validate Body Against JSON Schema</span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await api.validateJson(request.body.raw, schemaDraft);
                        setSchemaResult({
                          valid: res.valid,
                          message: res.valid ? 'Body matches JSON Schema.' : res.message || 'Validation failed.',
                        });
                      } catch (err) {
                        setSchemaResult({
                          valid: false,
                          message: err instanceof Error ? err.message : 'Schema check failed.',
                        });
                      }
                    }}
                    className="px-2.5 py-1 text-[11px] font-medium rounded bg-[#7253A6] text-white hover:bg-[#614492] cursor-pointer"
                  >
                    Validate
                  </button>
                </div>
                <textarea
                  value={schemaDraft}
                  onChange={(e) => setSchemaDraft(e.target.value)}
                  rows={3}
                  spellCheck={false}
                  className="w-full p-2 font-mono text-[11.5px] rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#201E24] focus:outline-none focus:border-[#7253A6]"
                />
                {schemaResult && (
                  <div
                    className={`text-[11px] font-mono ${
                      schemaResult.valid
                        ? 'text-[#2D8A62] dark:text-[#6FD1A3]'
                        : 'text-[#B83B57] dark:text-[#F09BB0]'
                    }`}
                  >
                    {schemaResult.message}
                  </div>
                )}
              </div>
            )}

            {request.body.mode === 'none' && (
              <div className="py-8 text-center text-xs text-[#7A7385] dark:text-[#928A9F]">
                This request does not send a body payload. Choose JSON, Raw Text, or Form Data above.
              </div>
            )}

            {(request.body.mode === 'json' || request.body.mode === 'raw') && (
              <div className="flex-1 flex flex-col min-h-[160px] space-y-1.5">
                {request.body.mode === 'json' && (
                  <div className="flex items-center justify-between text-[11px]">
                    {jsonValidation.valid ? (
                      <span className="text-[#2D8A62] dark:text-[#6FD1A3] inline-flex items-center gap-1">
                        <Check className="w-3 h-3" />
                        Valid JSON syntax
                      </span>
                    ) : (
                      <span className="text-[#B83B57] dark:text-[#F09BB0] font-mono">
                        JSON error: {jsonValidation.error}
                      </span>
                    )}
                    <span className="text-[#8A8296] font-mono tabular-nums">
                      {request.body.raw.length} chars
                    </span>
                  </div>
                )}

                {request.body.mode === 'json' && jsonPreviewMode ? (
                  <div className="flex-1 min-h-[150px] rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#201E24] overflow-hidden">
                    <JsonSyntaxView text={request.body.raw} isJson />
                  </div>
                ) : (
                  <textarea
                    value={request.body.raw}
                    onChange={(e) => onChange({ ...request, body: { ...request.body, raw: e.target.value } })}
                    placeholder={
                      request.body.mode === 'json'
                        ? '{\n  "key": "value"\n}'
                        : 'Enter raw request payload...'
                    }
                    spellCheck={false}
                    className="flex-1 min-h-[150px] w-full p-3 font-mono text-xs leading-relaxed rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#201E24] text-[#25232A] dark:text-[#F8F7F5] focus:outline-none focus:border-[#7253A6] dark:focus:border-[#C9B8E8] resize-y"
                  />
                )}
              </div>
            )}

            {(request.body.mode === 'urlencoded' || request.body.mode === 'multipart') && (
              <KeyValueTable
                rows={request.body.formRows || []}
                onChange={(formRows) => onChange({ ...request, body: { ...request.body, formRows } })}
                keyPlaceholder="Field name"
                valuePlaceholder="Field value"
              />
            )}
          </div>
        )}

        {activeTab === 'tests' && (
          <div className="space-y-4">
            {/* Visual Assertions */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#25232A] dark:text-[#F8F7F5]">Automated Assertions</h4>
                <button
                  type="button"
                  onClick={addAssertion}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add assertion
                </button>
              </div>

              <div className="space-y-1.5">
                {(request.assertions || []).length === 0 && (
                  <div className="p-3 rounded border border-[#ECE9EF] dark:border-[#383440] text-xs text-[#7A7385] dark:text-[#928A9F]">
                    No assertion rules added yet. Add rules to verify status codes, latency thresholds, headers, or JSON properties automatically after every request.
                  </div>
                )}
                {(request.assertions || []).map((rule) => {
                  const meta = ASSERTION_OPTIONS.find((o) => o.value === rule.type) || ASSERTION_OPTIONS[0];
                  return (
                    <div
                      key={rule.id}
                      className="flex flex-wrap items-center gap-2 p-2 rounded border border-[#ECE9EF] dark:border-[#383440] bg-[#F8F7F5]/60 dark:bg-[#2A2730]"
                    >
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) => updateAssertion(rule.id, { enabled: e.target.checked })}
                        className="accent-[#7253A6] cursor-pointer"
                      />
                      <select
                        value={rule.type}
                        onChange={(e) => {
                          const nextType = e.target.value as AssertionType;
                          const nextMeta = ASSERTION_OPTIONS.find((o) => o.value === nextType);
                          updateAssertion(rule.id, {
                            type: nextType,
                            target: nextMeta?.needsTarget ? rule.target || nextMeta.targetHint : nextMeta?.targetHint || '',
                            expected: rule.expected || nextMeta?.expectedHint || '',
                          });
                        }}
                        className="px-2 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#25232A]"
                      >
                        {ASSERTION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      {meta.needsTarget && (
                        <input
                          type="text"
                          value={rule.target}
                          onChange={(e) => updateAssertion(rule.id, { target: e.target.value })}
                          placeholder={meta.targetHint}
                          className="w-40 px-2 py-1 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#25232A] focus:outline-none focus:border-[#7253A6]"
                        />
                      )}
                      {rule.type !== 'header_exists' && rule.type !== 'json_exists' && (
                        <input
                          type="text"
                          value={rule.expected}
                          onChange={(e) => updateAssertion(rule.id, { expected: e.target.value })}
                          placeholder={meta.expectedHint}
                          className="flex-1 min-w-[120px] px-2 py-1 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#25232A] focus:outline-none focus:border-[#7253A6]"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => removeAssertion(rule.id)}
                        className="ml-auto p-1 text-[#8A8296] hover:text-[#B83B57] cursor-pointer"
                        title="Remove assertion"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Restricted Test Script DSL */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#25232A] dark:text-[#F8F7F5]">
                  Reusable Test Script (Restricted Safe DSL)
                </h4>
                <span className="text-[11px] text-[#6E667A] dark:text-[#9D95AB]">
                  Sandboxed parser · no arbitrary code execution
                </span>
              </div>
              <textarea
                value={request.testScript || ''}
                onChange={(e) => onChange({ ...request, testScript: e.target.value })}
                rows={4}
                spellCheck={false}
                placeholder={`# Supported statements (one per line):\nexpect status == 200\nexpect time < 1000\nexpect header content-type contains json\nexpect json $.id exists`}
                className="w-full p-2.5 font-mono text-xs leading-relaxed rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#201E24] text-[#25232A] dark:text-[#F8F7F5] focus:outline-none focus:border-[#7253A6]"
              />
              <p className="text-[11px] text-[#6E667A] dark:text-[#9890A6] font-mono">
                Syntax: expect status (==|!=|in) 200|2xx · expect time &lt; 800 · expect header &lt;name&gt; exists|contains &lt;val&gt; · expect json $.path exists|==|contains|&gt; &lt;val&gt; · expect body contains &lt;text&gt;
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Save-to-collection picker when request isn't in a collection yet */}
      {savePickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-lg border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#2D2A33] p-4 shadow-xl space-y-3">
            <h3 className="text-sm font-semibold">Save Request to Collection</h3>
            <div className="space-y-1.5">
              <label className="block text-xs text-[#625C6D] dark:text-[#A49CB2]">Destination collection</label>
              <select
                value={selectedSaveCol}
                onChange={(e) => setSelectedSaveCol(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#25232A]"
              >
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSavePickerOpen(false)}
                className="px-3 py-1.5 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedSaveCol}
                onClick={() => {
                  onSave(selectedSaveCol);
                  setSavePickerOpen(false);
                }}
                className="px-3 py-1.5 text-xs font-medium rounded bg-[#7253A6] text-white hover:bg-[#614492] cursor-pointer"
              >
                Save request
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
