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
