import type { AssertionResult, AssertionRule, ExecuteResponsePayload } from '../types/apiforge';

export function resolveJsonPath(data: unknown, rawPath: string): { found: boolean; value: unknown } {
  const cleaned = rawPath.trim().replace(/^\$\.?/, '');
  if (!cleaned) {
    return { found: data !== undefined, value: data };
  }

  // Parse dotted + bracket notation like data[0].user.name or items.length
  const tokens: string[] = [];
  const regex = /([^.[\]]+)|\[(\d+|"[^"]+"|'[^']+')\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    if (match[1] !== undefined) {
      tokens.push(match[1]);
    } else if (match[2] !== undefined) {
      tokens.push(match[2].replace(/^['"]|['"]$/g, ''));
    }
  }

  let current: unknown = data;
  for (const token of tokens) {
    if (current === null || current === undefined) {
      return { found: false, value: undefined };
    }
    if (Array.isArray(current)) {
      if (token === 'length') {
        current = current.length;
        continue;
      }
      const idx = Number(token);
      if (Number.isInteger(idx) && idx >= 0 && idx < current.length) {
        current = current[idx];
      } else {
        return { found: false, value: undefined };
      }
    } else if (typeof current === 'object') {
      const record = current as Record<string, unknown>;
      if (Object.prototype.hasOwnProperty.call(record, token)) {
        current = record[token];
      } else {
        return { found: false, value: undefined };
      }
    } else {
      return { found: false, value: undefined };
    }
  }

  return { found: true, value: current };
}

function tryParseJson(body: string): { parsed: unknown; ok: boolean } {
  try {
    return { parsed: JSON.parse(body), ok: true };
  } catch {
    return { parsed: undefined, ok: false };
  }
}

function getHeaderCaseInsensitive(headers: Record<string, string>, name: string): string | undefined {
  const target = name.trim().toLowerCase();
  for (const [k, v] of Object.entries(headers || {})) {
    if (k.toLowerCase() === target) return v;
  }
  return undefined;
}

function evaluateRule(rule: AssertionRule, response: ExecuteResponsePayload, jsonData: { parsed: unknown; ok: boolean }): AssertionResult {
  const status = response.status;

  switch (rule.type) {
    case 'status_equals': {
      const expected = Number(rule.expected);
      const passed = status !== null && status === expected;
      return {
        id: rule.id,
        label: `Status code equals ${rule.expected}`,
        passed,
        expected: String(rule.expected),
        actual: status === null ? 'No status' : String(status),
        source: 'rule',
      };
    }

    case 'status_range': {
      const expected = rule.expected.trim().toLowerCase();
      let passed = false;
      if (status !== null) {
        if (expected === '2xx') passed = status >= 200 && status < 300;
        else if (expected === '3xx') passed = status >= 300 && status < 400;
        else if (expected === '4xx') passed = status >= 400 && status < 500;
        else if (expected === '5xx') passed = status >= 500 && status < 600;
        else {
          const [min, max] = expected.split('-').map(Number);
          if (!Number.isNaN(min) && !Number.isNaN(max)) passed = status >= min && status <= max;
        }
      }
      return {
        id: rule.id,
        label: `Status code in ${rule.expected}`,
        passed,
        expected: rule.expected,
        actual: status === null ? 'No status' : String(status),
        source: 'rule',
      };
    }

    case 'time_below': {
      const threshold = Number(rule.expected);
      const passed = !Number.isNaN(threshold) && response.durationMs < threshold;
      return {
        id: rule.id,
        label: `Response time < ${threshold} ms`,
        passed,
        expected: `< ${threshold} ms`,
        actual: `${response.durationMs} ms`,
        source: 'rule',
      };
    }

    case 'header_exists': {
      const val = getHeaderCaseInsensitive(response.headers, rule.target);
      return {
        id: rule.id,
        label: `Header "${rule.target}" exists`,
        passed: val !== undefined,
        expected: 'Present',
        actual: val !== undefined ? val : 'Missing',
        source: 'rule',
      };
    }

    case 'header_equals': {
      const val = getHeaderCaseInsensitive(response.headers, rule.target);
      const passed = val !== undefined && val.toLowerCase().includes(rule.expected.trim().toLowerCase());
      return {
        id: rule.id,
        label: `Header "${rule.target}" contains "${rule.expected}"`,
        passed,
        expected: rule.expected,
        actual: val ?? 'Missing',
        source: 'rule',
      };
    }

    case 'json_exists': {
      if (!jsonData.ok) {
        return {
          id: rule.id,
          label: `JSON path ${rule.target} exists`,
          passed: false,
          expected: 'Valid JSON property',
          actual: 'Response body is not JSON',
          source: 'rule',
        };
      }
      const res = resolveJsonPath(jsonData.parsed, rule.target);
      return {
        id: rule.id,
        label: `JSON path ${rule.target} exists`,
        passed: res.found,
        expected: 'Exists',
        actual: res.found ? JSON.stringify(res.value).slice(0, 80) : 'Not found',
        source: 'rule',
      };
    }

    case 'json_equals': {
      if (!jsonData.ok) {
        return {
          id: rule.id,
          label: `JSON ${rule.target} equals ${rule.expected}`,
          passed: false,
          expected: rule.expected,
          actual: 'Response body is not JSON',
          source: 'rule',
        };
      }
      const res = resolveJsonPath(jsonData.parsed, rule.target);
      const actualStr = res.found ? (typeof res.value === 'string' ? res.value : JSON.stringify(res.value)) : 'Not found';
      const passed = res.found && actualStr === rule.expected;
      return {
        id: rule.id,
        label: `JSON ${rule.target} == ${rule.expected}`,
        passed,
        expected: rule.expected,
        actual: actualStr.slice(0, 80),
        source: 'rule',
      };
    }

    case 'json_contains': {
      if (!jsonData.ok) {
        return {
          id: rule.id,
          label: `JSON ${rule.target} contains "${rule.expected}"`,
          passed: false,
          expected: rule.expected,
          actual: 'Response body is not JSON',
          source: 'rule',
        };
      }
      const res = resolveJsonPath(jsonData.parsed, rule.target);
      const actualStr = res.found ? (typeof res.value === 'string' ? res.value : JSON.stringify(res.value)) : 'Not found';
      const passed = res.found && actualStr.toLowerCase().includes(rule.expected.toLowerCase());
      return {
        id: rule.id,
        label: `JSON ${rule.target} contains "${rule.expected}"`,
        passed,
        expected: rule.expected,
        actual: actualStr.slice(0, 80),
        source: 'rule',
      };
    }
  }
}

function unquote(raw: string): string {
  const trimmed = raw.trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Restricted, deterministic assertion script evaluator (zero eval / zero Function).
 * Supported syntax (one assertion per line, # comments ignored):
 *   expect status == 200
 *   expect status != 500
 *   expect status in 2xx
 *   expect time < 800
 *   expect header content-type exists
 *   expect header content-type contains json
 *   expect json $.id exists
 *   expect json $.status == ok
 *   expect json $.items.length > 0
 *   expect body contains "text"
 */
function evaluateRestrictedScript(
  script: string,
  response: ExecuteResponsePayload,
  jsonData: { parsed: unknown; ok: boolean }
): AssertionResult[] {
  const results: AssertionResult[] = [];
  if (!script?.trim()) return results;

  const lines = script.split(/\r?\n/);
  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) return;

    const id = `script-${index + 1}`;
    const statusMatch = /^expect\s+status\s+(==|!=|<|>|<=|>=|in)\s+(.+)$/i.exec(line);
    if (statusMatch) {
      const [, op, rawExpected] = statusMatch;
      const expected = unquote(rawExpected);
      const st = response.status;
      let passed = false;
      if (st !== null) {
        if (op === '==') passed = st === Number(expected);
        else if (op === '!=') passed = st !== Number(expected);
        else if (op === '<') passed = st < Number(expected);
        else if (op === '>') passed = st > Number(expected);
        else if (op === '<=') passed = st <= Number(expected);
        else if (op === '>=') passed = st >= Number(expected);
        else if (op.toLowerCase() === 'in') {
          if (expected.toLowerCase() === '2xx') passed = st >= 200 && st < 300;
          else if (expected.toLowerCase() === '3xx') passed = st >= 300 && st < 400;
          else if (expected.toLowerCase() === '4xx') passed = st >= 400 && st < 500;
          else if (expected.toLowerCase() === '5xx') passed = st >= 500 && st < 600;
        }
      }
      results.push({ id, label: line, passed, expected, actual: st === null ? 'None' : String(st), source: 'script' });
      return;
    }

    const timeMatch = /^expect\s+time\s+(<|<=|>|>=)\s+(\d+)(?:ms)?$/i.exec(line);
    if (timeMatch) {
      const [, op, numStr] = timeMatch;
      const limit = Number(numStr);
      const t = response.durationMs;
      const passed =
        op === '<' ? t < limit : op === '<=' ? t <= limit : op === '>' ? t > limit : t >= limit;
      results.push({ id, label: line, passed, expected: `${op} ${limit} ms`, actual: `${t} ms`, source: 'script' });
      return;
    }

    const headerMatch = /^expect\s+header\s+([a-zA-Z0-9_-]+)\s+(exists|contains|==)\s*(.*)$/i.exec(line);
    if (headerMatch) {
      const [, headerName, op, rawExpected] = headerMatch;
      const actual = getHeaderCaseInsensitive(response.headers, headerName);
      const expected = unquote(rawExpected || '');
      let passed = false;
      if (op.toLowerCase() === 'exists') passed = actual !== undefined;
      else if (op.toLowerCase() === 'contains') passed = actual !== undefined && actual.toLowerCase().includes(expected.toLowerCase());
      else if (op === '==') passed = actual !== undefined && actual.toLowerCase() === expected.toLowerCase();
      results.push({
        id,
        label: line,
        passed,
        expected: op.toLowerCase() === 'exists' ? 'Present' : expected,
        actual: actual ?? 'Missing',
        source: 'script',
      });
      return;
    }

    const jsonMatch = /^expect\s+json\s+(\$[^\s]*)\s+(exists|==|!=|contains|>|<|>=|<=)\s*(.*)$/i.exec(line);
    if (jsonMatch) {
      const [, pathExpr, op, rawExpected] = jsonMatch;
      const expected = unquote(rawExpected || '');
      if (!jsonData.ok) {
        results.push({ id, label: line, passed: false, expected, actual: 'Response is not JSON', source: 'script' });
        return;
      }
      const res = resolveJsonPath(jsonData.parsed, pathExpr);
      const actualStr = res.found ? (typeof res.value === 'string' ? res.value : JSON.stringify(res.value)) : 'Not found';
      let passed = false;
      if (op.toLowerCase() === 'exists') passed = res.found;
      else if (res.found) {
        if (op === '==') passed = actualStr === expected;
        else if (op === '!=') passed = actualStr !== expected;
        else if (op.toLowerCase() === 'contains') passed = actualStr.toLowerCase().includes(expected.toLowerCase());
        else if (['>', '<', '>=', '<='].includes(op)) {
          const numActual = Number(res.value);
          const numExp = Number(expected);
          if (!Number.isNaN(numActual) && !Number.isNaN(numExp)) {
            passed = op === '>' ? numActual > numExp : op === '<' ? numActual < numExp : op === '>=' ? numActual >= numExp : numActual <= numExp;
          }
        }
      }
      results.push({ id, label: line, passed, expected: op === 'exists' ? 'Exists' : expected, actual: actualStr.slice(0, 80), source: 'script' });
      return;
    }

    const bodyMatch = /^expect\s+body\s+contains\s+(.+)$/i.exec(line);
    if (bodyMatch) {
      const expected = unquote(bodyMatch[1]);
      const passed = response.body.toLowerCase().includes(expected.toLowerCase());
      results.push({ id, label: line, passed, expected, actual: passed ? 'Found in body' : 'Not found in body', source: 'script' });
      return;
    }

    results.push({
      id,
      label: line,
      passed: false,
      expected: 'Valid assertion syntax',
      actual: 'Unrecognized statement (use: expect status|time|header|json|body ...)',
      source: 'script',
    });
  });

  return results;
}

export function runAssertions(
  rules: AssertionRule[],
  script: string,
  response: ExecuteResponsePayload
): AssertionResult[] {
  const jsonData = response.isBase64 ? { parsed: undefined, ok: false } : tryParseJson(response.body);
  const ruleResults = (rules || [])
    .filter((r) => r.enabled)
    .map((r) => evaluateRule(r, response, jsonData));
  const scriptResults = evaluateRestrictedScript(script, response, jsonData);
  return [...ruleResults, ...scriptResults];
}
