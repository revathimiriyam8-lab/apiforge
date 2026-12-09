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
