import React, { useMemo, useRef, useState } from 'react';
import { Play, Square } from 'lucide-react';
import type { ApiCollection, ApiEnvironment, ApiSettings, HistoryEntry } from '../types/apiforge';
import { api } from '../utils/api';
import { buildEnvMap, formatBytes, getSecretValues, resolveAuth, resolveBody, resolveKeyValueRows, resolveTemplateString } from '../utils/variables';
import { methodTextClass } from './Sidebar';

interface PerformanceViewProps {
  collections: ApiCollection[];
  activeEnv: ApiEnvironment | null;
  history: HistoryEntry[];
  settings: ApiSettings;
  onHistoryUpdated: (next: HistoryEntry[]) => void;
}

interface SequentialRunSample {
  iteration: number;
  status: number | null;
  durationMs: number;
  sizeBytes: number;
  ok: boolean;
  error?: string;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export const PerformanceView: React.FC<PerformanceViewProps> = ({
  collections,
  activeEnv,
  history,
  settings,
  onHistoryUpdated,
}) => {
  const allRequests = useMemo(
    () =>
      collections.flatMap((c) =>
        c.requests.map((r) => ({ collectionId: c.id, collectionName: c.name, request: r }))
      ),
    [collections]
  );

  const [selectedKey, setSelectedKey] = useState<string>(
    allRequests[0] ? `${allRequests[0].collectionId}:${allRequests[0].request.id}` : ''
  );
  const [iterations, setIterations] = useState(5);
  const [delayMs, setDelayMs] = useState(250);
  const [running, setRunning] = useState(false);
  const [samples, setSamples] = useState<SequentialRunSample[]>([]);
  const stopFlagRef = useRef(false);

  const metrics = useMemo(() => {
    const durations = history.map((h) => h.durationMs).sort((a, b) => a - b);
    const total = history.length;
    const avg = total ? Math.round(durations.reduce((a, b) => a + b, 0) / total) : 0;
    const min = durations[0] ?? 0;
    const max = durations[durations.length - 1] ?? 0;
    const p50 = percentile(durations, 50);
    const p95 = percentile(durations, 95);
    const avgSize = total ? Math.round(history.reduce((a, b) => a + b.sizeBytes, 0) / total) : 0;

    const dist = { s2xx: 0, s3xx: 0, s4xx: 0, s5xx: 0, err: 0 };
    for (const h of history) {
      if (h.statusCode === null) dist.err++;
      else if (h.statusCode < 300) dist.s2xx++;
      else if (h.statusCode < 400) dist.s3xx++;
      else if (h.statusCode < 500) dist.s4xx++;
      else dist.s5xx++;
    }
    return { total, avg, min, max, p50, p95, avgSize, dist };
  }, [history]);

  const recentPoints = useMemo(() => history.slice(0, 30).reverse(), [history]);
  const maxChartMs = useMemo(() => Math.max(100, ...recentPoints.map((p) => p.durationMs)), [recentPoints]);

  const runSequentialTest = async () => {
    const found = allRequests.find((item) => `${item.collectionId}:${item.request.id}` === selectedKey);
    if (!found) return;
    const boundedCount = Math.max(2, Math.min(iterations, 20));
    const boundedDelay = Math.max(100, Math.min(delayMs, 2000));

    stopFlagRef.current = false;
    setRunning(true);
    setSamples([]);

    const envMap = buildEnvMap(activeEnv);
    const req = found.request;

    for (let i = 1; i <= boundedCount; i++) {
      if (stopFlagRef.current) break;
      try {
        const resolvedUrl = resolveTemplateString(req.url.trim(), envMap);
        const res = await api.execute({
          requestId: `perf-${Date.now()}-${i}`,
          method: req.method,
          url: resolvedUrl,
          rawUrlTemplate: req.url,
          params: resolveKeyValueRows(req.params, envMap),
          headers: resolveKeyValueRows(req.headers, envMap),
          auth: resolveAuth(req.auth, envMap),
          body: resolveBody(req.body, envMap),
          timeoutMs: settings.defaultTimeoutMs,
          followRedirects: settings.followRedirects,
          maxRedirects: settings.maxRedirects,
          verifyTls: settings.verifyTls,
          collectionId: found.collectionId,
          savedRequestId: req.id,
          requestName: req.name,
          secretValues: getSecretValues(activeEnv, req.auth),
        });
        onHistoryUpdated(res.history);
        setSamples((prev) => [
          ...prev,
          {
            iteration: i,
            status: res.response.status,
            durationMs: res.response.durationMs,
            sizeBytes: res.response.sizeBytes,
            ok: res.response.ok,
            error: res.response.errorMessage,
          },
        ]);
      } catch (err) {
        setSamples((prev) => [
          ...prev,
          {
            iteration: i,
            status: null,
            durationMs: 0,
            sizeBytes: 0,
            ok: false,
            error: err instanceof Error ? err.message : 'Execution error',
          },
        ]);
      }

      if (i < boundedCount && !stopFlagRef.current) {
        await new Promise((r) => setTimeout(r, boundedDelay));
      }
    }

    setRunning(false);
  };

  return (
    <div className="w-full h-full overflow-y-auto bg-[#F8F7F5] dark:bg-[#25232A]">
      <div className="w-full">
        <div className="w-full px-5 py-4 border-b border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2A2730]">
          <h1 className="text-xl font-semibold text-[#25232A] dark:text-[#F8F7F5]">Performance Analysis</h1>
          <p className="text-xs text-[#625C6D] dark:text-[#A49CB2] mt-1">
            Latency percentiles, response size averages, status distribution, and bounded sequential endpoint checks (capped at 20 sequential calls).
          </p>
        </div>

        {/* Latency & size metrics — edge-to-edge */}
        <div className="w-full grid grid-cols-2 md:grid-cols-5 border-b border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2C2933]">
          {[
            { label: 'Average', value: `${metrics.avg} ms` },
            { label: 'Median (p50)', value: `${metrics.p50} ms` },
            { label: 'p95 Latency', value: `${metrics.p95} ms` },
            { label: 'Min / Max', value: `${metrics.min} / ${metrics.max} ms` },
            { label: 'Avg Payload', value: formatBytes(metrics.avgSize) },
          ].map((stat, idx) => (
            <div
              key={stat.label}
              className={`p-4 ${idx < 4 ? 'md:border-r border-[#E3DEE9] dark:border-[#383440]' : ''} border-b md:border-b-0 border-[#E3DEE9] dark:border-[#383440]`}
            >
              <div className="text-[11px] text-[#625C6D] dark:text-[#A49CB2]">{stat.label}</div>
              <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-[#25232A] dark:text-[#F8F7F5]">
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        <div className="w-full p-5 space-y-5">
        {/* Chart + Status distribution */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 p-4 rounded-md border border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2C2933] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold">Recent Response Time Trend (last {recentPoints.length} requests)</h2>
              <span className="text-[11px] font-mono text-[#7A7385]">Peak: {maxChartMs} ms</span>
            </div>
            {recentPoints.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-xs text-[#7A7385]">
                Send requests to record real latency measurements.
              </div>
            ) : (
              <div className="h-44 flex items-end gap-1.5 pt-4 pb-2 px-2 bg-[#F8F7F5] dark:bg-[#222027] rounded border border-[#ECE9EF] dark:border-[#383440]">
                {recentPoints.map((pt) => {
                  const pct = Math.max(4, Math.round((pt.durationMs / maxChartMs) * 100));
                  const barColor =
                    pt.statusCode && pt.statusCode >= 200 && pt.statusCode < 300
                      ? 'bg-[#7253A6] dark:bg-[#C9B8E8]'
                      : 'bg-[#C44D64] dark:bg-[#DDBBCB]';
                  return (
                    <div
                      key={pt.id}
                      className="flex-1 h-full flex flex-col justify-end group relative"
                      title={`${pt.method} ${pt.resolvedUrl} — ${pt.statusCode ?? 'ERR'} (${pt.durationMs} ms)`}
                    >
                      <div className={`w-full rounded-t-xs transition-all ${barColor}`} style={{ height: `${pct}%` }} />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 p-4 rounded-md border border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2C2933] space-y-3">
            <h2 className="text-xs font-semibold">Status Distribution</h2>
            <div className="space-y-2.5 text-xs">
              {[
                { label: '2xx Success', count: metrics.dist.s2xx, color: 'bg-[#2D8A62] dark:bg-[#6FD1A3]' },
                { label: '3xx Redirect', count: metrics.dist.s3xx, color: 'bg-[#7253A6] dark:bg-[#C9B8E8]' },
                { label: '4xx Client Error', count: metrics.dist.s4xx, color: 'bg-[#B4691E] dark:bg-[#E6B472]' },
                { label: '5xx Server Error', count: metrics.dist.s5xx, color: 'bg-[#B83B57] dark:bg-[#F09BB0]' },
                { label: 'Network / Blocked', count: metrics.dist.err, color: 'bg-[#8A8296]' },
              ].map((row) => {
                const width = metrics.total > 0 ? Math.round((row.count / metrics.total) * 100) : 0;
                return (
                  <div key={row.label} className="space-y-1">
                    <div className="flex justify-between font-mono text-[11px] tabular-nums">
                      <span className="font-sans text-[#4C4657] dark:text-[#CFC9DA]">{row.label}</span>
                      <span>
                        {row.count} ({width}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded bg-[#ECE9EF] dark:bg-[#383440] overflow-hidden">
                      <div className={`h-full ${row.color}`} style={{ width: `${width}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bounded Sequential Request Runner */}
        <div className="p-4 rounded-md border border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2C2933] space-y-4">
          <div>
            <h2 className="text-sm font-semibold">Sequential Latency Runner</h2>
            <p className="text-xs text-[#625C6D] dark:text-[#A49CB2]">
              Execute one endpoint sequentially (max 20 runs, minimum 100ms delay) to measure response stability without generating load traffic.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[240px] space-y-1">
              <label className="text-xs font-medium">Saved Endpoint</label>
              <select
                value={selectedKey}
                onChange={(e) => setSelectedKey(e.target.value)}
                disabled={running}
                className="w-full px-3 py-1.5 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#25232A]"
              >
                {allRequests.map((item) => (
                  <option key={`${item.collectionId}:${item.request.id}`} value={`${item.collectionId}:${item.request.id}`}>
                    [{item.request.method}] {item.collectionName} / {item.request.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="w-28 space-y-1">
              <label className="text-xs font-medium">Runs (2–20)</label>
              <input
                type="number"
                min={2}
                max={20}
                value={iterations}
                disabled={running}
                onChange={(e) => setIterations(Math.max(2, Math.min(20, Number(e.target.value) || 5)))}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#25232A]"
              />
            </div>

            <div className="w-32 space-y-1">
              <label className="text-xs font-medium">Delay (ms)</label>
              <input
                type="number"
                min={100}
                max={2000}
                step={50}
                value={delayMs}
                disabled={running}
                onChange={(e) => setDelayMs(Math.max(100, Math.min(2000, Number(e.target.value) || 250)))}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#25232A]"
              />
            </div>

            {running ? (
              <button
                type="button"
                onClick={() => {
                  stopFlagRef.current = true;
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded bg-[#B83B57] text-white cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop Run
              </button>
            ) : (
              <button
                type="button"
                disabled={!selectedKey}
                onClick={() => void runSequentialTest()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded bg-[#7253A6] hover:bg-[#614492] text-white cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Run Sequential Test
              </button>
            )}
          </div>

          {samples.length > 0 && (
            <div className="border border-[#ECE9EF] dark:border-[#383440] rounded overflow-hidden">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F8F7F5] dark:bg-[#25232A] text-left text-[#625C6D] dark:text-[#A49CB2]">
                    <th className="py-1.5 px-3 font-medium">Run #</th>
                    <th className="py-1.5 px-3 font-medium">Status</th>
                    <th className="py-1.5 px-3 font-medium text-right">Duration</th>
                    <th className="py-1.5 px-3 font-medium text-right">Size</th>
                    <th className="py-1.5 px-3 font-medium">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE9EF] dark:divide-[#383440] font-mono tabular-nums">
                  {samples.map((s) => (
                    <tr key={s.iteration}>
                      <td className="py-1.5 px-3">#{s.iteration}</td>
                      <td className={`py-1.5 px-3 ${s.ok ? 'text-[#2D8A62] dark:text-[#6FD1A3]' : 'text-[#B83B57] dark:text-[#F09BB0]'}`}>
                        {s.status ?? 'ERR'}
                      </td>
                      <td className="py-1.5 px-3 text-right">{s.durationMs} ms</td>
                      <td className="py-1.5 px-3 text-right">{formatBytes(s.sizeBytes)}</td>
                      <td className="py-1.5 px-3 font-sans text-[#625C6D] dark:text-[#A49CB2]">{s.error || 'Completed'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recorded History Log */}
        {history.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-sm font-semibold">Recent Request Telemetry</h2>
            <div className="border border-[#E3DEE9] dark:border-[#383440] rounded-md bg-white dark:bg-[#2C2933] overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F8F7F5] dark:bg-[#25232A] text-left text-[#625C6D] dark:text-[#A49CB2] border-b border-[#ECE9EF] dark:border-[#383440]">
                    <th className="py-2 px-3 font-medium">Time</th>
                    <th className="py-2 px-3 font-medium">Method</th>
                    <th className="py-2 px-3 font-medium">URL</th>
                    <th className="py-2 px-3 font-medium text-right">Status</th>
                    <th className="py-2 px-3 font-medium text-right">Duration</th>
                    <th className="py-2 px-3 font-medium text-right">Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE9EF] dark:divide-[#383440]">
                  {history.slice(0, 20).map((h) => (
                    <tr key={h.id}>
                      <td className="py-2 px-3 font-mono text-[11px] text-[#7A7385] whitespace-nowrap">
                        {new Date(h.timestamp).toLocaleTimeString()}
                      </td>
                      <td className={`py-2 px-3 font-mono font-semibold ${methodTextClass(h.method)}`}>{h.method}</td>
                      <td className="py-2 px-3 font-mono truncate max-w-md">{h.resolvedUrl || h.url}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{h.statusCode ?? 'ERR'}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{h.durationMs} ms</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatBytes(h.sizeBytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
