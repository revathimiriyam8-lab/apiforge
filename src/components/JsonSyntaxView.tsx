import React, { useMemo } from 'react';

interface JsonSyntaxViewProps {
  text: string;
  searchQuery?: string;
  isJson?: boolean;
}

interface Token {
  type: 'key' | 'string' | 'number' | 'boolean' | 'null' | 'punct' | 'plain';
  text: string;
}

function tokenizeJson(text: string): Token[] {
  const tokens: Token[] = [];
  const regex =
    /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|[{}[\],:])/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ type: 'plain', text: text.slice(lastIdx, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('"')) {
      if (match[2]) {
        const colonIdx = raw.lastIndexOf(':');
        tokens.push({ type: 'key', text: raw.slice(0, colonIdx) });
        tokens.push({ type: 'punct', text: raw.slice(colonIdx) });
      } else {
        tokens.push({ type: 'string', text: raw });
      }
    } else if (raw === 'true' || raw === 'false') {
      tokens.push({ type: 'boolean', text: raw });
    } else if (raw === 'null') {
      tokens.push({ type: 'null', text: raw });
    } else if (/^[{}[\],:]$/.test(raw)) {
      tokens.push({ type: 'punct', text: raw });
    } else {
      tokens.push({ type: 'number', text: raw });
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < text.length) {
    tokens.push({ type: 'plain', text: text.slice(lastIdx) });
  }
  return tokens;
}

function renderWithSearch(text: string, query: string): React.ReactNode {
  if (!query.trim()) return text;
  const lower = text.toLowerCase();
  const q = query.toLowerCase();
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let idx = lower.indexOf(q, cursor);
  let keyIdx = 0;

  while (idx !== -1) {
    if (idx > cursor) parts.push(text.slice(cursor, idx));
    parts.push(
      <mark key={keyIdx++} className="bg-[#DDBBCB] text-[#25232A] dark:bg-[#7253A6] dark:text-[#F8F7F5] rounded-[2px] px-0.5">
        {text.slice(idx, idx + q.length)}
      </mark>
    );
    cursor = idx + q.length;
    idx = lower.indexOf(q, cursor);
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

const TOKEN_CLASSES: Record<Token['type'], string> = {
  key: 'text-[#7253A6] dark:text-[#C9B8E8] font-medium',
  string: 'text-[#2D7A56] dark:text-[#86CFA9]',
  number: 'text-[#AD5D1F] dark:text-[#E5B57D]',
  boolean: 'text-[#A63D5E] dark:text-[#DDBBCB] font-medium',
  null: 'text-[#8B8296] dark:text-[#9890A6] italic',
  punct: 'text-[#7A7385] dark:text-[#8A8296]',
  plain: 'text-[#25232A] dark:text-[#F8F7F5]',
};

export const JsonSyntaxView: React.FC<JsonSyntaxViewProps> = ({ text, searchQuery = '', isJson = true }) => {
  const lines = useMemo(() => text.split(/\r?\n/), [text]);

  return (
    <div className="font-mono text-[12.5px] leading-[1.6] overflow-auto h-full select-text">
      <table className="w-full border-collapse">
        <tbody>
          {lines.map((line, i) => {
            const tokens = isJson ? tokenizeJson(line) : [{ type: 'plain' as const, text: line }];
            return (
              <tr key={i} className="hover:bg-[#ECE9EF]/50 dark:hover:bg-[#33303B]/50">
                <td className="w-11 pr-3 pl-2 text-right select-none text-[11px] text-[#8A8296] dark:text-[#6F687D] tabular-nums align-top border-r border-[#ECE9EF] dark:border-[#383440]">
                  {i + 1}
                </td>
                <td className="pl-3 pr-4 whitespace-pre-wrap break-all align-top">
                  {tokens.map((tok, j) => (
                    <span key={j} className={TOKEN_CLASSES[tok.type]}>
                      {renderWithSearch(tok.text, searchQuery)}
                    </span>
                  ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
