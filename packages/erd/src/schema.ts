export const BLAZE_ERD_TYPE = 'blaze/erd' as const;
export const BLAZE_ERD_VERSION = 1 as const;

export interface ErdPoint {
  x: number;
  y: number;
}

export interface BlazeErdDocument {
  type: typeof BLAZE_ERD_TYPE;
  version: number;
  title: string;
  dbml: string;
  positions: Record<string, ErdPoint>;
  zoom?: number;
  panX?: number;
  panY?: number;
}

export type ParseErdResult =
  | { ok: true; doc: BlazeErdDocument; isNew: boolean }
  | { ok: false; reason: string };

export const SAMPLE_LOGIN_DBML = `// Sample Auth & User Architecture (DBML)
// Right-click any Table or selection to generate PostgreSQL DDL

Enum user_role {
  member
  admin
}

Table users {
  id uuid [pk]
  email text [unique, not null]
  password_hash text [not null]
  role user_role [not null, default: 'member']
  created_at timestamptz [not null, default: 'now()']

  indexes {
    email [unique, name: 'idx_users_email']
    (role, created_at) [name: 'idx_users_role_created']
  }
}

Table sessions {
  id uuid [pk]
  user_id uuid [not null, ref: > users.id]
  token_hash text [unique, not null]
  expires_at timestamptz [not null]
  created_at timestamptz [not null, default: 'now()']

  indexes {
    (user_id, expires_at) [name: 'idx_sessions_user_exp']
  }
}

Table oauth_accounts {
  id uuid [pk]
  user_id uuid [not null, ref: > users.id]
  provider text [not null]
  provider_account_id text [not null]

  indexes {
    (provider, provider_account_id) [unique, name: 'idx_oauth_provider_acc']
  }
}
`;

export function createEmptyErdDocument(title = 'Database Schema'): BlazeErdDocument {
  return {
    type: BLAZE_ERD_TYPE,
    version: BLAZE_ERD_VERSION,
    title,
    dbml: '',
    positions: {},
    zoom: 1,
    panX: 40,
    panY: 40,
  };
}

export function parseErdDocument(raw: string): ParseErdResult {
  if (raw.trim() === '') {
    return { ok: true, doc: createEmptyErdDocument(), isNew: true };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'Invalid JSON syntax' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, reason: 'Root value must be a JSON object' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.type !== BLAZE_ERD_TYPE) {
    return { ok: false, reason: `Missing or invalid type (expected "${BLAZE_ERD_TYPE}")` };
  }
  if (typeof obj.version !== 'number') {
    return { ok: false, reason: 'Missing numeric version' };
  }
  if (typeof obj.dbml !== 'string') {
    return { ok: false, reason: 'Missing dbml string' };
  }

  const positions: Record<string, ErdPoint> = {};
  if (obj.positions && typeof obj.positions === 'object' && !Array.isArray(obj.positions)) {
    for (const [k, v] of Object.entries(obj.positions as Record<string, unknown>)) {
      if (v && typeof v === 'object') {
        const pt = v as Record<string, unknown>;
        if (typeof pt.x === 'number' && typeof pt.y === 'number') {
          positions[k] = { x: pt.x, y: pt.y };
        }
      }
    }
  }

  return {
    ok: true,
    isNew: false,
    doc: {
      type: BLAZE_ERD_TYPE,
      version: obj.version,
      title: typeof obj.title === 'string' ? obj.title : 'Database Schema',
      dbml: obj.dbml,
      positions,
      zoom: typeof obj.zoom === 'number' && obj.zoom > 0 ? obj.zoom : 1,
      panX: typeof obj.panX === 'number' ? obj.panX : 40,
      panY: typeof obj.panY === 'number' ? obj.panY : 40,
    },
  };
}

export function serializeErdDocument(doc: BlazeErdDocument): string {
  return JSON.stringify(doc, null, 2);
}
