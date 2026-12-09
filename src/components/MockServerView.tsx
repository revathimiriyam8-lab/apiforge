import React, { useState } from 'react';
import {
  Play,
  Plus,
  RefreshCw,
  Save,
  Send,
  Shield,
  Square,
  Trash2,
} from 'lucide-react';
import type { HttpMethod, MockRequestLog, MockRoute, MockServerConfig } from '../types/apiforge';
import { KeyValueTable } from './KeyValueTable';
import { methodTextClass } from './Sidebar';

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

interface MockServerViewProps {
  mocks: MockServerConfig[];
  mockLogs: MockRequestLog[];
  onSaveMocks: (next: MockServerConfig[]) => Promise<void>;
  onRefreshLogs: () => Promise<void>;
  onClearLogs: (serverId?: string) => Promise<void>;
  onTestRouteInWorkbench: (method: HttpMethod, mockUrl: string, name: string) => void;
}

export const MockServerView: React.FC<MockServerViewProps> = ({
  mocks,
  mockLogs,
  onSaveMocks,
  onRefreshLogs,
  onClearLogs,
  onTestRouteInWorkbench,
}) => {
  const [selectedServerId, setSelectedServerId] = useState<string>(mocks[0]?.id || '');
  const [selectedRouteId, setSelectedRouteId] = useState<string>(mocks[0]?.routes[0]?.id || '');
  const [creatingServer, setCreatingServer] = useState(false);
  const [newServerName, setNewServerName] = useState('');
  const [panelTab, setPanelTab] = useState<'routes' | 'logs'>('routes');
  const [saving, setSaving] = useState(false);

  const activeServer = mocks.find((m) => m.id === selectedServerId) || mocks[0] || null;
  const activeRoute = activeServer?.routes.find((r) => r.id === selectedRouteId) || activeServer?.routes[0] || null;
  const serverLogs = activeServer ? mockLogs.filter((l) => l.serverId === activeServer.id) : [];

  const updateServer = async (serverId: string, updater: (s: MockServerConfig) => MockServerConfig) => {
    setSaving(true);
    try {
      const next = mocks.map((m) => (m.id === serverId ? updater(m) : m));
      await onSaveMocks(next);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newServerName.trim()) return;
    const slug = newServerName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) || `mock-${Date.now()}`;
    const now = new Date().toISOString();
    const newServer: MockServerConfig = {
      id: mocks.some((m) => m.id === slug) ? `${slug}-${Date.now().toString(36)}` : slug,
      name: newServerName.trim(),
      description: 'Isolated local mock service.',
      running: true,
      routes: [
        {
          id: `mr-${Date.now()}`,
          name: 'Default Status',
          method: 'GET',
          path: '/status',
          statusCode: 200,
          delayMs: 20,
          headers: [],
          body: JSON.stringify({ ok: true, service: newServerName.trim() }, null, 2),
          enabled: true,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    await onSaveMocks([...mocks, newServer]);
    setSelectedServerId(newServer.id);
    setSelectedRouteId(newServer.routes[0].id);
    setNewServerName('');
    setCreatingServer(false);
  };

  const handleAddRoute = async () => {
    if (!activeServer) return;
    const nextRoute: MockRoute = {
      id: `mr-${Date.now()}`,
      name: 'New Mock Route',
      method: 'GET',
      path: '/items',
      statusCode: 200,
      delayMs: 25,
      headers: [],
      body: JSON.stringify({ items: [], mock: true }, null, 2),
      enabled: true,
    };
    await updateServer(activeServer.id, (s) => ({ ...s, routes: [...s.routes, nextRoute] }));
    setSelectedRouteId(nextRoute.id);
  };

  const updateRouteLocal = (patch: Partial<MockRoute>) => {
    if (!activeServer || !activeRoute) return;
    const next = mocks.map((m) =>
      m.id === activeServer.id
        ? { ...m, routes: m.routes.map((r) => (r.id === activeRoute.id ? { ...r, ...patch } : r)) }
        : m
    );
    void onSaveMocks(next);
  };

  return (
    <div className="w-full flex h-full bg-[#F8F7F5] dark:bg-[#25232A] overflow-hidden">
      {/* Left column: Mock Servers List */}
      <div className="w-64 border-r border-[#E3DEE9] dark:border-[#383440] bg-[#F8F7F5] dark:bg-[#222027] flex flex-col">
        <div className="p-3 border-b border-[#E3DEE9] dark:border-[#383440] space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#25232A] dark:text-[#F8F7F5]">Local Mock Servers</h2>
            <button
              type="button"
              onClick={() => setCreatingServer((v) => !v)}
              className="p-1 rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] text-[#7253A6] dark:text-[#C9B8E8] cursor-pointer"
              title="New Mock Server"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          {creatingServer && (
            <form onSubmit={handleCreateServer} className="flex gap-1">
              <input
                autoFocus
                value={newServerName}
                onChange={(e) => setNewServerName(e.target.value)}
                placeholder="Billing Mock..."
                className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-[#7253A6] bg-white dark:bg-[#25232A]"
              />
              <button type="submit" className="px-2 py-1 text-xs rounded bg-[#7253A6] text-white cursor-pointer">
                Add
              </button>
            </form>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {mocks.map((srv) => {
            const selected = activeServer?.id === srv.id;
            return (
              <div
                key={srv.id}
                onClick={() => {
                  setSelectedServerId(srv.id);
                  setSelectedRouteId(srv.routes[0]?.id || '');
                }}
                className={`p-2.5 rounded cursor-pointer border transition-colors ${
                  selected
                    ? 'border-[#7253A6] dark:border-[#C9B8E8] bg-white dark:bg-[#2D2A33]'
                    : 'border-transparent hover:bg-[#ECE9EF]/80 dark:hover:bg-[#2E2B36]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold truncate">{srv.name}</span>
                  <span
                    className={`text-[10.5px] font-mono ${
                      srv.running ? 'text-[#2D8A62] dark:text-[#6FD1A3]' : 'text-[#8A8296]'
                    }`}
                  >
                    {srv.running ? 'Running' : 'Stopped'}
                  </span>
                </div>
                <div className="mt-1 text-[11px] font-mono text-[#7A7385] dark:text-[#9890A6] truncate">
                  /mock-server/{srv.id}
                </div>
                <div className="mt-0.5 text-[10.5px] text-[#7A7385] dark:text-[#9890A6]">
                  {srv.routes.length} route{srv.routes.length === 1 ? '' : 's'}
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-3 border-t border-[#E3DEE9] dark:border-[#383440] text-[11px] text-[#625C6D] dark:text-[#A49CB2] flex items-start gap-2">
          <Shield className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#7253A6] dark:text-[#C9B8E8]" />
          <span>Isolated local dispatcher. Never proxies external networks or exposes credentials.</span>
        </div>
      </div>

      {/* Main area */}
      {activeServer ? (
        <div className="flex-1 flex flex-col min-w-0">
          {/* Server header */}
          <div className="px-5 py-3 border-b border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2A2730] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-base font-semibold text-[#25232A] dark:text-[#F8F7F5]">{activeServer.name}</h1>
                <span className="font-mono text-xs text-[#7253A6] dark:text-[#C9B8E8]">
                  /mock-server/{activeServer.id}
                </span>
              </div>
              <p className="text-xs text-[#625C6D] dark:text-[#A49CB2]">{activeServer.description}</p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => updateServer(activeServer.id, (s) => ({ ...s, running: !s.running }))}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded cursor-pointer whitespace-nowrap ${
                  activeServer.running
                    ? 'bg-[#B83B57] hover:bg-[#9E2F48] text-white'
                    : 'bg-[#2D8A62] hover:bg-[#23704F] text-white'
                }`}
              >
                {activeServer.running ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    Stop Server
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3 fill-current" />
                    Start Server
                  </>
                )}
              </button>
              {mocks.length > 1 && (
                <button
                  type="button"
                  onClick={async () => {
                    const remaining = mocks.filter((m) => m.id !== activeServer.id);
                    await onSaveMocks(remaining);
                    setSelectedServerId(remaining[0]?.id || '');
                  }}
                  className="p-1.5 rounded border border-[#DDD7E4] dark:border-[#413D4B] text-[#B83B57] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                  title="Delete mock server"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Sub-navigation: Routes vs Logs */}
          <div className="flex items-center justify-between px-5 border-b border-[#E3DEE9] dark:border-[#383440] bg-[#F8F7F5] dark:bg-[#25232A]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPanelTab('routes')}
                className={`px-3 py-2 text-xs font-medium border-b-2 cursor-pointer ${
                  panelTab === 'routes'
                    ? 'border-[#7253A6] dark:border-[#C9B8E8] text-[#25232A] dark:text-[#F8F7F5]'
                    : 'border-transparent text-[#625C6D] dark:text-[#A49CB2]'
                }`}
              >
                Routes ({activeServer.routes.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setPanelTab('logs');
                  void onRefreshLogs();
                }}
                className={`px-3 py-2 text-xs font-medium border-b-2 cursor-pointer ${
                  panelTab === 'logs'
                    ? 'border-[#7253A6] dark:border-[#C9B8E8] text-[#25232A] dark:text-[#F8F7F5]'
                    : 'border-transparent text-[#625C6D] dark:text-[#A49CB2]'
                }`}
              >
                Received Requests ({serverLogs.length})
              </button>
            </div>
            {saving && <span className="text-[11px] text-[#7A7385]">Saving...</span>}
          </div>

          {panelTab === 'routes' ? (
            <div className="flex-1 flex min-h-0 overflow-hidden">
              {/* Route list */}
              <div className="w-72 border-r border-[#E3DEE9] dark:border-[#383440] flex flex-col bg-white dark:bg-[#25232A]">
                <div className="p-2.5 border-b border-[#ECE9EF] dark:border-[#383440]">
                  <button
                    type="button"
                    onClick={handleAddRoute}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Route
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-2 space-y-1">
                  {activeServer.routes.map((route) => {
                    const sel = activeRoute?.id === route.id;
                    return (
                      <div
                        key={route.id}
                        onClick={() => setSelectedRouteId(route.id)}
                        className={`p-2 rounded cursor-pointer text-xs border ${
                          sel
                            ? 'border-[#7253A6] dark:border-[#C9B8E8] bg-[#F8F7F5] dark:bg-[#2E2B36]'
                            : 'border-transparent hover:bg-[#F8F7F5] dark:hover:bg-[#2C2933]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-mono font-semibold ${methodTextClass(route.method)}`}>
                            {route.method}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-[#7A7385]">
                            {route.statusCode} · {route.delayMs}ms
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono truncate text-[#25232A] dark:text-[#F8F7F5]">{route.path}</div>
                        <div className="text-[11px] text-[#7A7385] dark:text-[#9890A6] truncate">{route.name}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Route editor */}
              {activeRoute ? (
                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={activeRoute.enabled}
                        onChange={(e) => updateRouteLocal({ enabled: e.target.checked })}
                        className="accent-[#7253A6]"
                      />
                      <input
                        value={activeRoute.name}
                        onChange={(e) => updateRouteLocal({ name: e.target.value })}
                        className="text-sm font-semibold bg-transparent border-b border-transparent focus:border-[#7253A6] focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const samplePath = activeRoute.path.replace(/:([a-zA-Z0-9_]+)/g, '42');
                          const querySuffix = activeRoute.matchQueryKey
                            ? `?${encodeURIComponent(activeRoute.matchQueryKey)}=${encodeURIComponent(activeRoute.matchQueryValue || 'sample')}`
                            : '';
                          onTestRouteInWorkbench(
                            activeRoute.method,
                            `/mock-server/${activeServer.id}${samplePath.startsWith('/') ? samplePath : `/${samplePath}`}${querySuffix}`,
                            `Mock: ${activeRoute.name}`
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-[#7253A6] hover:bg-[#614492] text-white cursor-pointer whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Try in Workbench
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const nextRoutes = activeServer.routes.filter((r) => r.id !== activeRoute.id);
                          void updateServer(activeServer.id, (s) => ({ ...s, routes: nextRoutes }));
                          setSelectedRouteId(nextRoutes[0]?.id || '');
                        }}
                        className="p-1.5 rounded border border-[#DDD7E4] dark:border-[#413D4B] text-[#B83B57] cursor-pointer"
                        title="Delete route"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-xs font-medium">Method</label>
                      <select
                        value={activeRoute.method}
                        onChange={(e) => updateRouteLocal({ method: e.target.value as HttpMethod })}
                        className="w-full px-2.5 py-1.5 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#2D2A33]"
                      >
                        {METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-6 space-y-1">
                      <label className="text-xs font-medium">Route Path (supports :param)</label>
                      <input
                        value={activeRoute.path}
                        onChange={(e) => updateRouteLocal({ path: e.target.value })}
                        placeholder="/users/:id"
                        className="w-full px-3 py-1.5 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#2D2A33]"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-xs font-medium">Status Code</label>
                      <input
                        type="number"
                        min={100}
                        max={599}
                        value={activeRoute.statusCode}
                        onChange={(e) => updateRouteLocal({ statusCode: Number(e.target.value) || 200 })}
                        className="w-full px-2.5 py-1.5 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#2D2A33]"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <label className="text-xs font-medium">Delay (ms)</label>
                      <input
                        type="number"
                        min={0}
                        max={3000}
                        value={activeRoute.delayMs}
                        onChange={(e) => updateRouteLocal({ delayMs: Math.min(3000, Math.max(0, Number(e.target.value) || 0)) })}
                        className="w-full px-2.5 py-1.5 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#2D2A33]"
                      />
                    </div>
                  </div>

                  {/* Optional request matching */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 p-3 rounded border border-[#ECE9EF] dark:border-[#383440] bg-white dark:bg-[#2A2730]">
                    <div className="space-y-1">
                      <label className="text-[11px] text-[#625C6D] dark:text-[#A49CB2]">Match Query Key</label>
                      <input
                        value={activeRoute.matchQueryKey || ''}
                        onChange={(e) => updateRouteLocal({ matchQueryKey: e.target.value })}
                        placeholder="Optional (e.g. role)"
                        className="w-full px-2 py-1 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#25232A]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-[#625C6D] dark:text-[#A49CB2]">Match Query Value</label>
                      <input
                        value={activeRoute.matchQueryValue || ''}
                        onChange={(e) => updateRouteLocal({ matchQueryValue: e.target.value })}
                        placeholder="Optional"
                        className="w-full px-2 py-1 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#25232A]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-[#625C6D] dark:text-[#A49CB2]">Match Header Key</label>
                      <input
                        value={activeRoute.matchHeaderKey || ''}
                        onChange={(e) => updateRouteLocal({ matchHeaderKey: e.target.value })}
                        placeholder="Optional"
                        className="w-full px-2 py-1 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#25232A]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-[#625C6D] dark:text-[#A49CB2]">Match Header Value</label>
                      <input
                        value={activeRoute.matchHeaderValue || ''}
                        onChange={(e) => updateRouteLocal({ matchHeaderValue: e.target.value })}
                        placeholder="Optional"
                        className="w-full px-2 py-1 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#25232A]"
                      />
                    </div>
                  </div>

                  {/* Response headers */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold">Response Headers</div>
                    <KeyValueTable
                      rows={activeRoute.headers || []}
                      onChange={(headers) => updateRouteLocal({ headers })}
                      keyPlaceholder="Header name"
                      valuePlaceholder="Header value"
                      validateHeaderNames
                      showDescription={false}
                    />
                  </div>

                  {/* JSON Response body */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold">Response Body (JSON)</label>
                      <span className="text-[11px] text-[#6E667A] dark:text-[#9890A6] font-mono">
                        Template tokens: {'{{$param.id}}'} · {'{{$query.key}}'}
                      </span>
                    </div>
                    <textarea
                      value={activeRoute.body}
                      onChange={(e) => updateRouteLocal({ body: e.target.value })}
                      rows={10}
                      spellCheck={false}
                      className="w-full p-3 font-mono text-xs leading-relaxed rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#1E1C22] focus:outline-none focus:border-[#7253A6]"
                    />
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-[#6E667A] dark:text-[#9890A6]">
                    <Save className="w-3.5 h-3.5" />
                    Changes persist automatically to <span className="font-mono">APIForgeProjects/mocks/mocks.json</span>.
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center text-xs text-[#7A7385]">
                  Select or add a mock route to configure its response.
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs text-[#625C6D] dark:text-[#A49CB2]">
                  Inspect requests dispatched to <span className="font-mono">/mock-server/{activeServer.id}/*</span> (auth headers automatically redacted).
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void onRefreshLogs()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={() => void onClearLogs(activeServer.id)}
                    className="px-2.5 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] text-[#B83B57] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                  >
                    Clear logs
                  </button>
                </div>
              </div>

              {serverLogs.length === 0 ? (
                <div className="p-8 text-center rounded border border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2A2730] text-xs text-[#7A7385]">
                  No requests received by this mock server yet. Click "Try in Workbench" on any route and send a request.
                </div>
              ) : (
                <div className="space-y-2">
                  {serverLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3 rounded border border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2A2730] space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-mono">
                          <span className={`font-semibold ${methodTextClass(log.method)}`}>{log.method}</span>
                          <span>{log.path}</span>
                          {log.matchedRouteName && (
                            <span className="font-sans text-[11px] text-[#7A7385]">→ {log.matchedRouteName}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-[#6E667A] dark:text-[#A49CB2]">
                          <span
                            className={
                              log.statusCode >= 200 && log.statusCode < 300
                                ? 'text-[#2D8A62] dark:text-[#6FD1A3]'
                                : 'text-[#B83B57] dark:text-[#F09BB0]'
                            }
                          >
                            {log.statusCode}
                          </span>
                          <span>·</span>
                          <span>{log.durationMs} ms</span>
                          <span>·</span>
                          <span>{new Date(log.timestamp).toLocaleTimeString()}</span>
                        </div>
                      </div>
                      {Object.keys(log.query || {}).length > 0 && (
                        <div className="font-mono text-[11px] text-[#625C6D] dark:text-[#A49CB2]">
                          Query: {JSON.stringify(log.query)}
                        </div>
                      )}
                      {log.body && (
                        <pre className="p-2 rounded bg-[#F8F7F5] dark:bg-[#1E1C22] font-mono text-[11px] overflow-x-auto">
                          {log.body}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center text-xs text-[#7A7385]">
          Create a mock server to start defining isolated local API routes.
        </div>
      )}
    </div>
  );
};
