export const BLAZE_CANVAS_TYPE = 'blaze/canvas' as const;
export const BLAZE_CANVAS_VERSION = 1 as const;

export type CanvasElementType =
  | 'rect'
  | 'diamond'
  | 'circle'
  | 'arrow'
  | 'line'
  | 'brush'
  | 'text'
  | 'image';

export interface CanvasPoint {
  x: number;
  y: number;
}

export interface CanvasElement {
  id: string;
  type: CanvasElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  opacity?: number;
  groupId?: string;
  /** Brush freehand points relative to (x, y) */
  points?: CanvasPoint[];
  /** Text element properties */
  text?: string;
  fontSize?: number;
  /** Image element properties */
  src?: string;
  naturalWidth?: number;
  naturalHeight?: number;
  /** Arrow/Line direction sign when dragged negatively */
  flipX?: boolean;
  flipY?: boolean;
}

export interface CanvasAppState {
  gridEnabled?: boolean;
  zoom?: number;
  panX?: number;
  panY?: number;
}

export interface BlazeCanvasDocument {
  type: typeof BLAZE_CANVAS_TYPE;
  version: number;
  appState: CanvasAppState;
  elements: CanvasElement[];
}

export type ParseCanvasResult =
  | { ok: true; doc: BlazeCanvasDocument; isNew: boolean }
  | { ok: false; reason: string };

const VALID_TYPES = new Set<string>([
  'rect',
  'diamond',
  'circle',
  'arrow',
  'line',
  'brush',
  'text',
  'image',
]);

export function createEmptyCanvasDocument(): BlazeCanvasDocument {
  return {
    type: BLAZE_CANVAS_TYPE,
    version: BLAZE_CANVAS_VERSION,
    appState: {
      gridEnabled: true,
      zoom: 1,
      panX: 0,
      panY: 0,
    },
    elements: [],
  };
}

export function isValidCanvasElement(el: unknown): el is CanvasElement {
  if (!el || typeof el !== 'object') return false;
  const obj = el as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.type === 'string' &&
    VALID_TYPES.has(obj.type) &&
    typeof obj.x === 'number' &&
    Number.isFinite(obj.x) &&
    typeof obj.y === 'number' &&
    Number.isFinite(obj.y) &&
    typeof obj.width === 'number' &&
    Number.isFinite(obj.width) &&
    typeof obj.height === 'number' &&
    Number.isFinite(obj.height)
  );
}

export function parseCanvasDocument(raw: string): ParseCanvasResult {
  if (raw.trim() === '') {
    return { ok: true, doc: createEmptyCanvasDocument(), isNew: true };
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
  if (obj.type !== BLAZE_CANVAS_TYPE) {
    return { ok: false, reason: `Missing or invalid type (expected "${BLAZE_CANVAS_TYPE}")` };
  }
  if (typeof obj.version !== 'number') {
    return { ok: false, reason: 'Missing numeric version' };
  }
  if (!Array.isArray(obj.elements) || !obj.elements.every(isValidCanvasElement)) {
    return { ok: false, reason: 'Invalid elements array' };
  }

  const appState =
    obj.appState && typeof obj.appState === 'object' && !Array.isArray(obj.appState)
      ? (obj.appState as CanvasAppState)
      : {};

  return {
    ok: true,
    isNew: false,
    doc: {
      type: BLAZE_CANVAS_TYPE,
      version: obj.version,
      appState: {
        gridEnabled: appState.gridEnabled ?? true,
        zoom: typeof appState.zoom === 'number' && appState.zoom > 0 ? appState.zoom : 1,
        panX: typeof appState.panX === 'number' ? appState.panX : 0,
        panY: typeof appState.panY === 'number' ? appState.panY : 0,
      },
      elements: obj.elements,
    },
  };
}

export function serializeCanvasDocument(doc: BlazeCanvasDocument): string {
  return JSON.stringify(doc, null, 2);
}
