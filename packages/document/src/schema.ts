export const BLAZE_DOCUMENT_TYPE = 'blaze/document' as const;
export const BLAZE_DOCUMENT_VERSION = 1 as const;

export type DocumentBlockType =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'quote'
  | 'bullet_list'
  | 'numbered_list'
  | 'check_list'
  | 'toggle_list'
  | 'code'
  | 'divider'
  | 'table'
  | 'image'
  | 'video'
  | 'file';

export interface DocumentListItem {
  id: string;
  html: string;
  checked?: boolean;
}

export interface DocumentBlock {
  id: string;
  type: DocumentBlockType;
  /** Rich inline HTML for paragraph, headings, quote, toggle summary */
  html?: string;
  /** Nested body HTML for toggle_list */
  childrenHtml?: string;
  open?: boolean;
  /** List items for bullet_list, numbered_list, check_list */
  items?: DocumentListItem[];
  /** Code block */
  code?: string;
  language?: string;
  /** Table rows */
  rows?: string[][];
  /** Media / File base64 dataURL */
  src?: string;
  name?: string;
  caption?: string;
  size?: number;
  mimeType?: string;
  width?: number;
}

export interface BlazeDocument {
  type: typeof BLAZE_DOCUMENT_TYPE;
  version: number;
  title: string;
  fontScale?: number;
  align?: 'center' | 'left';
  blocks: DocumentBlock[];
}

export type ParseDocumentResult =
  | { ok: true; doc: BlazeDocument; isNew: boolean }
  | { ok: false; reason: string };

const VALID_BLOCK_TYPES = new Set<string>([
  'paragraph',
  'h1',
  'h2',
  'h3',
  'quote',
  'bullet_list',
  'numbered_list',
  'check_list',
  'toggle_list',
  'code',
  'divider',
  'table',
  'image',
  'video',
  'file',
]);

export function uid(): string {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

export function createEmptyDocument(title = 'Untitled Document'): BlazeDocument {
  return {
    type: BLAZE_DOCUMENT_TYPE,
    version: BLAZE_DOCUMENT_VERSION,
    title,
    fontScale: 1,
    align: 'center',
    blocks: [
      {
        id: uid(),
        type: 'paragraph',
        html: '',
      },
    ],
  };
}

export function isValidDocumentBlock(b: unknown): b is DocumentBlock {
  if (!b || typeof b !== 'object') return false;
  const obj = b as Record<string, unknown>;
  return typeof obj.id === 'string' && typeof obj.type === 'string' && VALID_BLOCK_TYPES.has(obj.type);
}

export function parseDocumentFile(raw: string): ParseDocumentResult {
  if (raw.trim() === '') {
    return { ok: true, doc: createEmptyDocument(), isNew: true };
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
  if (obj.type !== BLAZE_DOCUMENT_TYPE) {
    return { ok: false, reason: `Missing or invalid type (expected "${BLAZE_DOCUMENT_TYPE}")` };
  }
  if (typeof obj.version !== 'number') {
    return { ok: false, reason: 'Missing numeric version' };
  }
  if (!Array.isArray(obj.blocks) || !obj.blocks.every(isValidDocumentBlock)) {
    return { ok: false, reason: 'Invalid blocks array' };
  }

  return {
    ok: true,
    isNew: false,
    doc: {
      type: BLAZE_DOCUMENT_TYPE,
      version: obj.version,
      title: typeof obj.title === 'string' ? obj.title : 'Untitled Document',
      fontScale: typeof obj.fontScale === 'number' ? obj.fontScale : 1,
      align: obj.align === 'left' ? 'left' : 'center',
      blocks: obj.blocks,
    },
  };
}

export function serializeDocumentFile(doc: BlazeDocument): string {
  return JSON.stringify(doc, null, 2);
}
