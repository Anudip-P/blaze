export interface DbmlColumn {
  name: string;
  type: string;
  pk: boolean;
  unique: boolean;
  notNull: boolean;
  increment: boolean;
  defaultValue?: string;
  note?: string;
}

export interface DbmlIndex {
  columns: string[];
  unique: boolean;
  pk: boolean;
  name?: string;
  type?: string;
}

export interface DbmlTable {
  name: string;
  note?: string;
  columns: DbmlColumn[];
  indexes: DbmlIndex[];
}

export interface DbmlEnum {
  name: string;
  values: string[];
}

export type DbmlRefType = '>' | '<' | '-' | '<>';

export interface DbmlRef {
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
  type: DbmlRefType;
}

export interface ParsedDbml {
  tables: DbmlTable[];
  enums: DbmlEnum[];
  refs: DbmlRef[];
  errors: string[];
}

function splitTopLevelCommas(str: string): string[] {
  const parts: string[] = [];
  let cur = '';
  let quote: string | null = null;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i]!;
    if (quote) {
      cur += ch;
      if (ch === quote && str[i - 1] !== '\\') quote = null;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      cur += ch;
    } else if (ch === ',') {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

/**
 * Self-written DBML parser supporting Table, Enum, indexes { ... },
 * inline [pk, unique, not null, increment, default, note, ref], and standalone Ref: declarations.
 */
export function parseDbml(source: string): ParsedDbml {
  const tables: DbmlTable[] = [];
  const enums: DbmlEnum[] = [];
  const refs: DbmlRef[] = [];
  const errors: string[] = [];

  const lines = source.split(/\r?\n/);
  let mode: 'none' | 'table' | 'indexes' | 'enum' = 'none';
  let currentTable: DbmlTable | null = null;
  let currentEnum: DbmlEnum | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i]!;
    const stripped = rawLine.replace(/\/\/.*$/, '').trim();
    if (!stripped) continue;

    if (mode === 'none') {
      const tableMatch = /^Table\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:as\s+[A-Za-z_][A-Za-z0-9_]*)?\s*\{$/i.exec(stripped);
      if (tableMatch) {
        currentTable = { name: tableMatch[1]!, columns: [], indexes: [] };
        mode = 'table';
        continue;
      }

      const enumMatch = /^Enum\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{$/i.exec(stripped);
      if (enumMatch) {
        currentEnum = { name: enumMatch[1]!, values: [] };
        mode = 'enum';
        continue;
      }

      const refMatch = /^Ref(?:\s+[A-Za-z0-9_]+)?\s*:\s*([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)\s*(<>|[><-])\s*([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)/i.exec(
        stripped
      );
      if (refMatch) {
        refs.push({
          fromTable: refMatch[1]!,
          fromColumn: refMatch[2]!,
          type: refMatch[3] as DbmlRefType,
          toTable: refMatch[4]!,
          toColumn: refMatch[5]!,
        });
        continue;
      }
      continue;
    }

    if (stripped === '}') {
      if (mode === 'indexes') {
        mode = 'table';
        continue;
      }
      if (mode === 'table' && currentTable) {
        tables.push(currentTable);
        currentTable = null;
      } else if (mode === 'enum' && currentEnum) {
        enums.push(currentEnum);
        currentEnum = null;
      }
      mode = 'none';
      continue;
    }

    if (mode === 'enum' && currentEnum) {
      const val = stripped.replace(/^['"]|['"]$/g, '').split(/\s+/)[0];
      if (val) currentEnum.values.push(val);
      continue;
    }

    if (mode === 'indexes' && currentTable) {
      const idxMatch = /^(?:\(([^)]+)\)|([A-Za-z_][A-Za-z0-9_]*))\s*(?:\[(.*)\])?$/.exec(stripped);
      if (!idxMatch) {
        const colPos = rawLine.indexOf(stripped) + 1;
        errors.push(`Line ${i + 1}, Col ${colPos}: Invalid index syntax "${stripped}"`);
        continue;
      }
      const cols = idxMatch[1]
        ? idxMatch[1].split(',').map((c) => c.trim()).filter(Boolean)
        : [idxMatch[2]!];
      const attrsRaw = idxMatch[3] ?? '';
      const idx: DbmlIndex = { columns: cols, unique: false, pk: false };
      if (attrsRaw) {
        for (const token of splitTopLevelCommas(attrsRaw)) {
          const lower = token.toLowerCase();
          if (lower === 'unique') idx.unique = true;
          else if (lower === 'pk') idx.pk = true;
          else if (lower.startsWith('name:')) {
            idx.name = token.slice(token.indexOf(':') + 1).trim().replace(/^['"]|['"]$/g, '');
          } else if (lower.startsWith('type:')) {
            idx.type = token.slice(token.indexOf(':') + 1).trim().replace(/^['"]|['"]$/g, '');
          }
        }
      }
      currentTable.indexes.push(idx);
      continue;
    }

    if (mode === 'table' && currentTable) {
      if (/^indexes\s*\{$/i.test(stripped)) {
        mode = 'indexes';
        continue;
      }
      const noteMatch = /^Note\s*:\s*(['"])([\s\S]*)\1$/i.exec(stripped);
      if (noteMatch) {
        currentTable.note = noteMatch[2];
        continue;
      }

      const attrMatch = /^([A-Za-z_][A-Za-z0-9_]*)\s+([^\[\s]+(?:\([^)]*\))?)\s*(?:\[(.*)\])?$/i.exec(stripped);
      if (!attrMatch) {
        const colPos = rawLine.indexOf(stripped) + 1;
        errors.push(`Line ${i + 1}, Col ${colPos}: Invalid column syntax "${stripped}"`);
        continue;
      }

      const colName = attrMatch[1]!;
      const colType = attrMatch[2]!;
      const attrsRaw = attrMatch[3] ?? '';

      const col: DbmlColumn = {
        name: colName,
        type: colType,
        pk: false,
        unique: false,
        notNull: false,
        increment: false,
      };

      if (attrsRaw) {
        for (const token of splitTopLevelCommas(attrsRaw)) {
          const lower = token.toLowerCase();
          if (lower === 'pk' || lower === 'primary key') col.pk = true;
          else if (lower === 'unique') col.unique = true;
          else if (lower === 'not null') col.notNull = true;
          else if (lower === 'increment') col.increment = true;
          else if (lower.startsWith('default:')) {
            col.defaultValue = token.slice(token.indexOf(':') + 1).trim();
          } else if (lower.startsWith('note:')) {
            col.note = token.slice(token.indexOf(':') + 1).trim().replace(/^['"]|['"]$/g, '');
          } else if (lower.startsWith('ref:')) {
            const r = /ref:\s*(<>|[><-])\s*([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)/i.exec(token);
            if (r) {
              refs.push({
                fromTable: currentTable.name,
                fromColumn: colName,
                type: r[1] as DbmlRefType,
                toTable: r[2]!,
                toColumn: r[3]!,
              });
            }
          }
        }
      }

      currentTable.columns.push(col);
    }
  }

  if (mode !== 'none') {
    errors.push(`Line ${lines.length}, Col 1: Unclosed block (missing "}")`);
  }

  return { tables, enums, refs, errors };
}

function mapDbmlTypeToPostgres(type: string, increment: boolean): string {
  const lower = type.toLowerCase();
  if (increment) {
    if (lower === 'bigint' || lower === 'int8') return 'BIGSERIAL';
    return 'SERIAL';
  }
  switch (lower) {
    case 'int':
    case 'integer':
      return 'INTEGER';
    case 'bigint':
      return 'BIGINT';
    case 'bool':
    case 'boolean':
      return 'BOOLEAN';
    case 'datetime':
    case 'timestamp':
      return 'TIMESTAMP';
    case 'timestamptz':
      return 'TIMESTAMPTZ';
    case 'json':
      return 'JSON';
    case 'jsonb':
      return 'JSONB';
    case 'uuid':
      return 'UUID';
    case 'text':
      return 'TEXT';
    default:
      return type.toUpperCase();
  }
}

/**
 * Converts DBML source (or ParsedDbml) into PostgreSQL DDL statements including CREATE INDEX.
 */
export function dbmlToPostgresSql(
  sourceOrParsed: string | ParsedDbml,
  opts?: { tableFilter?: string[] }
): string {
  const parsed = typeof sourceOrParsed === 'string' ? parseDbml(sourceOrParsed) : sourceOrParsed;
  const filterSet = opts?.tableFilter?.length ? new Set(opts.tableFilter) : null;
  const out: string[] = [];

  if (!filterSet) {
    for (const en of parsed.enums) {
      const vals = en.values.map((v) => `'${v.replace(/'/g, "''")}'`).join(', ');
      out.push(`CREATE TYPE "${en.name}" AS ENUM (${vals});`);
    }
    if (parsed.enums.length > 0) out.push('');
  }

  const targetTables = filterSet
    ? parsed.tables.filter((t) => filterSet.has(t.name))
    : parsed.tables;

  for (const tbl of targetTables) {
    const colLines: string[] = [];
    for (const col of tbl.columns) {
      const pgType = mapDbmlTypeToPostgres(col.type, col.increment);
      const parts = [`  "${col.name}" ${pgType}`];
      if (col.pk) parts.push('PRIMARY KEY');
      if (col.unique && !col.pk) parts.push('UNIQUE');
      if (col.notNull && !col.pk) parts.push('NOT NULL');
      if (col.defaultValue !== undefined) parts.push(`DEFAULT ${col.defaultValue}`);
      colLines.push(parts.join(' '));
    }

    const tableRefs = parsed.refs.filter((r) => r.fromTable === tbl.name && (r.type === '>' || r.type === '-'));
    for (const r of tableRefs) {
      colLines.push(
        `  CONSTRAINT "fk_${tbl.name}_${r.fromColumn}" FOREIGN KEY ("${r.fromColumn}") REFERENCES "${r.toTable}" ("${r.toColumn}")`
      );
    }

    out.push(`CREATE TABLE "${tbl.name}" (\n${colLines.join(',\n')}\n);`);

    for (const idx of tbl.indexes) {
      if (idx.pk) continue;
      const idxName = idx.name || `idx_${tbl.name}_${idx.columns.join('_')}`;
      const uniq = idx.unique ? 'UNIQUE ' : '';
      const using = idx.type ? ` USING ${idx.type.toUpperCase()}` : '';
      const cols = idx.columns.map((c) => `"${c}"`).join(', ');
      out.push(`CREATE ${uniq}INDEX "${idxName}" ON "${tbl.name}"${using} (${cols});`);
    }
    out.push('');
  }

  return out.join('\n').trim() + '\n';
}
