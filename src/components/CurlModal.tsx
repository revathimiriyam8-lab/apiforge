import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import type { ApiEnvironment, ApiRequestItem } from '../types/apiforge';
import { generateCurlCommand, parseCurlCommand } from '../utils/curl';

interface CurlModalProps {
  activeRequest: ApiRequestItem;
  activeEnv: ApiEnvironment | null;
  onImportRequest: (partial: Partial<ApiRequestItem>) => void;
  onClose: () => void;
}

export const CurlModal: React.FC<CurlModalProps> = ({
  activeRequest,
  activeEnv,
  onImportRequest,
  onClose,
}) => {
  const [tab, setTab] = useState<'import' | 'export'>('export');
  const [includeSecrets, setIncludeSecrets] = useState(false);
  const [curlInput, setCurlInput] = useState(
    `curl -X POST 'https://httpbin.org/anything?source=curl' \\\n  -H 'Content-Type: application/json' \\\n  -H 'X-APIForge-Import: true' \\\n  -d '{"project":"APIForge","verified":true}'`
  );
  const [parseError, setParseError] = useState('');
  const [copied, setCopied] = useState(false);

  const generatedCurl = useMemo(
    () => generateCurlCommand(activeRequest, activeEnv, includeSecrets),
    [activeRequest, activeEnv, includeSecrets]
  );

  const handleImport = () => {
    setParseError('');
    try {
      const parsed = parseCurlCommand(curlInput);
      onImportRequest(parsed);
      onClose();
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to parse cURL command');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="w-full max-w-2xl rounded-lg border border-[#DDD7E4] dark:border-[#413D4B] bg-white dark:bg-[#25232A] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#ECE9EF] dark:border-[#383440] bg-[#F8F7F5] dark:bg-[#2A2730]">
          <div className="flex items-center gap-4">
            <h2 className="text-sm font-semibold">cURL Studio</h2>
            <div className="flex items-center gap-1 p-0.5 rounded bg-[#ECE9EF] dark:bg-[#33303B]">
              <button
                type="button"
                onClick={() => setTab('export')}
                className={`px-3 py-1 text-xs rounded cursor-pointer ${
                  tab === 'export'
                    ? 'bg-white dark:bg-[#25232A] text-[#25232A] dark:text-[#F8F7F5] font-medium'
                    : 'text-[#625C6D] dark:text-[#A49CB2]'
                }`}
              >
                Export Active Request
              </button>
              <button
                type="button"
                onClick={() => setTab('import')}
                className={`px-3 py-1 text-xs rounded cursor-pointer ${
                  tab === 'import'
                    ? 'bg-white dark:bg-[#25232A] text-[#25232A] dark:text-[#F8F7F5] font-medium'
                    : 'text-[#625C6D] dark:text-[#A49CB2]'
                }`}
              >
                Import cURL
              </button>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-[#ECE9EF] dark:hover:bg-[#383440] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {tab === 'export' ? (
            <>
              <div className="flex items-center justify-between text-xs">
                <label className="inline-flex items-center gap-2 text-[#625C6D] dark:text-[#A49CB2] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSecrets}
                    onChange={(e) => setIncludeSecrets(e.target.checked)}
                    className="accent-[#7253A6]"
                  />
                  Include secret tokens and passwords (redacted by default)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(generatedCurl);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-[#7253A6] text-white hover:bg-[#614492] cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy cURL'}
                </button>
              </div>
              <pre className="p-3 rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#1E1C22] font-mono text-xs overflow-x-auto whitespace-pre-wrap break-all leading-relaxed">
                {generatedCurl}
              </pre>
            </>
          ) : (
            <>
              <p className="text-xs text-[#625C6D] dark:text-[#A49CB2]">
                Paste a cURL command to parse HTTP method, URL query parameters, headers, authentication, and payload into a new Workbench tab.
              </p>
              <textarea
                value={curlInput}
                onChange={(e) => setCurlInput(e.target.value)}
                rows={7}
                spellCheck={false}
                className="w-full p-3 font-mono text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#1E1C22] focus:outline-none focus:border-[#7253A6]"
              />
              {parseError && <div className="text-xs text-[#B83B57] dark:text-[#F09BB0]">{parseError}</div>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleImport}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded bg-[#7253A6] hover:bg-[#614492] text-white cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Import to Workbench
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
