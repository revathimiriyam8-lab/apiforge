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
