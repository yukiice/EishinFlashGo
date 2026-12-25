export type JsonPathSegment =
  | { type: 'prop'; key: string }
  | { type: 'index'; index: number }
  | { type: 'wildcard' };

/**
 * Restricted JSONPath parser & validator matching Kazumi's safe subset:
 * - Must start with `$`
 * - Supports `.field`, `[0]`, `[*]`, `['key']`, `["key"]`
 * - Rejects recursive descent (`$..`), filter predicates (`[?(...)]`), scripts, etc.
 */
export function parseRestrictedJsonPath(expr: string): JsonPathSegment[] {
  const trimmed = expr.trim();
  if (!trimmed.startsWith('$')) {
    throw new Error(`非法 JSONPath 表达式 "${expr}"：必须以 $ 开头`);
  }
  if (trimmed.includes('..')) {
    throw new Error(`非法 JSONPath 表达式 "${expr}"：不支持递归下降 ..`);
  }

  const segments: JsonPathSegment[] = [];
  let pos = 1;

  while (pos < trimmed.length) {
    const ch = trimmed[pos];
    if (ch === '.') {
      pos += 1;
      const match = trimmed.slice(pos).match(/^([A-Za-z0-9_$-]+)/);
      if (!match) {
        throw new Error(`非法 JSONPath 属性段: "${trimmed.slice(pos)}"`);
      }
      segments.push({ type: 'prop', key: match[1]! });
      pos += match[1]!.length;
    } else if (ch === '[') {
      const rest = trimmed.slice(pos);
      const wildcardMatch = rest.match(/^\[\*\]/);
      if (wildcardMatch) {
        segments.push({ type: 'wildcard' });
        pos += 3;
        continue;
      }
      const indexMatch = rest.match(/^\[(\d+)\]/);
      if (indexMatch) {
        segments.push({ type: 'index', index: Number.parseInt(indexMatch[1]!, 10) });
        pos += indexMatch[0].length;
        continue;
      }
      const singleQuoteMatch = rest.match(/^\['([^'\\]*(?:\\.[^'\\]*)*)'\]/);
      if (singleQuoteMatch) {
        segments.push({ type: 'prop', key: singleQuoteMatch[1]!.replace(/\\'/g, "'") });
        pos += singleQuoteMatch[0].length;
        continue;
      }
      const doubleQuoteMatch = rest.match(/^\["([^"\\]*(?:\\.[^"\\]*)*)"\]/);
      if (doubleQuoteMatch) {
        segments.push({ type: 'prop', key: doubleQuoteMatch[1]!.replace(/\\"/g, '"') });
        pos += doubleQuoteMatch[0].length;
        continue;
      }
      throw new Error(`非法 JSONPath 下标段: "${rest}"`);
    } else {
      throw new Error(`非法 JSONPath 字符 '${ch}' in "${expr}"`);
    }
  }

  return segments;
}

export function validateRestrictedJsonPath(expr: string): boolean {
  try {
    parseRestrictedJsonPath(expr);
    return true;
  } catch {
    return false;
  }
}

export function evalRestrictedJsonPath(data: unknown, expr: string): unknown[] {
  const segments = parseRestrictedJsonPath(expr);
  let current: unknown[] = [data];

  for (const seg of segments) {
    const next: unknown[] = [];
    for (const item of current) {
      if (item === null || item === undefined) continue;
      if (seg.type === 'prop') {
        if (typeof item === 'object' && !Array.isArray(item) && seg.key in (item as Record<string, unknown>)) {
          next.push((item as Record<string, unknown>)[seg.key]);
        }
      } else if (seg.type === 'index') {
        if (Array.isArray(item) && seg.index >= 0 && seg.index < item.length) {
          next.push(item[seg.index]);
        }
      } else if (seg.type === 'wildcard') {
        if (Array.isArray(item)) {
          next.push(...item);
        } else if (typeof item === 'object') {
          next.push(...Object.values(item as Record<string, unknown>));
        }
      }
    }
    current = next;
  }

  return current;
}

export function evalRestrictedJsonPathFirst(data: unknown, expr: string): unknown {
  const results = evalRestrictedJsonPath(data, expr);
  return results[0];
}
