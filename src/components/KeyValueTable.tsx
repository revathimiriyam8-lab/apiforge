import React from 'react';
import { Plus, Trash2, AlertCircle } from 'lucide-react';
import type { KeyValueRow } from '../types/apiforge';

interface KeyValueTableProps {
  rows: KeyValueRow[];
  onChange: (rows: KeyValueRow[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  validateHeaderNames?: boolean;
  showDescription?: boolean;
}

const VALID_HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9a-zA-Z]+$/;

export const KeyValueTable: React.FC<KeyValueTableProps> = ({
  rows,
  onChange,
  keyPlaceholder = 'Key',
  valuePlaceholder = 'Value',
  validateHeaderNames = false,
  showDescription = true,
}) => {
  const updateRow = (id: string, patch: Partial<KeyValueRow>) => {
    onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    onChange([
      ...rows,
      { id: `kv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, key: '', value: '', enabled: true, description: '' },
    ]);
  };

  const removeRow = (id: string) => {
    onChange(rows.filter((r) => r.id !== id));
  };

  return (
    <div className="flex flex-col">
      <div className="overflow-x-auto border border-[#ECE9EF] dark:border-[#3A3644] rounded-md">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-[#ECE9EF]/60 dark:bg-[#2A2730] text-[#625C6D] dark:text-[#A49CB2] text-left border-b border-[#ECE9EF] dark:border-[#3A3644]">
              <th className="w-9 py-2 px-2.5 font-medium text-center">On</th>
              <th className="py-2 px-2.5 font-medium w-[32%]">{keyPlaceholder}</th>
              <th className="py-2 px-2.5 font-medium w-[38%]">{valuePlaceholder}</th>
              {showDescription && <th className="py-2 px-2.5 font-medium">Notes</th>}
              <th className="w-10 py-2 px-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ECE9EF] dark:divide-[#35313E]">
            {rows.length === 0 && (
              <tr>
                <td colSpan={showDescription ? 5 : 4} className="py-4 px-3 text-center text-[#7A7385] dark:text-[#928A9F]">
                  No rows configured yet. Add a row below.
                </td>
              </tr>
            )}
            {rows.map((row) => {
              const invalidHeader =
                validateHeaderNames && row.enabled && row.key.trim().length > 0 && !VALID_HEADER_NAME.test(row.key.trim());
              return (
                <tr key={row.id} className="group bg-white dark:bg-[#25232A] hover:bg-[#F8F7F5] dark:hover:bg-[#2D2A33]">
                  <td className="py-1.5 px-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={row.enabled}
                      onChange={(e) => updateRow(row.id, { enabled: e.target.checked })}
                      className="accent-[#7253A6] cursor-pointer"
                      aria-label={`Enable ${row.key || 'row'}`}
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={row.key}
                        onChange={(e) => updateRow(row.id, { key: e.target.value })}
                        placeholder={keyPlaceholder}
                        className={`w-full px-2 py-1 font-mono text-xs rounded bg-transparent border ${
                          invalidHeader
                            ? 'border-[#C44D64] text-[#C44D64]'
                            : 'border-transparent focus:border-[#7253A6] dark:focus:border-[#C9B8E8]'
                        } focus:bg-[#F8F7F5] dark:focus:bg-[#2D2A33] focus:outline-none`}
                      />
                      {invalidHeader && (
                        <span title="Invalid RFC 7230 header name (contains spaces or illegal characters)">
                          <AlertCircle className="w-3.5 h-3.5 text-[#C44D64] shrink-0" />
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      type="text"
                      value={row.value}
                      onChange={(e) => updateRow(row.id, { value: e.target.value })}
                      placeholder={valuePlaceholder}
                      className="w-full px-2 py-1 font-mono text-xs rounded bg-transparent border border-transparent focus:border-[#7253A6] dark:focus:border-[#C9B8E8] focus:bg-[#F8F7F5] dark:focus:bg-[#2D2A33] focus:outline-none"
                    />
                  </td>
                  {showDescription && (
                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        value={row.description || ''}
                        onChange={(e) => updateRow(row.id, { description: e.target.value })}
                        placeholder="Optional description"
                        className="w-full px-2 py-1 text-xs rounded bg-transparent border border-transparent focus:border-[#7253A6] dark:focus:border-[#C9B8E8] focus:bg-[#F8F7F5] dark:focus:bg-[#2D2A33] focus:outline-none text-[#625C6D] dark:text-[#A49CB2]"
                      />
                    </td>
                  )}
                  <td className="py-1.5 px-2 text-right">
                    <button
                      type="button"
                      onClick={() => removeRow(row.id)}
                      className="p-1 rounded text-[#8A8296] hover:text-[#C44D64] hover:bg-[#ECE9EF] dark:hover:bg-[#383440] cursor-pointer"
                      title="Delete row"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-2">
        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#DDD7E4] dark:border-[#413D4B] text-[#25232A] dark:text-[#F8F7F5] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add row
        </button>
      </div>
    </div>
  );
};
