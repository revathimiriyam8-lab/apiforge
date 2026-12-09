import React, { useState } from 'react';
import { Archive, Check, Folder, RotateCcw, Save, ShieldAlert } from 'lucide-react';
import type { ApiSettings, BackupRecord } from '../types/apiforge';
import { formatBytes } from '../utils/variables';

interface SettingsViewProps {
  settings: ApiSettings;
  backups: BackupRecord[];
  onSaveSettings: (next: Partial<ApiSettings>) => Promise<void>;
  onCreateBackup: () => Promise<void>;
  onRestoreBackup: (id: string) => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  backups,
  onSaveSettings,
  onCreateBackup,
  onRestoreBackup,
}) => {
  const [draft, setDraft] = useState<ApiSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState('');
  const [busyBackup, setBusyBackup] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings(draft);
      setSavedToast('Settings saved to APIForgeProjects/settings.json');
      setTimeout(() => setSavedToast(''), 2200);
    } finally {
      setSaving(false);
    }
  };

  const handleBackup = async () => {
    setBusyBackup(true);
    try {
      await onCreateBackup();
      setSavedToast('Created local snapshot in APIForgeProjects/backups/');
      setTimeout(() => setSavedToast(''), 2200);
    } finally {
      setBusyBackup(false);
    }
  };

  const handleRestore = async (id: string) => {
    setBusyBackup(true);
    try {
      await onRestoreBackup(id);
      setSavedToast(`Restored workspace from ${id}`);
      setTimeout(() => setSavedToast(''), 2400);
    } finally {
      setBusyBackup(false);
    }
  };

  return (
    <div className="w-full h-full overflow-y-auto bg-[#F8F7F5] dark:bg-[#25232A]">
      <div className="w-full">
        <div className="w-full px-5 py-4 flex items-center justify-between border-b border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2A2730]">
          <div>
            <h1 className="text-xl font-semibold text-[#25232A] dark:text-[#F8F7F5]">Studio Settings &amp; Backups</h1>
            <p className="text-xs text-[#625C6D] dark:text-[#A49CB2] mt-1">
              Configure HTTP transport defaults, TLS verification, history privacy, and local JSON backup snapshots.
            </p>
          </div>
          {savedToast && (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#2D8A62] dark:text-[#6FD1A3]">
              <Check className="w-3.5 h-3.5" />
              {savedToast}
            </span>
          )}
        </div>

        <div className="w-full p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 p-5 rounded-md border border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2C2933] space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold block">Interface Theme</label>
              <select
                value={draft.theme}
                onChange={(e) => setDraft({ ...draft, theme: e.target.value as 'dark' | 'light' })}
                className="w-full px-3 py-2 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#25232A]"
              >
                <option value="dark">Charcoal Dark (#25232A)</option>
                <option value="light">Warm White Light (#F8F7F5)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold block">Default Request Timeout (ms)</label>
              <input
                type="number"
                min={1000}
                max={120000}
                step={500}
                value={draft.defaultTimeoutMs}
                onChange={(e) => setDraft({ ...draft, defaultTimeoutMs: Number(e.target.value) || 15000 })}
                className="w-full px-3 py-2 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#25232A]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold block">Max Redirects</label>
              <input
                type="number"
                min={0}
                max={15}
                value={draft.maxRedirects}
                onChange={(e) => setDraft({ ...draft, maxRedirects: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#25232A]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold block">Max History Entries</label>
              <input
                type="number"
                min={10}
                max={1000}
                value={draft.maxHistoryEntries}
                onChange={(e) => setDraft({ ...draft, maxHistoryEntries: Number(e.target.value) || 200 })}
                className="w-full px-3 py-2 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#25232A]"
              />
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-[#ECE9EF] dark:border-[#383440]">
            <label className="flex items-start gap-2.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={draft.verifyTls}
                onChange={(e) => setDraft({ ...draft, verifyTls: e.target.checked })}
                className="mt-0.5 accent-[#7253A6]"
              />
              <div>
                <div className="font-semibold text-[#25232A] dark:text-[#F8F7F5]">
                  Verify TLS / SSL certificates (recommended)
                </div>
                <div className="text-[#625C6D] dark:text-[#A49CB2]">
                  Enabled by default. Disabling applies strictly per-request for testing self-signed staging servers.
                </div>
              </div>
            </label>

            {!draft.verifyTls && (
              <div className="flex items-center gap-2 p-2.5 rounded border border-[#DDBBCB] dark:border-[#5D4858] bg-[#DDBBCB]/15 dark:bg-[#3A2D38] text-xs text-[#7D2B42] dark:text-[#F0C6D5]">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                TLS certificate verification is currently turned off. Re-enable before sending credentials to external APIs.
              </div>
            )}

            <label className="flex items-start gap-2.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={draft.followRedirects}
                onChange={(e) => setDraft({ ...draft, followRedirects: e.target.checked })}
                className="mt-0.5 accent-[#7253A6]"
              />
              <div>
                <div className="font-semibold text-[#25232A] dark:text-[#F8F7F5]">Follow HTTP redirects</div>
                <div className="text-[#625C6D] dark:text-[#A49CB2]">
                  Automatically follow 301/302/303/307/308 responses while re-validating every redirect host against security policies.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={draft.storeSensitiveInHistory}
                onChange={(e) => setDraft({ ...draft, storeSensitiveInHistory: e.target.checked })}
                className="mt-0.5 accent-[#7253A6]"
              />
              <div>
                <div className="font-semibold text-[#25232A] dark:text-[#F8F7F5]">
                  Retain unredacted query tokens in local history
                </div>
                <div className="text-[#625C6D] dark:text-[#A49CB2]">
                  Off by default so keys, tokens, and passwords are redacted before writing history.json.
                </div>
              </div>
            </label>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-[#ECE9EF] dark:border-[#383440]">
            <div className="flex items-center gap-2 text-xs text-[#625C6D] dark:text-[#A49CB2]">
              <Folder className="w-3.5 h-3.5 text-[#7253A6] dark:text-[#C9B8E8]" />
              Local storage root: <span className="font-mono text-[#25232A] dark:text-[#F8F7F5]">{draft.projectDir}/</span>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded bg-[#7253A6] hover:bg-[#614492] text-white cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>

        {/* Local Backups & Recovery */}
        <section className="lg:col-span-5 p-5 rounded-md border border-[#E3DEE9] dark:border-[#383440] bg-white dark:bg-[#2C2933] space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">Local JSON Backups &amp; Recovery</h2>
              <p className="text-xs text-[#625C6D] dark:text-[#A49CB2]">
                Snapshots include collections, environments, mock routes, and settings inside <span className="font-mono">APIForgeProjects/backups/</span>.
              </p>
            </div>
            <button
              type="button"
              disabled={busyBackup}
              onClick={() => void handleBackup()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded bg-[#7253A6] hover:bg-[#614492] text-white cursor-pointer whitespace-nowrap"
            >
              <Archive className="w-3.5 h-3.5" />
              Create Backup
            </button>
          </div>

          {backups.length === 0 ? (
            <div className="p-4 rounded border border-[#ECE9EF] dark:border-[#383440] text-xs text-[#7A7385] text-center">
              No backup snapshots created yet.
            </div>
          ) : (
            <div className="divide-y divide-[#ECE9EF] dark:divide-[#383440] border border-[#ECE9EF] dark:border-[#383440] rounded">
              {backups.map((b) => (
                <div key={b.id} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-mono font-medium text-[#25232A] dark:text-[#F8F7F5]">{b.filename}</div>
                    <div className="text-[11px] text-[#625C6D] dark:text-[#A49CB2] mt-0.5 font-mono tabular-nums">
                      {new Date(b.createdAt).toLocaleString()} · {formatBytes(b.sizeBytes)} · {b.collectionsCount} collections ·{' '}
                      {b.environmentsCount} envs · {b.mocksCount} mocks
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyBackup}
                    onClick={() => void handleRestore(b.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
        </div>
      </div>
    </div>
  );
};
