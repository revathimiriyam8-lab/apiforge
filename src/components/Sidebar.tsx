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
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              placeholder="Collection name..."
              className="flex-1 px-2 py-1 text-xs rounded border border-[#7253A6] bg-white dark:bg-[#25232A] focus:outline-none"
            />
            <button
              type="submit"
              className="px-2.5 py-1 text-xs font-medium rounded bg-[#7253A6] text-white hover:bg-[#614492] cursor-pointer"
            >
              Add
            </button>
          </form>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {tab === 'collections' ? (
          collections.length === 0 ? (
            <div className="p-4 text-center text-xs text-[#7A7385] dark:text-[#928A9F]">
              No collections yet. Click + to create one.
            </div>
          ) : (
            collections.map((col) => {
              const q = search.trim().toLowerCase();
              const matchingRequests = col.requests.filter(
                (r) =>
                  !q ||
                  r.name.toLowerCase().includes(q) ||
                  r.url.toLowerCase().includes(q) ||
                  r.method.toLowerCase().includes(q) ||
                  col.name.toLowerCase().includes(q)
              );
              if (q && matchingRequests.length === 0 && !col.name.toLowerCase().includes(q)) {
                return null;
              }
              const isOpen = expandedCols[col.id] ?? true;
              const unfoldered = matchingRequests.filter((r) => !r.folderId);

              return (
                <div key={col.id} className="space-y-0.5">
                  <div className="group flex items-center gap-1.5 px-2 py-1.5 rounded hover:bg-[#ECE9EF]/80 dark:hover:bg-[#312E39]">
                    <button
                      type="button"
                      onClick={() => toggleCol(col.id)}
                      className="flex items-center gap-1.5 flex-1 min-w-0 text-left cursor-pointer"
                    >
                      {isOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 text-[#7A7385] shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-[#7A7385] shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-[#25232A] dark:text-[#F8F7F5] truncate">
                        {col.name}
                      </span>
                      <span className="text-[11px] font-mono text-[#8A8296] tabular-nums">
                        {col.requests.length}
                      </span>
                    </button>
                    <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onCreateRequest(col.id, null)}
                        className="p-1 rounded hover:bg-[#DDD7E4] dark:hover:bg-[#464152] text-[#7253A6] dark:text-[#C9B8E8] cursor-pointer"
                        title="New request in collection"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddingFolderFor(addingFolderFor === col.id ? null : col.id)}
                        className="p-1 rounded hover:bg-[#DDD7E4] dark:hover:bg-[#464152] text-[#6E667A] dark:text-[#B6AEC4] cursor-pointer"
                        title="New folder"
                      >
                        <FolderPlus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCollection(col.id)}
                        className="p-1 rounded hover:bg-[#DDD7E4] dark:hover:bg-[#464152] text-[#B83B57] dark:text-[#F09BB0] cursor-pointer"
                        title="Delete collection"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {addingFolderFor === col.id && (
                    <form onSubmit={(e) => submitNewFolder(e, col.id)} className="flex items-center gap-1 pl-6 pr-2 py-1">
                      <input
                        autoFocus
                        value={newFolderName}
                        onChange={(e) => setNewFolderName(e.target.value)}
                        placeholder="Folder name..."
                        className="flex-1 px-2 py-1 text-xs rounded border border-[#7253A6] bg-white dark:bg-[#25232A] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="px-2 py-1 text-xs rounded bg-[#7253A6] text-white cursor-pointer"
                      >
                        Add
                      </button>
                    </form>
                  )}

                  {isOpen && (
                    <div className="pl-3 space-y-0.5">
                      {col.folders.map((folder) => {
                        const fKey = `${col.id}:${folder.id}`;
                        const fOpen = expandedFolders[fKey] ?? true;
                        const fReqs = matchingRequests.filter((r) => r.folderId === folder.id);
                        if (q && fReqs.length === 0) return null;

                        return (
                          <div key={folder.id} className="space-y-0.5">
                            <div className="group flex items-center gap-1.5 px-2 py-1 rounded hover:bg-[#ECE9EF]/60 dark:hover:bg-[#2E2B36]">
                              <button
                                type="button"
                                onClick={() => toggleFolder(fKey)}
                                className="flex items-center gap-1.5 flex-1 min-w-0 text-left cursor-pointer"
                              >
                                {fOpen ? (
                                  <ChevronDown className="w-3 h-3 text-[#7A7385] shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3 h-3 text-[#7A7385] shrink-0" />
                                )}
                                <Folder className="w-3.5 h-3.5 text-[#7253A6] dark:text-[#C9B8E8] shrink-0" />
                                <span className="text-xs text-[#4C4657] dark:text-[#CCC5D8] truncate">{folder.name}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onCreateRequest(col.id, folder.id)}
                                className="hidden group-hover:block p-0.5 rounded hover:bg-[#DDD7E4] dark:hover:bg-[#464152] text-[#7253A6] dark:text-[#C9B8E8] cursor-pointer"
                                title="New request in folder"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            {fOpen && <div className="pl-3 space-y-0.5">{fReqs.map((r) => renderRequestRow(col, r))}</div>}
                          </div>
                        );
                      })}
                      {unfoldered.map((r) => renderRequestRow(col, r))}
                    </div>
                  )}
                </div>
              );
            })
          )
        ) : (
          <div className="space-y-1">
            {history.length > 0 && (
              <div className="flex items-center justify-between px-2 py-1 text-[11px] text-[#7A7385] dark:text-[#9890A6]">
                <span>{filteredHistory.length} recorded</span>
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="text-[#B83B57] dark:text-[#DDBBCB] hover:underline cursor-pointer"
                >
                  Clear all
                </button>
              </div>
            )}
            {filteredHistory.length === 0 ? (
              <div className="p-4 text-center text-xs text-[#7A7385] dark:text-[#928A9F]">
                Sent requests will appear here with method, status, and duration.
              </div>
            ) : (
              filteredHistory.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenHistory(item)}
                  className="w-full text-left px-2.5 py-2 rounded hover:bg-[#ECE9EF]/80 dark:hover:bg-[#312E39] border border-transparent hover:border-[#DDD7E4] dark:hover:border-[#413D4B] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-mono text-[10.5px] font-semibold ${methodTextClass(item.method)}`}>
                      {item.method}
                    </span>
                    <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#6E667A] dark:text-[#9C94AA]">
                      <span
                        className={
                          item.statusCode && item.statusCode >= 200 && item.statusCode < 300
                            ? 'text-[#2D8A62] dark:text-[#6FD1A3]'
                            : item.statusCode && item.statusCode >= 400
                              ? 'text-[#B83B57] dark:text-[#F09BB0]'
                              : 'text-[#B4691E] dark:text-[#E6B472]'
                        }
                      >
                        {item.statusCode ?? 'ERR'}
                      </span>
                      <span>·</span>
                      <span>{item.durationMs}ms</span>
                    </div>
                  </div>
                  <div className="mt-0.5 text-xs font-mono text-[#25232A] dark:text-[#EAE6F0] truncate">
                    {item.resolvedUrl || item.url}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-[#7A7385] dark:text-[#8E869C]">
                    <span>{item.targetType === 'mock' ? 'Local Mock' : 'External'}</span>
                    <span>·</span>
                    <span>{new Date(item.timestamp).toLocaleTimeString()}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Move Request inline modal */}
      {movingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-lg border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#2D2A33] p-4 shadow-xl space-y-3">
            <h3 className="text-sm font-semibold text-[#25232A] dark:text-[#F8F7F5]">Move Request</h3>
            <p className="text-xs text-[#625C6D] dark:text-[#A49CB2]">Choose a destination collection or folder:</p>
            <div className="max-h-60 overflow-y-auto space-y-1">
              {collections.map((c) => (
                <div key={c.id} className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      onMoveRequest(movingTarget.colId, movingTarget.reqId, c.id, null);
                      setMovingTarget(null);
                    }}
                    className="w-full text-left px-2.5 py-1.5 text-xs font-medium rounded hover:bg-[#ECE9EF] dark:hover:bg-[#3A3644] cursor-pointer"
                  >
                    {c.name} (Root)
                  </button>
                  {c.folders.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        onMoveRequest(movingTarget.colId, movingTarget.reqId, c.id, f.id);
                        setMovingTarget(null);
                      }}
                      className="w-full text-left pl-6 pr-2.5 py-1.5 text-xs rounded hover:bg-[#ECE9EF] dark:hover:bg-[#3A3644] text-[#575162] dark:text-[#C5BED1] cursor-pointer"
                    >
                      {c.name} / {f.name}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setMovingTarget(null)}
                className="px-3 py-1.5 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#3A3644] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
