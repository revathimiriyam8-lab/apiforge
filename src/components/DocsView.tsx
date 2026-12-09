import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, FileCode2, Save, Send } from 'lucide-react';
import type { ApiCollection, ApiRequestItem } from '../types/apiforge';
import { api } from '../utils/api';
import { exportCollectionToMarkdown, exportCollectionToOpenApi } from '../utils/openapi';
import { methodTextClass } from './Sidebar';

interface DocsViewProps {
  collections: ApiCollection[];
  onOpenRequest: (collectionId: string, req: ApiRequestItem) => void;
}

function downloadTextFile(filename: string, content: string, mime = 'text/plain') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const DocsView: React.FC<DocsViewProps> = ({ collections, onOpenRequest }) => {
  const [selectedColId, setSelectedColId] = useState<string>(collections[0]?.id || '');
  const [markdownNotes, setMarkdownNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [viewMode, setViewMode] = useState<'reference' | 'openapi-yaml' | 'openapi-json' | 'markdown'>('reference');
  const [copied, setCopied] = useState(false);

  const collection = collections.find((c) => c.id === selectedColId) || collections[0] || null;

  useEffect(() => {
    if (!collection) return;
    let active = true;
    api
      .getDoc(collection.id)
      .then((page) => {
        if (active) setMarkdownNotes(page.markdown || '');
      })
      .catch(() => {
        if (active) setMarkdownNotes('');
      });
    return () => {
      active = false;
    };
  }, [collection?.id]);

  const handleSaveNotes = async () => {
    if (!collection) return;
    setSavingNotes(true);
    try {
      await api.saveDoc(collection.id, markdownNotes);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSavingNotes(false);
    }
  };

  if (!collection) {
    return (
      <div className="h-full flex items-center justify-center text-xs text-[#7A7385]">
        Create or import a collection to generate API documentation.
      </div>
    );
  }

  const generatedSpec =
    viewMode === 'openapi-yaml'
      ? exportCollectionToOpenApi(collection, 'yaml')
      : viewMode === 'openapi-json'
        ? exportCollectionToOpenApi(collection, 'json')
        : viewMode === 'markdown'
          ? exportCollectionToMarkdown(collection, markdownNotes)
          : '';

  const folderMap = new Map(collection.folders.map((f) => [f.id, f.name]));

  return (
    <div className="w-full flex h-full bg-[#F8F7F5] dark:bg-[#25232A] overflow-hidden">
      {/* Left collection & endpoint outline */}
      <div className="w-64 border-r border-[#E3DEE9] dark:border-[#383440] bg-[#F8F7F5] dark:bg-[#222027] flex flex-col">
        <div className="p-3 border-b border-[#E3DEE9] dark:border-[#383440] space-y-2">
          <label className="text-xs font-semibold block">Collection</label>
          <select
            value={collection.id}
            onChange={(e) => setSelectedColId(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#2D2A33]"
          >
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          <div className="px-2 py-1 text-[11px] text-[#7A7385] font-medium">Endpoints ({collection.requests.length})</div>
          {collection.requests.map((req) => (
            <a
              key={req.id}
              href={`#doc-endpoint-${req.id}`}
              onClick={() => setViewMode('reference')}
              className="flex items-center gap-2 px-2 py-1.5 rounded text-xs hover:bg-[#ECE9EF] dark:hover:bg-[#312E39]"
            >
              <span className={`font-mono text-[10.5px] font-semibold w-11 shrink-0 ${methodTextClass(req.method)}`}>
                {req.method}
              </span>
              <span className="truncate text-[#25232A] dark:text-[#EAE6F0]">{req.name}</span>
            </a>
          ))}
        </div>
      </div>

      {/* Main documentation pane */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="px-5 py-3 border-b border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2A2730] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-0.5 rounded bg-[#ECE9EF] dark:bg-[#33303B]">
            {(
              [
                ['reference', 'Interactive Reference'],
                ['openapi-yaml', 'OpenAPI 3.0 (YAML)'],
                ['openapi-json', 'OpenAPI 3.0 (JSON)'],
                ['markdown', 'Markdown Export'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`px-3 py-1 text-xs rounded cursor-pointer whitespace-nowrap ${
                  viewMode === mode
                    ? 'bg-white dark:bg-[#25232A] text-[#25232A] dark:text-[#F8F7F5] font-medium'
                    : 'text-[#625C6D] dark:text-[#A49CB2]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${collection.id}-openapi.yaml`,
                  exportCollectionToOpenApi(collection, 'yaml'),
                  'text/yaml'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer whitespace-nowrap"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              Export OpenAPI
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `${collection.id}-docs.md`,
                  exportCollectionToMarkdown(collection, markdownNotes),
                  'text/markdown'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-[#7253A6] hover:bg-[#614492] text-white cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export Markdown
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {viewMode === 'reference' ? (
            <div className="w-full space-y-5">
              <div className="space-y-2 pb-4 border-b border-[#E3DEE9] dark:border-[#383440]">
                <h1 className="text-xl font-semibold text-[#25232A] dark:text-[#F8F7F5]">{collection.name}</h1>
                <p className="text-sm text-[#625C6D] dark:text-[#A49CB2]">{collection.description}</p>
                {collection.baseUrl && (
                  <div className="text-xs font-mono text-[#7253A6] dark:text-[#C9B8E8]">
                    Base URL: {collection.baseUrl}
                  </div>
                )}
              </div>

              {/* Editable Markdown Notes */}
              <div className="space-y-2 p-4 rounded-md border border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2C2933]">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold">Collection Documentation Notes (Markdown)</label>
                  <button
                    type="button"
                    disabled={savingNotes}
                    onClick={handleSaveNotes}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                  >
                    {savedNotice ? <Check className="w-3 h-3 text-[#2D8A62]" /> : <Save className="w-3 h-3" />}
                    {savedNotice ? 'Saved' : 'Save notes'}
                  </button>
                </div>
                <textarea
                  value={markdownNotes}
                  onChange={(e) => setMarkdownNotes(e.target.value)}
                  rows={4}
                  placeholder="Document authentication requirements, rate limits, error formats, or onboarding steps..."
                  className="w-full p-2.5 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#201E24] focus:outline-none focus:border-[#7253A6]"
                />
              </div>

              {/* Endpoint Docs */}
              <div className="space-y-5">
                {collection.requests.map((req) => (
                  <section
                    key={req.id}
                    id={`doc-endpoint-${req.id}`}
                    className="p-5 rounded-md border border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2C2933] space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5">
                          <span className={`font-mono text-xs font-semibold ${methodTextClass(req.method)}`}>
                            {req.method}
                          </span>
                          <h2 className="text-base font-semibold text-[#25232A] dark:text-[#F8F7F5]">{req.name}</h2>
                          {req.folderId && folderMap.get(req.folderId) && (
                            <span className="text-xs text-[#7A7385]">· {folderMap.get(req.folderId)}</span>
                          )}
                        </div>
                        <div className="font-mono text-xs text-[#625C6D] dark:text-[#C5BED1] break-all">{req.url}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenRequest(collection.id, req)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer whitespace-nowrap"
                      >
                        <Send className="w-3 h-3" />
                        Open in Workbench
                      </button>
                    </div>

                    {req.description && (
                      <p className="text-xs text-[#4C4657] dark:text-[#CFC9DA] leading-relaxed">{req.description}</p>
                    )}

                    <div className="text-xs text-[#625C6D] dark:text-[#A49CB2]">
                      <span className="font-semibold text-[#25232A] dark:text-[#F8F7F5]">Authentication: </span>
                      {req.auth.type === 'none' ? 'None required' : `${req.auth.type.toUpperCase()} (credentials omitted)`}
                    </div>

                    {req.params.filter((p) => p.key.trim()).length > 0 && (
                      <div className="space-y-1.5">
                        <h3 className="text-xs font-semibold">Query Parameters</h3>
                        <table className="w-full text-xs border border-[#ECE9EF] dark:border-[#383440]">
                          <thead>
                            <tr className="bg-[#F8F7F5] dark:bg-[#25232A] text-left text-[#625C6D] dark:text-[#A49CB2]">
                              <th className="py-1.5 px-2.5 font-medium">Name</th>
                              <th className="py-1.5 px-2.5 font-medium">Example</th>
                              <th className="py-1.5 px-2.5 font-medium">Description</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#ECE9EF] dark:divide-[#383440]">
                            {req.params
                              .filter((p) => p.key.trim())
                              .map((p) => (
                                <tr key={p.id}>
                                  <td className="py-1.5 px-2.5 font-mono text-[#7253A6] dark:text-[#C9B8E8]">{p.key}</td>
                                  <td className="py-1.5 px-2.5 font-mono">{p.value}</td>
                                  <td className="py-1.5 px-2.5 text-[#625C6D] dark:text-[#A49CB2]">{p.description || '—'}</td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {req.body.mode === 'json' && req.body.raw.trim() && (
                      <div className="space-y-1.5">
                        <h3 className="text-xs font-semibold">Request Example (JSON)</h3>
                        <pre className="p-3 rounded bg-[#F8F7F5] dark:bg-[#1E1C22] border border-[#ECE9EF] dark:border-[#383440] font-mono text-xs overflow-x-auto">
                          {req.body.raw}
                        </pre>
                      </div>
                    )}

                    {req.exampleResponse && (
                      <div className="space-y-1.5">
                        <h3 className="text-xs font-semibold">Saved Response Example</h3>
                        <pre className="p-3 rounded bg-[#F8F7F5] dark:bg-[#1E1C22] border border-[#ECE9EF] dark:border-[#383440] font-mono text-xs overflow-x-auto max-h-64">
                          {req.exampleResponse}
                        </pre>
                      </div>
                    )}
                  </section>
                ))}
              </div>
            </div>
          ) : (
            <div className="w-full space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs text-[#625C6D] dark:text-[#A49CB2]">
                  Generated directly from <span className="font-semibold text-[#25232A] dark:text-[#F8F7F5]">{collection.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(generatedSpec);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1600);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#2D8A62]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy output'}
                </button>
              </div>
              <pre className="p-4 rounded-md border border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#1E1C22] font-mono text-xs leading-relaxed overflow-x-auto">
                {generatedSpec}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
