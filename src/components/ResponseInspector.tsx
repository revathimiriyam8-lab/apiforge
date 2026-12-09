import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { AssertionResult, ExecuteResponsePayload } from '../types/apiforge';
import { formatBytes } from '../utils/variables';
import { JsonExplorer } from './JsonExplorer';
import { JsonSyntaxView } from './JsonSyntaxView';

interface ResponseInspectorProps {
  response: ExecuteResponsePayload | null;
  assertions: AssertionResult[];
  isSending: boolean;
  onSaveExampleResponse?: (body: string) => void;
}

const ERROR_LABELS: Record<string, string> = {
  connection: 'Connection Failed',
  timeout: 'Request Timeout',
  tls: 'TLS Verification Error',
  blocked_target: 'Blocked Target (Security Policy)',
  cancelled: 'Request Cancelled',
  invalid_request: 'Invalid Request',
  http_error: 'HTTP Error Response',
  application: 'Application Error',
};

export const ResponseInspector: React.FC<ResponseInspectorProps> = ({
  response,
  assertions,
  isSending,
  onSaveExampleResponse,
}) => {
  const [tab, setTab] = useState<'pretty' | 'explorer' | 'raw' | 'headers' | 'preview' | 'tests'>('pretty');
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [savedExample, setSavedExample] = useState(false);

  const parsedJson = useMemo(() => {
    if (!response || response.isBase64 || !response.body.trim()) return { isJson: false, pretty: response?.body || '' };
    try {
      const obj = JSON.parse(response.body);
      return { isJson: true, pretty: JSON.stringify(obj, null, 2) };
    } catch {
      return { isJson: false, pretty: response.body };
    }
  }, [response]);

  const searchMatches = useMemo(() => {
    if (!searchQuery.trim() || !parsedJson.pretty) return 0;
    const escaped = searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matches = parsedJson.pretty.match(new RegExp(escaped, 'gi'));
    return matches ? matches.length : 0;
  }, [parsedJson.pretty, searchQuery]);

  const isHtml = Boolean(response && /text\/html/i.test(response.contentType));
  const isImage = Boolean(response && response.isBase64 && /^image\/(png|jpeg|jpg|gif|webp)/i.test(response.contentType));

  const passedCount = assertions.filter((a) => a.passed).length;
  const failedCount = assertions.length - passedCount;

  const handleCopy = () => {
    if (!response) return;
    navigator.clipboard?.writeText(parsedJson.isJson ? parsedJson.pretty : response.body);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  if (isSending) {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-[#F8F7F5] dark:bg-[#222027] text-[#625C6D] dark:text-[#A49CB2] gap-3 p-6">
        <Loader2 className="w-6 h-6 animate-spin text-[#7253A6] dark:text-[#C9B8E8]" />
        <div className="text-sm font-medium text-[#25232A] dark:text-[#F8F7F5]">Executing HTTP request...</div>
        <div className="text-xs">Waiting for remote response headers and payload.</div>
      </div>
    );
  }

  if (!response) {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-[#F8F7F5] dark:bg-[#222027] text-center p-8">
        <div className="max-w-sm space-y-2">
          <h3 className="text-sm font-semibold text-[#25232A] dark:text-[#F8F7F5]">Response Inspector</h3>
          <p className="text-xs leading-relaxed text-[#625C6D] dark:text-[#A49CB2]">
            Send a request to inspect real HTTP status codes, headers, response latency, formatted JSON, interactive tree paths, and automated assertion results.
          </p>
        </div>
      </div>
    );
  }

  const statusTone =
    response.status === null
      ? 'text-[#B83B57] dark:text-[#F09BB0]'
      : response.status >= 200 && response.status < 300
        ? 'text-[#2D8A62] dark:text-[#6FD1A3]'
        : response.status >= 300 && response.status < 400
          ? 'text-[#7253A6] dark:text-[#C9B8E8]'
          : response.status >= 400 && response.status < 500
            ? 'text-[#B4691E] dark:text-[#E6B472]'
            : 'text-[#B83B57] dark:text-[#F09BB0]';

  const headerEntries = Object.entries(response.headers || {});

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#25232A]">
      {/* Response metadata bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[#ECE9EF] dark:border-[#383440] bg-[#F8F7F5] dark:bg-[#2A2730]">
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
          <span className={`font-semibold ${statusTone}`}>
            {response.status !== null ? `${response.status} ${response.statusText}` : ERROR_LABELS[response.errorCategory || 'application']}
          </span>
          <span className="text-[#8A8296]">·</span>
          <span className="text-[#25232A] dark:text-[#F8F7F5]">{response.durationMs} ms</span>
          <span className="text-[#8A8296]">·</span>
          <span className="text-[#25232A] dark:text-[#F8F7F5]">{formatBytes(response.sizeBytes)}</span>
          <span className="text-[#8A8296]">·</span>
          <span className="font-sans text-[#625C6D] dark:text-[#B5AEC3]">
            {response.targetType === 'mock' ? 'Isolated Local Mock' : 'External HTTP'}
          </span>
          {response.redirected && (
            <>
              <span className="text-[#8A8296]">·</span>
              <span className="font-sans text-[#7253A6] dark:text-[#C9B8E8]">
                {response.redirectCount} redirect{response.redirectCount === 1 ? '' : 's'}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {onSaveExampleResponse && response.body && !response.isBase64 && (
            <button
              type="button"
              onClick={() => {
                onSaveExampleResponse(parsedJson.isJson ? parsedJson.pretty : response.body);
                setSavedExample(true);
                setTimeout(() => setSavedExample(false), 1800);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer whitespace-nowrap"
              title="Store this response as documentation example"
            >
              {savedExample ? <Check className="w-3 h-3 text-[#2D8A62]" /> : <BookmarkPlus className="w-3 h-3" />}
              {savedExample ? 'Saved example' : 'Save example'}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] hover:bg-[#ECE9EF] dark:hover:bg-[#35323D] cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="w-3 h-3 text-[#2D8A62]" /> : <Copy className="w-3 h-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      {/* TLS warning if disabled */}
      {response.tlsWarning && (
        <div className="flex items-center gap-2 px-3 py-1.5 text-xs bg-[#DDBBCB]/25 dark:bg-[#493242] text-[#7D2B42] dark:text-[#F0C6D5] border-b border-[#DDBBCB] dark:border-[#5D4153]">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          TLS certificate verification was disabled for this request in Settings. Re-enable verification for production endpoints.
        </div>
      )}

      {/* Non-HTTP failure banner */}
      {response.errorMessage && response.status === null && (
        <div className="p-4 m-3 rounded-md border border-[#C44D64]/40 bg-[#C44D64]/8 dark:bg-[#3D242C] space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#B83B57] dark:text-[#F09BB0]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {ERROR_LABELS[response.errorCategory || 'application'] || 'Request Error'}
          </div>
          <p className="text-xs font-mono text-[#3D252C] dark:text-[#F1D5DD] break-words">{response.errorMessage}</p>
          <p className="text-[11px] text-[#6E565E] dark:text-[#C4AAB2] font-mono break-all">Target: {response.finalUrl}</p>
        </div>
      )}

      {/* Response Sub-tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 border-b border-[#ECE9EF] dark:border-[#383440]">
        <div className="flex items-center gap-1">
          {[
            { id: 'pretty' as const, label: parsedJson.isJson ? 'Pretty JSON' : 'Body' },
            { id: 'explorer' as const, label: 'JSON Explorer' },
            { id: 'raw' as const, label: 'Raw' },
            { id: 'headers' as const, label: `Headers (${headerEntries.length})` },
            ...(isHtml || isImage ? [{ id: 'preview' as const, label: isImage ? 'Image Preview' : 'HTML Preview' }] : []),
            {
              id: 'tests' as const,
              label: assertions.length > 0 ? `Tests (${passedCount}/${assertions.length})` : 'Tests',
            },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-2.5 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'border-[#7253A6] dark:border-[#C9B8E8] text-[#25232A] dark:text-[#F8F7F5]'
                  : 'border-transparent text-[#625C6D] dark:text-[#A49CB2] hover:text-[#25232A] dark:hover:text-[#F8F7F5]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {(tab === 'pretty' || tab === 'raw') && (
          <div className="flex items-center gap-2 py-1">
            <div className="relative">
              <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-[#7A7385]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search response..."
                className="w-44 pl-7 pr-2 py-1 text-xs rounded border border-[#DDD7E4] dark:border-[#413D4B] bg-[#F8F7F5] dark:bg-[#2D2A33] focus:outline-none focus:border-[#7253A6]"
              />
            </div>
            {searchQuery.trim() && (
              <span className="text-[11px] font-mono tabular-nums text-[#7253A6] dark:text-[#C9B8E8]">
                {searchMatches} match{searchMatches === 1 ? '' : 'es'}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Response Tab Panel */}
      <div className="flex-1 overflow-hidden">
        {tab === 'pretty' && (
          isImage ? (
            <div className="flex items-center justify-center h-full p-6 bg-[#F8F7F5] dark:bg-[#201E24]">
              <img
                src={`data:${response.contentType.split(';')[0]};base64,${response.body}`}
                alt="HTTP response image"
                className="max-w-full max-h-full rounded border border-[#DDD7E4] dark:border-[#413D4B]"
              />
            </div>
          ) : (
            <JsonSyntaxView text={parsedJson.pretty || '(Empty response body)'} searchQuery={searchQuery} isJson={parsedJson.isJson} />
          )
        )}

        {tab === 'explorer' && <JsonExplorer rawText={response.isBase64 ? '' : response.body} />}

        {tab === 'raw' && (
          <JsonSyntaxView
            text={response.isBase64 ? `[Binary base64 payload: ${formatBytes(response.sizeBytes)}]` : response.body || '(Empty response body)'}
            searchQuery={searchQuery}
            isJson={false}
          />
        )}

        {tab === 'headers' && (
          <div className="h-full overflow-auto p-3">
            <table className="w-full text-xs border-collapse border border-[#ECE9EF] dark:border-[#383440]">
              <thead>
                <tr className="bg-[#F8F7F5] dark:bg-[#2A2730] text-left text-[#625C6D] dark:text-[#A49CB2] border-b border-[#ECE9EF] dark:border-[#383440]">
                  <th className="py-2 px-3 font-medium w-1/3">Header</th>
                  <th className="py-2 px-3 font-medium">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE9EF] dark:divide-[#35313E]">
                {headerEntries.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="py-4 px-3 text-center text-[#7A7385]">
                      No response headers received.
                    </td>
                  </tr>
                ) : (
                  headerEntries.map(([k, v]) => (
                    <tr key={k} className="hover:bg-[#F8F7F5] dark:hover:bg-[#2D2A33]">
                      <td className="py-2 px-3 font-mono text-[#7253A6] dark:text-[#C9B8E8] align-top">{k}</td>
                      <td className="py-2 px-3 font-mono break-all text-[#25232A] dark:text-[#F8F7F5]">{v}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'preview' && (
          <div className="h-full overflow-auto bg-[#F8F7F5] dark:bg-[#201E24] p-3">
            {isImage ? (
              <div className="flex flex-col items-center justify-center h-full gap-3">
                <img
                  src={`data:${response.contentType.split(';')[0]};base64,${response.body}`}
                  alt="Response preview"
                  className="max-w-full max-h-[85%] rounded border border-[#DDD7E4] dark:border-[#413D4B]"
                />
                <span className="text-xs font-mono text-[#6E667A] dark:text-[#9D95AB]">
                  {response.contentType} · {formatBytes(response.sizeBytes)}
                </span>
              </div>
            ) : isHtml ? (
              <div className="flex flex-col h-full gap-2">
                <div className="text-[11px] text-[#6E667A] dark:text-[#9D95AB]">
                  Rendered inside a strict sandboxed iframe (scripts, forms, and same-origin access disabled).
                </div>
                <iframe
                  title="Sandboxed HTML Response Preview"
                  sandbox=""
                  srcDoc={response.body}
                  className="flex-1 w-full bg-white rounded border border-[#DDD7E4] dark:border-[#413D4B]"
                />
              </div>
            ) : null}
          </div>
        )}

        {tab === 'tests' && (
          <div className="h-full overflow-auto p-3 space-y-3">
            {assertions.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#7A7385] dark:text-[#928A9F]">
                No automated assertions configured for this request. Add rules or DSL checks in the request's Tests tab.
              </div>
            ) : (
              <>
                <div className="flex items-center gap-4 text-xs pb-2 border-b border-[#ECE9EF] dark:border-[#383440]">
                  <span className="font-semibold text-[#25232A] dark:text-[#F8F7F5]">
                    {assertions.length} assertions evaluated
                  </span>
                  <span className="text-[#2D8A62] dark:text-[#6FD1A3] font-mono tabular-nums">
                    {passedCount} passed
                  </span>
                  <span className="text-[#B83B57] dark:text-[#F09BB0] font-mono tabular-nums">
                    {failedCount} failed
                  </span>
                </div>
                <div className="space-y-1.5">
                  {assertions.map((res) => (
                    <div
                      key={res.id}
                      className="flex items-start gap-2.5 p-2.5 rounded border border-[#ECE9EF] dark:border-[#383440] bg-[#F8F7F5]/60 dark:bg-[#2A2730]"
                    >
                      {res.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-[#2D8A62] dark:text-[#6FD1A3] shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-[#B83B57] dark:text-[#F09BB0] shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#25232A] dark:text-[#F8F7F5] font-mono">
                            {res.label}
                          </span>
                          <span className="text-[11px] text-[#7A7385] dark:text-[#9890A6] shrink-0">
                            {res.source === 'script' ? 'Script DSL' : 'Rule'}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-[#625C6D] dark:text-[#A49CB2]">
                          Expected: <span className="text-[#25232A] dark:text-[#F8F7F5]">{res.expected}</span> · Actual:{' '}
                          <span className={res.passed ? 'text-[#2D8A62] dark:text-[#6FD1A3]' : 'text-[#B83B57] dark:text-[#F09BB0]'}>
                            {res.actual}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
