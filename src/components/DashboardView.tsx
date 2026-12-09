import React, { useMemo } from 'react';
import { ArrowUpRight, FolderOpen, Globe, Layers, Plus, Server, Sliders } from 'lucide-react';
import type {
  ApiCollection,
  ApiEnvironment,
  ApiRequestItem,
  HistoryEntry,
  MockServerConfig,
  WorkspaceSection,
} from '../types/apiforge';
import { formatBytes } from '../utils/variables';
import { methodTextClass } from './Sidebar';

interface DashboardViewProps {
  collections: ApiCollection[];
  environments: ApiEnvironment[];
  activeEnvId: string | null;
  history: HistoryEntry[];
  mocks: MockServerConfig[];
  onNewRequest: () => void;
  onOpenRequest: (collectionId: string, req: ApiRequestItem) => void;
  onOpenHistory: (entry: HistoryEntry) => void;
  onSelectEnv: (id: string) => void;
  onOpenEnvModal: () => void;
  onNavigate: (section: WorkspaceSection) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  collections,
  environments,
  activeEnvId,
  history,
  mocks,
  onNewRequest,
  onOpenRequest,
  onOpenHistory,
  onSelectEnv,
  onOpenEnvModal,
  onNavigate,
}) => {
  const stats = useMemo(() => {
    const totalSaved = collections.reduce((acc, c) => acc + c.requests.length, 0);
    const totalSent = history.length;
    const avgMs =
      totalSent > 0 ? Math.round(history.reduce((acc, h) => acc + h.durationMs, 0) / totalSent) : 0;
    const successCount = history.filter((h) => h.statusCode !== null && h.statusCode >= 200 && h.statusCode < 300).length;
    const errorCount = history.filter((h) => h.statusCode === null || h.statusCode >= 400).length;
    const runningMocks = mocks.filter((m) => m.running).length;
    return { totalSaved, totalSent, avgMs, successCount, errorCount, runningMocks };
  }, [collections, history, mocks]);

  return (
    <div className="w-full h-full overflow-y-auto bg-[#F8F7F5] dark:bg-[#25232A]">
      <div className="w-full">
        {/* Header — full edge-to-edge */}
        <div className="w-full px-5 py-4 flex flex-wrap items-end justify-between gap-4 border-b border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2A2730]">
          <div>
            <h1 className="text-xl font-semibold text-[#25232A] dark:text-[#F8F7F5]">Workspace Overview</h1>
            <p className="text-xs text-[#625C6D] dark:text-[#A49CB2] mt-1">
              Local JSON storage in <span className="font-mono">APIForgeProjects/</span> · Zero external databases
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onNewRequest}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#7253A6] hover:bg-[#614492] text-white whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Request
            </button>
            <button
              type="button"
              onClick={() => onNavigate('mocks')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#2D2A33] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] whitespace-nowrap cursor-pointer"
            >
              <Server className="w-3.5 h-3.5" />
              Mock Servers
            </button>
          </div>
        </div>

        {/* Summary KPI Strip — full edge-to-edge hairline grid */}
        <div className="w-full grid grid-cols-2 lg:grid-cols-4 border-b border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2C2933]">
          <div className="p-5 border-b lg:border-b-0 border-r border-[#E3DEE9] dark:border-[#383440]">
            <div className="text-xs text-[#625C6D] dark:text-[#A49CB2]">Saved Endpoints</div>
            <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-[#25232A] dark:text-[#F8F7F5]">
              {stats.totalSaved}
            </div>
            <div className="mt-1 text-[11px] text-[#7A7385] dark:text-[#9890A6]">
              Across {collections.length} collection{collections.length === 1 ? '' : 's'}
            </div>
          </div>

          <div className="p-5 border-b lg:border-b-0 lg:border-r border-[#E3DEE9] dark:border-[#383440]">
            <div className="text-xs text-[#625C6D] dark:text-[#A49CB2]">Recorded Requests</div>
            <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-[#25232A] dark:text-[#F8F7F5]">
              {stats.totalSent}
            </div>
            <div className="mt-1 text-[11px] font-mono tabular-nums text-[#7A7385] dark:text-[#9890A6]">
              <span className="text-[#2D8A62] dark:text-[#6FD1A3]">{stats.successCount} 2xx</span> ·{' '}
              <span className="text-[#B83B57] dark:text-[#F09BB0]">{stats.errorCount} err</span>
            </div>
          </div>

          <div className="p-5 border-r border-[#E3DEE9] dark:border-[#383440]">
            <div className="text-xs text-[#625C6D] dark:text-[#A49CB2]">Average Latency</div>
            <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-[#25232A] dark:text-[#F8F7F5]">
              {stats.avgMs} <span className="text-sm font-normal text-[#7A7385]">ms</span>
            </div>
            <div className="mt-1 text-[11px] text-[#7A7385] dark:text-[#9890A6]">
              Measured across executed calls
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-[#625C6D] dark:text-[#A49CB2]">Local Mock Servers</div>
            <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-[#25232A] dark:text-[#F8F7F5]">
              {stats.runningMocks} / {mocks.length}
            </div>
            <div className="mt-1 text-[11px] text-[#7A7385] dark:text-[#9890A6]">
              Isolated local mock services running
            </div>
          </div>
        </div>

        {/* Two-column workspace body — full width */}
        <div className="w-full p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Saved Collections & Environments */}
          <div className="lg:col-span-5 space-y-6">
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#25232A] dark:text-[#F8F7F5]">Saved Collections</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('docs')}
                  className="text-xs text-[#7253A6] dark:text-[#C9B8E8] hover:underline cursor-pointer"
                >
                  Open Docs
                </button>
              </div>
              <div className="divide-y divide-[#ECE9EF] dark:divide-[#383440] rounded-md border border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2C2933]">
                {collections.map((col) => (
                  <div key={col.id} className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#25232A] dark:text-[#F8F7F5] flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-[#7253A6] dark:text-[#C9B8E8]" />
                          {col.name}
                        </div>
                        <p className="text-[11.5px] text-[#625C6D] dark:text-[#A49CB2] mt-0.5">{col.description}</p>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-[#7A7385] shrink-0">
                        {col.requests.length} req
                      </span>
                    </div>
                    {col.requests.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {col.requests.slice(0, 3).map((req) => (
                          <button
                            key={req.id}
                            type="button"
                            onClick={() => {
                              onOpenRequest(col.id, req);
                              onNavigate('workbench');
                            }}
                            className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] rounded border border-[#E3DEE9] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#25232A] hover:border-[#7253A6] dark:hover:border-[#C9B8E8] cursor-pointer"
                          >
                            <span className={`font-mono font-semibold ${methodTextClass(req.method)}`}>{req.method}</span>
                            <span className="truncate max-w-[140px]">{req.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#25232A] dark:text-[#F8F7F5]">Environments</h2>
                <button
                  type="button"
                  onClick={onOpenEnvModal}
                  className="inline-flex items-center gap-1 text-xs text-[#7253A6] dark:text-[#C9B8E8] hover:underline cursor-pointer"
                >
                  <Sliders className="w-3 h-3" />
                  Manage
                </button>
              </div>
              <div className="divide-y divide-[#ECE9EF] dark:divide-[#383440] rounded-md border border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2C2933]">
                {environments.map((env) => {
                  const active = env.id === activeEnvId;
                  return (
                    <div
                      key={env.id}
                      onClick={() => onSelectEnv(env.id)}
                      className={`p-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        active ? 'bg-[#7253A6]/8 dark:bg-[#C9B8E8]/10' : 'hover:bg-[#F8F7F5] dark:hover:bg-[#322E3A]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#25232A] dark:text-[#F8F7F5] flex items-center gap-2">
                          <Globe className="w-3.5 h-3.5 text-[#7253A6] dark:text-[#C9B8E8]" />
                          {env.name}
                          {active && <span className="text-[11px] text-[#7253A6] dark:text-[#C9B8E8]">· Active</span>}
                        </div>
                        <div className="text-[11px] font-mono text-[#7A7385] dark:text-[#9890A6] truncate mt-0.5">
                          {env.baseUrl}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-[#7A7385] shrink-0">
                        {env.variables.length} vars
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right: Recent Requests */}
          <div className="lg:col-span-7 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#25232A] dark:text-[#F8F7F5]">Recent Requests</h2>
              <button
                type="button"
                onClick={() => onNavigate('performance')}
                className="text-xs text-[#7253A6] dark:text-[#C9B8E8] hover:underline cursor-pointer"
              >
                Performance Analysis
              </button>
            </div>
            <div className="rounded-md border border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2C2933] overflow-hidden">
              {history.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <FolderOpen className="w-5 h-5 mx-auto text-[#8A8296]" />
                  <p className="text-xs font-medium text-[#25232A] dark:text-[#F8F7F5]">No requests executed yet</p>
                  <p className="text-xs text-[#625C6D] dark:text-[#A49CB2]">
                    Open any collection endpoint or create a new request in the Workbench to run real HTTP calls.
                  </p>
                </div>
              ) : (
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#F8F7F5] dark:bg-[#26232C] text-left text-[#625C6D] dark:text-[#A49CB2] border-b border-[#ECE9EF] dark:border-[#383440]">
                      <th className="py-2 px-3 font-medium w-16">Method</th>
                      <th className="py-2 px-3 font-medium">Endpoint</th>
                      <th className="py-2 px-3 font-medium text-right w-16">Status</th>
                      <th className="py-2 px-3 font-medium text-right w-20">Time</th>
                      <th className="py-2 px-3 font-medium text-right w-20">Size</th>
                      <th className="py-2 px-2 w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE9EF] dark:divide-[#35313E]">
                    {history.slice(0, 12).map((item) => (
                      <tr
                        key={item.id}
                        onClick={() => {
                          onOpenHistory(item);
                          onNavigate('workbench');
                        }}
                        className="hover:bg-[#F8F7F5] dark:hover:bg-[#332F3B] cursor-pointer"
                      >
                        <td className={`py-2.5 px-3 font-mono font-semibold ${methodTextClass(item.method)}`}>
                          {item.method}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-mono text-[#25232A] dark:text-[#F8F7F5] truncate max-w-[300px]">
                            {item.resolvedUrl || item.url}
                          </div>
                          <div className="text-[10.5px] text-[#7A7385] dark:text-[#9890A6]">
                            {item.targetType === 'mock' ? 'Local Mock' : 'External'} ·{' '}
                            {new Date(item.timestamp).toLocaleTimeString()}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <span
                            className={
                              item.statusCode && item.statusCode >= 200 && item.statusCode < 300
                                ? 'text-[#2D8A62] dark:text-[#6FD1A3]'
                                : 'text-[#B83B57] dark:text-[#F09BB0]'
                            }
                          >
                            {item.statusCode ?? 'ERR'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#625C6D] dark:text-[#B5AEC3]">
                          {item.durationMs} ms
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#625C6D] dark:text-[#B5AEC3]">
                          {formatBytes(item.sizeBytes)}
                        </td>
                        <td className="py-2.5 px-2 text-right text-[#8A8296]">
                          <ArrowUpRight className="w-3.5 h-3.5 inline" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
