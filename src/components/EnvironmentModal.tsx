import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Plus, Save, Trash2, X } from 'lucide-react';
import type { ApiEnvironment, EnvironmentVariable } from '../types/apiforge';

interface EnvironmentModalProps {
  environments: ApiEnvironment[];
  activeEnvId: string | null;
  onSelectEnv: (id: string) => void;
  onSaveEnv: (env: ApiEnvironment) => Promise<void>;
  onCreateEnv: (env: Partial<ApiEnvironment>) => Promise<void>;
  onDeleteEnv: (id: string) => Promise<void>;
  onClose: () => void;
}

export const EnvironmentModal: React.FC<EnvironmentModalProps> = ({
  environments,
  activeEnvId,
  onSelectEnv,
  onSaveEnv,
  onCreateEnv,
  onDeleteEnv,
  onClose,
}) => {
  const [selectedId, setSelectedId] = useState<string>(activeEnvId || environments[0]?.id || '');
  const current = environments.find((e) => e.id === selectedId) || environments[0] || null;
  const [draft, setDraft] = useState<ApiEnvironment | null>(current ? structuredClone(current) : null);
  const [revealSecrets, setRevealSecrets] = useState(false);
  const [saving, setSaving] = useState(false);
  const [creatingName, setCreatingName] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const selectEnvironment = (env: ApiEnvironment) => {
    setSelectedId(env.id);
    setDraft(structuredClone(env));
  };

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await onSaveEnv(draft);
    } finally {
      setSaving(false);
    }
  };

  const handleAddVar = () => {
    if (!draft) return;
    const nextVar: EnvironmentVariable = {
      id: `ev-${Date.now()}`,
      key: '',
      value: '',
      enabled: true,
      secret: false,
      description: '',
    };
    setDraft({ ...draft, variables: [...draft.variables, nextVar] });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creatingName.trim()) return;
    const slug = creatingName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || `env-${Date.now()}`;
    await onCreateEnv({
      id: slug,
      name: creatingName.trim(),
      kind: 'custom',
      baseUrl: 'https://api.example.com',
      variables: [
        { id: `ev-${Date.now()}`, key: 'base_url', value: 'https://api.example.com', enabled: true, secret: false },
      ],
    });
    setCreatingName('');
    setShowCreate(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="w-full max-w-4xl h-[78vh] flex flex-col rounded-lg border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#25232A] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#ECE9EF] dark:border-[#383440] bg-[#F8F7F5] dark:bg-[#2A2730]">
          <div>
            <h2 className="text-sm font-semibold text-[#25232A] dark:text-[#F8F7F5]">Environment Manager</h2>
            <p className="text-xs text-[#625C6D] dark:text-[#A49CB2]">
              Configure Development, Testing, and Production variables. Reference them with <code className="font-mono">{'{{variable_name}}'}</code>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded hover:bg-[#ECE9EF] dark:hover:bg-[#383440] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 flex min-h-0">
          {/* Left env list */}
          <div className="w-56 border-r border-[#ECE9EF] dark:border-[#383440] p-3 flex flex-col gap-2 bg-[#F8F7F5]/60 dark:bg-[#222027]">
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Environment
            </button>

            {showCreate && (
              <form onSubmit={handleCreate} className="flex gap-1">
                <input
                  autoFocus
                  value={creatingName}
                  onChange={(e) => setCreatingName(e.target.value)}
                  placeholder="Staging..."
                  className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-[#7253A6] bg-white dark:bg-[#25232A]"
                />
                <button type="submit" className="px-2 py-1 text-xs rounded bg-[#7253A6] text-white cursor-pointer">
                  Add
                </button>
              </form>
            )}

            <div className="flex-1 overflow-y-auto space-y-1">
              {environments.map((env) => {
                const isSelected = draft?.id === env.id;
                const isActive = activeEnvId === env.id;
                return (
                  <div
                    key={env.id}
                    onClick={() => selectEnvironment(env)}
                    className={`group flex items-center justify-between px-2.5 py-2 rounded text-xs cursor-pointer ${
                      isSelected
                        ? 'bg-[#7253A6]/15 dark:bg-[#C9B8E8]/15 text-[#25232A] dark:text-[#F8F7F5] font-medium'
                        : 'hover:bg-[#ECE9EF] dark:hover:bg-[#312E39] text-[#4C4657] dark:text-[#C5BED1]'
                    }`}
                  >
                    <div className="truncate">
                      <div>{env.name}</div>
                      <div className="text-[10.5px] text-[#7A7385] dark:text-[#8E869C]">
                        {isActive ? 'Active · ' : ''}
                        {env.variables.length} vars
                      </div>
                    </div>
                    {environments.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteEnv(env.id);
                        }}
                        className="hidden group-hover:block p-1 text-[#B83B57] cursor-pointer"
                        title="Delete environment"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right variable editor */}
          {draft ? (
            <div className="flex-1 flex flex-col min-w-0 p-4 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Environment Name</label>
                  <input
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    className="w-full px-3 py-1.5 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2D2A33] focus:outline-none focus:border-[#7253A6]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Base URL (<code className="font-mono">{'{{base_url}}'}</code>)</label>
                  <input
                    value={draft.baseUrl}
                    onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                    className="w-full px-3 py-1.5 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2D2A33] focus:outline-none focus:border-[#7253A6]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold">Variables</div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRevealSecrets((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                  >
                    {revealSecrets ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    {revealSecrets ? 'Mask secrets' : 'Reveal secrets'}
                  </button>
                  <button
                    type="button"
                    onClick={handleAddVar}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Add variable
                  </button>
                </div>
              </div>

              <div className="border border-[#ECE9EF] dark:border-[#383440] rounded overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#F8F7F5] dark:bg-[#2A2730] text-[#625C6D] dark:text-[#A49CB2] text-left border-b border-[#ECE9EF] dark:border-[#383440]">
                      <th className="w-9 py-2 px-2 text-center font-medium">On</th>
                      <th className="py-2 px-2.5 font-medium">Key</th>
                      <th className="py-2 px-2.5 font-medium">Value</th>
                      <th className="w-16 py-2 px-2 text-center font-medium">Secret</th>
                      <th className="w-9 py-2 px-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE9EF] dark:divide-[#35313E]">
                    {draft.variables.map((v) => (
                      <tr key={v.id} className="hover:bg-[#F8F7F5] dark:hover:bg-[#2D2A33]">
                        <td className="py-1.5 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={v.enabled}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                variables: draft.variables.map((row) =>
                                  row.id === v.id ? { ...row, enabled: e.target.checked } : row
                                ),
                              })
                            }
                            className="accent-[#7253A6]"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            value={v.key}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                variables: draft.variables.map((row) =>
                                  row.id === v.id ? { ...row, key: e.target.value } : row
                                ),
                              })
                            }
                            placeholder="variable_name"
                            className="w-full px-2 py-1 font-mono text-xs rounded bg-transparent border border-transparent focus:border-[#7253A6] focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type={v.secret && !revealSecrets ? 'password' : 'text'}
                            value={v.value}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                variables: draft.variables.map((row) =>
                                  row.id === v.id ? { ...row, value: e.target.value } : row
                                ),
                              })
                            }
                            placeholder="Value"
                            className="w-full px-2 py-1 font-mono text-xs rounded bg-transparent border border-transparent focus:border-[#7253A6] focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                variables: draft.variables.map((row) =>
                                  row.id === v.id ? { ...row, secret: !row.secret } : row
                                ),
                              })
                            }
                            className={`p-1 rounded cursor-pointer ${
                              v.secret
                                ? 'text-[#7253A6] dark:text-[#C9B8E8] bg-[#7253A6]/12'
                                : 'text-[#8A8296] hover:text-[#25232A] dark:hover:text-[#F8F7F5]'
                            }`}
                            title="Mark as local secret (masked & excluded from default exports)"
                          >
                            <Lock className="w-3.5 h-3.5" />
                          </button>
                        </td>
                        <td className="py-1.5 px-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setDraft({ ...draft, variables: draft.variables.filter((row) => row.id !== v.id) })
                            }
                            className="p-1 text-[#8A8296] hover:text-[#B83B57] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-auto pt-3 border-t border-[#ECE9EF] dark:border-[#383440] flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onSelectEnv(draft.id)}
                  className="px-3 py-1.5 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                >
                  Set as Active Environment
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded bg-[#7253A6] hover:bg-[#614492] text-white cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Save Environment'}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
