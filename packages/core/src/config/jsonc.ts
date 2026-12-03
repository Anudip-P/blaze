/**
 * Minimal JSONC parser & comment-preserving key updater.
 */
export function stripJsonComments(input: string): string {
  let out = '';
  let inString = false;
  let escape = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    const next = input[i + 1];

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        out += ch;
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      } else if (ch === '\n') {
        out += ch;
      }
      continue;
    }

    if (inString) {
      out += ch;
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inString = false;
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }

    out += ch;
  }

  // Strip trailing commas before } or ]
  return out.replace(/,\s*([}\]])/g, '$1');
}

export function parseJsonc<T = Record<string, unknown>>(text: string): T {
  const cleaned = stripJsonComments(text).trim();
  if (!cleaned) return {} as T;
  return JSON.parse(cleaned) as T;
}

export function applyJsoncEdit(source: string, keyPath: string[], value: unknown): string {
  // Parse existing object and merge at keyPath; if source is empty/invalid, format cleanly
  let obj: Record<string, unknown> = {};
  try {
    obj = parseJsonc<Record<string, unknown>>(source);
  } catch {
    obj = {};
  }

  let cursor: Record<string, unknown> = obj;
  for (let i = 0; i < keyPath.length - 1; i++) {
    const seg = keyPath[i]!;
    if (typeof cursor[seg] !== 'object' || cursor[seg] === null || Array.isArray(cursor[seg])) {
      cursor[seg] = {};
    }
    cursor = cursor[seg] as Record<string, unknown>;
  }
  const leaf = keyPath[keyPath.length - 1];
  if (leaf) {
    cursor[leaf] = value;
  }

  // Preserve leading header comments if present
  const leadingCommentsMatch = /^(\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)+)/.exec(source);
  const header = leadingCommentsMatch ? leadingCommentsMatch[1] : '';
  return `${header}${JSON.stringify(obj, null, 2)}\n`;
}
