export const BLAZE_KANBAN_TYPE = 'blaze/kanban' as const;
export const BLAZE_KANBAN_VERSION = 1 as const;

export type KanbanPriority = 'low' | 'medium' | 'high' | 'urgent';
export type KanbanViewMode = 'board' | 'list';

export interface KanbanColumn {
  id: string;
  title: string;
  color: string;
}

export interface KanbanCard {
  id: string;
  columnId: string;
  title: string;
  description?: string;
  priority?: KanbanPriority;
  tags?: string[];
  assignee?: string;
  dueDate?: string;
  createdAt: number;
}

export interface BlazeKanbanDocument {
  type: typeof BLAZE_KANBAN_TYPE;
  version: number;
  title: string;
  viewMode?: KanbanViewMode;
  columns: KanbanColumn[];
  cards: KanbanCard[];
}

export type ParseKanbanResult =
  | { ok: true; doc: BlazeKanbanDocument; isNew: boolean }
  | { ok: false; reason: string };

export function createEmptyKanbanDocument(title = 'Project Board'): BlazeKanbanDocument {
  return {
    type: BLAZE_KANBAN_TYPE,
    version: BLAZE_KANBAN_VERSION,
    title,
    viewMode: 'board',
    columns: [
      { id: 'todo', title: 'To Do', color: '#7c3aed' },
      { id: 'in_progress', title: 'In Progress', color: '#0284c7' },
      { id: 'review', title: 'Review', color: '#f59e0b' },
      { id: 'done', title: 'Done', color: '#10b981' },
    ],
    cards: [],
  };
}

export function isValidKanbanColumn(col: unknown): col is KanbanColumn {
  if (!col || typeof col !== 'object') return false;
  const obj = col as Record<string, unknown>;
  return typeof obj.id === 'string' && typeof obj.title === 'string' && typeof obj.color === 'string';
}

export function isValidKanbanCard(card: unknown): card is KanbanCard {
  if (!card || typeof card !== 'object') return false;
  const obj = card as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.columnId === 'string' &&
    typeof obj.title === 'string' &&
    typeof obj.createdAt === 'number'
  );
}

export function parseKanbanDocument(raw: string): ParseKanbanResult {
  if (raw.trim() === '') {
    return { ok: true, doc: createEmptyKanbanDocument(), isNew: true };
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
  if (obj.type !== BLAZE_KANBAN_TYPE) {
    return { ok: false, reason: `Missing or invalid type (expected "${BLAZE_KANBAN_TYPE}")` };
  }
  if (typeof obj.version !== 'number') {
    return { ok: false, reason: 'Missing numeric version' };
  }
  if (!Array.isArray(obj.columns) || !obj.columns.every(isValidKanbanColumn)) {
    return { ok: false, reason: 'Invalid columns array' };
  }
  if (!Array.isArray(obj.cards) || !obj.cards.every(isValidKanbanCard)) {
    return { ok: false, reason: 'Invalid cards array' };
  }

  return {
    ok: true,
    isNew: false,
    doc: {
      type: BLAZE_KANBAN_TYPE,
      version: obj.version,
      title: typeof obj.title === 'string' ? obj.title : 'Project Board',
      viewMode: obj.viewMode === 'list' ? 'list' : 'board',
      columns: obj.columns,
      cards: obj.cards,
    },
  };
}

export function serializeKanbanDocument(doc: BlazeKanbanDocument): string {
  return JSON.stringify(doc, null, 2);
}
