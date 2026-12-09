import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Folder,
  FolderPlus,
  Layers,
  Plus,
  Search,
  Trash2,
  Edit3,
  ArrowRightLeft,
} from 'lucide-react';
import type { ApiCollection, ApiRequestItem, HistoryEntry, HttpMethod } from '../types/apiforge';

export function methodTextClass(method: HttpMethod | string): string {
  switch (method.toUpperCase()) {
    case 'GET':
      return 'text-[#2D8A62] dark:text-[#6FD1A3]';
    case 'POST':
      return 'text-[#7253A6] dark:text-[#C9B8E8]';
    case 'PUT':
      return 'text-[#B4691E] dark:text-[#E6B472]';
    case 'PATCH':
      return 'text-[#8E52A8] dark:text-[#D7A7EC]';
    case 'DELETE':
      return 'text-[#B83B57] dark:text-[#F09BB0]';
    case 'HEAD':
      return 'text-[#6E667A] dark:text-[#B6AEC4]';
    default:
      return 'text-[#8C6F2B] dark:text-[#D9C283]';
  }
}

interface SidebarProps {
  collections: ApiCollection[];
  history: HistoryEntry[];
  activeRequestId: string | null;
  onOpenRequest: (collectionId: string, req: ApiRequestItem) => void;
  onOpenHistory: (entry: HistoryEntry) => void;
  onCreateCollection: (name: string) => void;
  onDeleteCollection: (collectionId: string) => void;
  onCreateFolder: (collectionId: string, name: string) => void;
  onCreateRequest: (collectionId: string, folderId: string | null) => void;
  onRenameRequest: (collectionId: string, requestId: string, newName: string) => void;
  onDuplicateRequest: (collectionId: string, requestId: string) => void;
  onDeleteRequest: (collectionId: string, requestId: string) => void;
  onMoveRequest: (fromCollectionId: string, requestId: string, toCollectionId: string, toFolderId: string | null) => void;
  onClearHistory: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  collections,
  history,
  activeRequestId,
  onOpenRequest,
  onOpenHistory,
  onCreateCollection,
  onDeleteCollection,
  onCreateFolder,
  onCreateRequest,
  onRenameRequest,
  onDuplicateRequest,
  onDeleteRequest,
  onMoveRequest,
  onClearHistory,
}) => {
  const [tab, setTab] = useState<'collections' | 'history'>('collections');
  const [search, setSearch] = useState('');
  const [expandedCols, setExpandedCols] = useState<Record<string, boolean>>({});
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [creatingCol, setCreatingCol] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [addingFolderFor, setAddingFolderFor] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [movingTarget, setMovingTarget] = useState<{ colId: string; reqId: string } | null>(null);

  const toggleCol = (id: string) => {
    setExpandedCols((prev) => ({ ...prev, [id]: prev[id] === undefined ? false : !prev[id] }));
  };

  const toggleFolder = (key: string) => {
    setExpandedFolders((prev) => ({ ...prev, [key]: prev[key] === undefined ? false : !prev[key] }));
  };

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return history;
    return history.filter(
      (h) =>
        h.url.toLowerCase().includes(q) ||
        h.method.toLowerCase().includes(q) ||
        (h.requestName || '').toLowerCase().includes(q) ||
        String(h.statusCode || '').includes(q)
    );
  }, [history, search]);

  const submitNewCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColName.trim()) return;
    onCreateCollection(newColName.trim());
    setNewColName('');
    setCreatingCol(false);
  };

  const submitNewFolder = (e: React.FormEvent, colId: string) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    onCreateFolder(colId, newFolderName.trim());
    setNewFolderName('');
    setAddingFolderFor(null);
  };

  const renderRequestRow = (col: ApiCollection, req: ApiRequestItem) => {
    const isSelected = activeRequestId === req.id;
    const isRenaming = renamingKey === `${col.id}:${req.id}`;

    if (isRenaming) {
      return (
        <form
          key={req.id}
          onSubmit={(e) => {
            e.preventDefault();
            if (renameDraft.trim()) onRenameRequest(col.id, req.id, renameDraft.trim());
            setRenamingKey(null);
          }}
          className="px-2 py-1"
        >
          <input
            autoFocus
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            onBlur={() => setRenamingKey(null)}
            className="w-full px-2 py-1 text-xs rounded border border-[#7253A6] bg-white dark:bg-[#25232A] focus:outline-none"
          />
        </form>
      );
    }

    return (
      <div
        key={req.id}
        className={`group flex items-center gap-2 px-2.5 py-1.5 rounded cursor-pointer text-xs transition-colors ${
          isSelected
            ? 'bg-[#7253A6]/12 dark:bg-[#C9B8E8]/15 text-[#25232A] dark:text-[#F8F7F5] font-medium'
            : 'text-[#3D3846] dark:text-[#CFC9DA] hover:bg-[#ECE9EF]/80 dark:hover:bg-[#35323D]'
        }`}
        onClick={() => onOpenRequest(col.id, req)}
      >
        <span className={`font-mono text-[10.5px] font-semibold w-11 shrink-0 ${methodTextClass(req.method)}`}>
          {req.method}
        </span>
        <span className="truncate flex-1">{req.name}</span>
        <div
          className="hidden group-hover:flex items-center gap-0.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              setRenamingKey(`${col.id}:${req.id}`);
              setRenameDraft(req.name);
            }}
            className="p-1 rounded hover:bg-[#DDD7E4] dark:hover:bg-[#464152] text-[#6E667A] dark:text-[#B6AEC4] cursor-pointer"
            title="Rename request"
          >
            <Edit3 className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onDuplicateRequest(col.id, req.id)}
            className="p-1 rounded hover:bg-[#DDD7E4] dark:hover:bg-[#464152] text-[#6E667A] dark:text-[#B6AEC4] cursor-pointer"
            title="Duplicate request"
          >
            <Copy className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => setMovingTarget({ colId: col.id, reqId: req.id })}
            className="p-1 rounded hover:bg-[#DDD7E4] dark:hover:bg-[#464152] text-[#6E667A] dark:text-[#B6AEC4] cursor-pointer"
            title="Move request"
          >
            <ArrowRightLeft className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteRequest(col.id, req.id)}
            className="p-1 rounded hover:bg-[#DDD7E4] dark:hover:bg-[#464152] text-[#B83B57] dark:text-[#F09BB0] cursor-pointer"
            title="Delete request"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <aside className="flex flex-col h-full bg-[#F8F7F5] dark:bg-[#222027] border-r border-[#E3DEE9] dark:border-[#383440] select-none">
      {/* Segmented switch */}
      <div className="p-2.5 border-b border-[#E3DEE9] dark:border-[#383440] space-y-2">
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-md bg-[#ECE9EF] dark:bg-[#2C2933]">
          <button
            type="button"
            onClick={() => setTab('collections')}
            className={`flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'collections'
                ? 'bg-white dark:bg-[#3A3644] text-[#25232A] dark:text-[#F8F7F5] shadow-xs'
                : 'text-[#625C6D] dark:text-[#A49CB2] hover:text-[#25232A] dark:hover:text-[#F8F7F5]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Collections
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'history'
                ? 'bg-white dark:bg-[#3A3644] text-[#25232A] dark:text-[#F8F7F5] shadow-xs'
                : 'text-[#625C6D] dark:text-[#A49CB2] hover:text-[#25232A] dark:hover:text-[#F8F7F5]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            History
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7A7385]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === 'collections' ? 'Filter endpoints...' : 'Search history...'}
              className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#25232A] text-[#25232A] dark:text-[#F8F7F5] focus:outline-none focus:border-[#7253A6] dark:focus:border-[#C9B8E8]"
            />
          </div>
          {tab === 'collections' && (
            <button
              type="button"
              onClick={() => setCreatingCol((v) => !v)}
              className="p-1.5 rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#2D2A33] hover:bg-[#ECE9EF] dark:hover:bg-[#3A3644] text-[#7253A6] dark:text-[#C9B8E8] cursor-pointer"
              title="New Collection"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {creatingCol && tab === 'collections' && (
          <form onSubmit={submitNewCollection} className="flex items-center gap-1 pt-1">
            <input
              autoFocus
              type="text"
