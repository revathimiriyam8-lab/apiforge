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
