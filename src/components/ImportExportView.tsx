import React, { useState } from 'react';
import { Check, Download, FileJson, FileUp, ShieldAlert, Upload } from 'lucide-react';
import type { ApiCollection, ApiEnvironment, ApiRequestItem, HistoryEntry } from '../types/apiforge';
import { api } from '../utils/api';
import { parseCurlCommand } from '../utils/curl';
import {
  exportCollectionToMarkdown,
  exportCollectionToOpenApi,
  importOpenApiSpec,
  stripCollectionSecrets,
} from '../utils/openapi';

interface ImportExportViewProps {
  collections: ApiCollection[];
  environments: ApiEnvironment[];
  history: HistoryEntry[];
  onImportCollection: (col: ApiCollection) => Promise<void>;
  onImportCurl: (partial: Partial<ApiRequestItem>) => void;
}

function triggerDownload(filename: string, content: string, type = 'application/json') {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const ImportExportView: React.FC<ImportExportViewProps> = ({
  collections,
  environments,
  history,
  onImportCollection,
  onImportCurl,
}) => {
  const [importMode, setImportMode] = useState<'openapi' | 'collection' | 'curl'>('openapi');
  const [rawInput, setRawInput] = useState('');
  const [importStatus, setImportStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [selectedColId, setSelectedColId] = useState<string>(collections[0]?.id || '');
  const [selectedEnvId, setSelectedEnvId] = useState<string>(environments[0]?.id || '');
  const [includeSecretsOnExport, setIncludeSecretsOnExport] = useState(false);

  const selectedCol = collections.find((c) => c.id === selectedColId) || collections[0] || null;
  const selectedEnv = environments.find((e) => e.id === selectedEnvId) || environments[0] || null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawInput(reader.result);
        setImportStatus(null);
      }
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    setImportStatus(null);
    if (!rawInput.trim()) {
      setImportStatus({ ok: false, message: 'Paste content or upload a file to import.' });
      return;
    }

    try {
      if (importMode === 'openapi') {
        let col: ApiCollection;
        try {
          col = await api.importOpenApi(rawInput);
        } catch (backendErr) {
          // If backend returned validation error, surface it; fallback only if endpoint unavailable
          const msg = backendErr instanceof Error ? backendErr.message : '';
          if (msg && !msg.includes('404')) throw backendErr;
          col = importOpenApiSpec(rawInput);
        }
        await onImportCollection(col);
        setImportStatus({
          ok: true,
          message: `Imported OpenAPI collection "${col.name}" with ${col.requests.length} endpoint(s).`,
        });
      } else if (importMode === 'collection') {
        const parsed = JSON.parse(rawInput) as Partial<ApiCollection>;
        if (!parsed || typeof parsed.name !== 'string' || !Array.isArray(parsed.requests)) {
          throw new Error('Invalid APIForge collection JSON: requires "name" and "requests" array.');
        }
        const now = new Date().toISOString();
        const col: ApiCollection = {
          id: parsed.id || `imported-${Date.now().toString(36)}`,
          name: parsed.name.trim(),
          description: parsed.description || '',
          baseUrl: parsed.baseUrl,
          folders: Array.isArray(parsed.folders) ? parsed.folders : [],
          requests: parsed.requests,
          createdAt: parsed.createdAt || now,
          updatedAt: now,
        };
        await onImportCollection(col);
        setImportStatus({
          ok: true,
          message: `Imported collection "${col.name}" (${col.requests.length} requests).`,
        });
      } else {
        let partial: Partial<ApiRequestItem>;
        try {
          partial = await api.importCurl(rawInput);
        } catch (backendErr) {
          const msg = backendErr instanceof Error ? backendErr.message : '';
          if (msg && !msg.includes('404')) throw backendErr;
          partial = parseCurlCommand(rawInput);
        }
        onImportCurl(partial);
        setImportStatus({ ok: true, message: `Imported cURL command into a new Workbench tab.` });
      }
    } catch (err) {
      setImportStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'Validation failed during import.',
      });
    }
  };

  const handleExportCollectionJson = () => {
    if (!selectedCol) return;
    const payload = includeSecretsOnExport ? selectedCol : stripCollectionSecrets(selectedCol);
    triggerDownload(`${selectedCol.id}.apiforge.json`, JSON.stringify(payload, null, 2));
  };

  const handleExportEnvironmentJson = () => {
    if (!selectedEnv) return;
    const payload: ApiEnvironment = includeSecretsOnExport
      ? selectedEnv
      : {
          ...selectedEnv,
          variables: selectedEnv.variables.map((v) => (v.secret ? { ...v, value: '' } : v)),
        };
    triggerDownload(`${selectedEnv.id}.environment.json`, JSON.stringify(payload, null, 2));
  };

  return (
    <div className="w-full h-full overflow-y-auto bg-[#F8F7F5] dark:bg-[#25232A]">
      <div className="w-full">
        <div className="w-full px-5 py-4 border-b border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2A2730]">
          <h1 className="text-xl font-semibold text-[#25232A] dark:text-[#F8F7F5]">Import &amp; Export Studio</h1>
          <p className="text-xs text-[#625C6D] dark:text-[#A49CB2] mt-1">
            Validate and import OpenAPI 3.0 specs, JSON collections, or cURL commands; export portable JSON, OpenAPI YAML, Markdown docs, and history.
          </p>
        </div>

        <div className="w-full p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Import Section */}
          <section className="p-5 rounded-md border border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2C2933] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <Upload className="w-4 h-4 text-[#7253A6] dark:text-[#C9B8E8]" />
                Import Data
              </h2>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer">
                <FileUp className="w-3.5 h-3.5" />
                Load file
                <input type="file" accept=".json,.yaml,.yml,.txt" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded bg-[#ECE9EF] dark:bg-[#25232A]">
              {(
                [
                  ['openapi', 'OpenAPI (JSON/YAML)'],
                  ['collection', 'APIForge JSON'],
                  ['curl', 'cURL Command'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setImportMode(mode);
                    setImportStatus(null);
                  }}
                  className={`flex-1 py-1.5 text-xs rounded cursor-pointer whitespace-nowrap ${
                    importMode === mode
                      ? 'bg-white dark:bg-[#3A3644] text-[#25232A] dark:text-[#F8F7F5] font-medium'
                      : 'text-[#625C6D] dark:text-[#A49CB2]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <textarea
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              rows={11}
              spellCheck={false}
              placeholder={
                importMode === 'openapi'
                  ? 'Paste an OpenAPI 3.0 JSON or YAML specification...'
                  : importMode === 'collection'
                    ? 'Paste an APIForge collection JSON document...'
                    : "Paste a cURL command (e.g. curl -X GET 'https://httpbin.org/get' -H 'Accept: application/json')"
              }
              className="w-full p-3 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#1E1C22] focus:outline-none focus:border-[#7253A6]"
            />

            {importStatus && (
              <div
                className={`p-2.5 rounded text-xs flex items-center gap-2 ${
                  importStatus.ok
                    ? 'bg-[#2D8A62]/12 text-[#2D8A62] dark:text-[#6FD1A3]'
                    : 'bg-[#B83B57]/12 text-[#B83B57] dark:text-[#F09BB0]'
                }`}
              >
                {importStatus.ok && <Check className="w-3.5 h-3.5 shrink-0" />}
                <span>{importStatus.message}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleImport()}
              className="w-full py-2 text-xs font-semibold rounded bg-[#7253A6] hover:bg-[#614492] text-white cursor-pointer"
            >
              Validate &amp; Import
            </button>
          </section>

          {/* Export Section */}
          <section className="p-5 rounded-md border border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2C2933] space-y-5">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Download className="w-4 h-4 text-[#7253A6] dark:text-[#C9B8E8]" />
              Export Artifacts
            </h2>

            <div className="p-3 rounded border border-[#DDBBCB] dark:border-[#5D4858] bg-[#DDBBCB]/12 dark:bg-[#3A2D38]/50 text-xs space-y-2">
              <div className="flex items-start gap-2 text-[#4C3846] dark:text-[#EAD8E4]">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#A63D5E] dark:text-[#DDBBCB]" />
                <span>
                  By default, exported collections and environments omit secret tokens, passwords, and API keys.
                </span>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer text-[#25232A] dark:text-[#F8F7F5]">
                <input
                  type="checkbox"
                  checked={includeSecretsOnExport}
                  onChange={(e) => setIncludeSecretsOnExport(e.target.checked)}
                  className="accent-[#7253A6]"
                />
                Explicitly include saved secret values in JSON exports
              </label>
            </div>

            {/* Export Collection */}
            <div className="space-y-2 pb-4 border-b border-[#ECE9EF] dark:border-[#383440]">
              <label className="text-xs font-semibold block">Collection Export</label>
              <select
                value={selectedCol?.id || ''}
                onChange={(e) => setSelectedColId(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#25232A]"
              >
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.requests.length} requests)
                  </option>
                ))}
              </select>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={!selectedCol}
                  onClick={handleExportCollectionJson}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                >
                  <FileJson className="w-3.5 h-3.5" />
                  JSON Collection
                </button>
                <button
                  type="button"
                  disabled={!selectedCol}
                  onClick={() =>
                    selectedCol &&
                    triggerDownload(`${selectedCol.id}-openapi.yaml`, exportCollectionToOpenApi(selectedCol, 'yaml'), 'text/yaml')
                  }
                  className="px-3 py-1.5 text-xs font-medium rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                >
                  OpenAPI YAML
                </button>
                <button
                  type="button"
                  disabled={!selectedCol}
                  onClick={() =>
                    selectedCol &&
                    triggerDownload(`${selectedCol.id}-docs.md`, exportCollectionToMarkdown(selectedCol), 'text/markdown')
                  }
                  className="px-3 py-1.5 text-xs font-medium rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                >
                  Markdown Docs
                </button>
              </div>
            </div>

            {/* Export Environment */}
            <div className="space-y-2 pb-4 border-b border-[#ECE9EF] dark:border-[#383440]">
              <label className="text-xs font-semibold block">Environment Export</label>
              <div className="flex items-center gap-2">
                <select
                  value={selectedEnv?.id || ''}
                  onChange={(e) => setSelectedEnvId(e.target.value)}
                  className="flex-1 px-3 py-1.5 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#25232A]"
                >
                  {environments.map((env) => (
                    <option key={env.id} value={env.id}>
                      {env.name} ({env.variables.length} variables)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedEnv}
                  onClick={handleExportEnvironmentJson}
                  className="px-3 py-1.5 text-xs font-medium rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer whitespace-nowrap"
                >
                  Export JSON
                </button>
              </div>
            </div>

            {/* Export History */}
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold">Request History Export</div>
                <div className="text-[11px] text-[#625C6D] dark:text-[#A49CB2]">
                  {history.length} sanitized request records
                </div>
              </div>
              <button
                type="button"
                onClick={() => triggerDownload('apiforge-history.json', JSON.stringify(history, null, 2))}
                className="px-3 py-1.5 text-xs font-medium rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
              >
                Export History JSON
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
