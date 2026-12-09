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
