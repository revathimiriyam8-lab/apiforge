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
