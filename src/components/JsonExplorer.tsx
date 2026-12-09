import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Search } from 'lucide-react';

interface JsonExplorerProps {
  rawText: string;
}

interface TreeNodeProps {
  label?: string;
  value: unknown;
  path: string;
  depth: number;
  expandSignal: { mode: 'default' | 'all' | 'none'; version: number };
  filterQuery: string;
  onCopy: (text: string, label: string) => void;
}

function matchesFilter(value: unknown, path: string, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  if (path.toLowerCase().includes(q)) return true;
  if (value === null || value === undefined) return String(value).toLowerCase().includes(q);
  if (typeof value !== 'object') return String(value).toLowerCase().includes(q);
  if (Array.isArray(value)) {
    return value.some((item, idx) => matchesFilter(item, `${path}[${idx}]`, q));
  }
  return Object.entries(value as Record<string, unknown>).some(([k, v]) =>
    matchesFilter(v, `${path}.${k}`, q)
  );
}

const TreeNode: React.FC<TreeNodeProps> = ({
  label,
  value,
  path,
  depth,
  expandSignal,
  filterQuery,
  onCopy,
}) => {
  const isObject = value !== null && typeof value === 'object';
  const isArray = Array.isArray(value);
  const [manualExpanded, setManualExpanded] = useState<boolean | null>(null);
  const [lastVersion, setLastVersion] = useState(expandSignal.version);

  if (expandSignal.version !== lastVersion) {
    setLastVersion(expandSignal.version);
    setManualExpanded(null);
  }

  const defaultExpanded =
    filterQuery.trim().length > 0
      ? true
      : expandSignal.mode === 'all'
        ? true
        : expandSignal.mode === 'none'
          ? depth === 0
          : depth < 2;

  const expanded = manualExpanded !== null ? manualExpanded : defaultExpanded;

  if (filterQuery.trim() && !matchesFilter(value, path, filterQuery.trim())) {
    return null;
  }

  if (!isObject) {
    const valClass =
      typeof value === 'string'
        ? 'text-[#2D7A56] dark:text-[#86CFA9]'
        : typeof value === 'number'
          ? 'text-[#AD5D1F] dark:text-[#E5B57D]'
          : typeof value === 'boolean'
            ? 'text-[#A63D5E] dark:text-[#DDBBCB]'
            : 'text-[#8B8296] italic';

    const displayVal = typeof value === 'string' ? `"${value}"` : String(value);

    return (
      <div
        className="group flex items-center gap-2 py-1 px-2 rounded hover:bg-[#ECE9EF]/70 dark:hover:bg-[#35323D]/70 font-mono text-[12.5px]"
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
      >
        <span className="w-3.5 shrink-0" />
        {label !== undefined && (
          <span className="text-[#7253A6] dark:text-[#C9B8E8] font-medium shrink-0">
            {label}
            <span className="text-[#8A8296]">:</span>
          </span>
        )}
        <span className={`${valClass} break-all`}>{displayVal}</span>
        <div className="ml-auto flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
          <button
            type="button"
            onClick={() => onCopy(typeof value === 'string' ? value : JSON.stringify(value), 'Value')}
            className="px-1.5 py-0.5 text-[11px] font-sans rounded bg-[#ECE9EF] dark:bg-[#413D4B] text-[#25232A] dark:text-[#F8F7F5] hover:bg-[#C9B8E8]/40 cursor-pointer"
            title="Copy value"
          >
            Copy value
          </button>
          <button
            type="button"
            onClick={() => onCopy(path, 'Path')}
            className="px-1.5 py-0.5 text-[11px] font-sans rounded bg-[#ECE9EF] dark:bg-[#413D4B] text-[#25232A] dark:text-[#F8F7F5] hover:bg-[#C9B8E8]/40 cursor-pointer"
            title="Copy JSONPath"
          >
            {path}
          </button>
        </div>
      </div>
    );
  }

  const entries = isArray
    ? (value as unknown[]).map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);

  return (
    <div>
      <div
        className="group flex items-center gap-1.5 py-1 px-2 rounded hover:bg-[#ECE9EF]/70 dark:hover:bg-[#35323D]/70 font-mono text-[12.5px] cursor-pointer"
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={() => setManualExpanded(!expanded)}
      >
        <span className="text-[#7A7385] dark:text-[#9C94AA] shrink-0">
          {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </span>
        {label !== undefined && (
          <span className="text-[#7253A6] dark:text-[#C9B8E8] font-medium">
            {label}
            <span className="text-[#8A8296]">:</span>
          </span>
        )}
        <span className="text-[#6E667A] dark:text-[#9D95AB] text-[12px]">
          {isArray ? `Array(${entries.length})` : `Object{${entries.length}}`}
        </span>
        <div
          className="ml-auto flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onCopy(JSON.stringify(value, null, 2), 'JSON node')}
            className="px-1.5 py-0.5 text-[11px] font-sans rounded bg-[#ECE9EF] dark:bg-[#413D4B] text-[#25232A] dark:text-[#F8F7F5] hover:bg-[#C9B8E8]/40 cursor-pointer"
          >
            Copy JSON
          </button>
          <button
            type="button"
            onClick={() => onCopy(path, 'Path')}
            className="px-1.5 py-0.5 text-[11px] font-sans rounded bg-[#ECE9EF] dark:bg-[#413D4B] text-[#25232A] dark:text-[#F8F7F5] hover:bg-[#C9B8E8]/40 cursor-pointer"
          >
            Copy path
          </button>
        </div>
      </div>

      {expanded && (
        <div>
          {entries.map(([k, v]) => {
            const childPath = isArray ? `${path}[${k}]` : `${path}.${k}`;
            return (
              <TreeNode
                key={childPath}
                label={isArray ? `[${k}]` : k}
                value={v}
                path={childPath}
                depth={depth + 1}
                expandSignal={expandSignal}
                filterQuery={filterQuery}
                onCopy={onCopy}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};

export const JsonExplorer: React.FC<JsonExplorerProps> = ({ rawText }) => {
  const [filterQuery, setFilterQuery] = useState('');
  const [expandSignal, setExpandSignal] = useState<{ mode: 'default' | 'all' | 'none'; version: number }>({
    mode: 'default',
    version: 0,
  });
  const [copiedNotice, setCopiedNotice] = useState('');

  const parsedResult = useMemo(() => {
    if (!rawText.trim()) return { ok: false, error: 'Empty response body', data: null };
    try {
      return { ok: true, error: null, data: JSON.parse(rawText) };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid JSON payload',
        data: null,
      };
    }
  }, [rawText]);

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedNotice(`Copied ${label}`);
    setTimeout(() => setCopiedNotice(''), 1800);
  };

  if (!parsedResult.ok) {
    return (
      <div className="p-6 text-sm text-[#6E667A] dark:text-[#A49CB2]">
        <p className="font-medium text-[#25232A] dark:text-[#F8F7F5] mb-1">JSON Explorer unavailable for this response</p>
        <p className="text-xs font-mono text-[#B83B57] dark:text-[#DDBBCB]">{parsedResult.error}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[#ECE9EF] dark:border-[#383440] bg-[#F8F7F5]/70 dark:bg-[#2A2730]">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7A7385]" />
          <input
            type="text"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="Search JSON paths or values (e.g. $.data or email)"
            className="w-full pl-8 pr-3 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#25232A] text-[#25232A] dark:text-[#F8F7F5] focus:outline-none focus:border-[#7253A6] dark:focus:border-[#C9B8E8]"
          />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {copiedNotice && (
            <span className="text-xs text-[#2D8A62] dark:text-[#6FD1A3] flex items-center gap-1 whitespace-nowrap">
              <Check className="w-3.5 h-3.5" />
              {copiedNotice}
            </span>
          )}
          <button
            type="button"
            onClick={() => setExpandSignal((s) => ({ mode: 'all', version: s.version + 1 }))}
            className="px-2.5 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] whitespace-nowrap cursor-pointer"
          >
            Expand all
          </button>
          <button
            type="button"
            onClick={() => setExpandSignal((s) => ({ mode: 'none', version: s.version + 1 }))}
            className="px-2.5 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] whitespace-nowrap cursor-pointer"
          >
            Collapse all
          </button>
          <button
            type="button"
            onClick={() => handleCopy(JSON.stringify(parsedResult.data, null, 2), 'formatted JSON')}
            className="px-2.5 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <Copy className="w-3 h-3" />
            Copy JSON
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto py-2 px-1">
        <TreeNode
          value={parsedResult.data}
          path="$"
          depth={0}
          expandSignal={expandSignal}
          filterQuery={filterQuery}
          onCopy={handleCopy}
        />
      </div>
    </div>
  );
};
