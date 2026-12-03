'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Circle,
  Diamond,
  Eraser,
  Group,
  Hand,
  Image as ImageIcon,
  Lock,
  Minus,
  MousePointer,
  Pencil,
  Redo2,
  RotateCcw,
  Square,
  Trash2,
  Type,
  Undo2,
  Ungroup,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  type BlazeCanvasDocument,
  type CanvasElement,
  type CanvasElementType,
  type CanvasPoint,
  createEmptyCanvasDocument,
  parseCanvasDocument,
  serializeCanvasDocument,
} from './schema';

export type CanvasTool =
  | 'hand'
  | 'select'
  | 'rect'
  | 'diamond'
  | 'circle'
  | 'arrow'
  | 'line'
  | 'brush'
  | 'text'
  | 'image'
  | 'eraser';

export interface BlazeCanvasProps {
  /** Initial or controlled serialized JSON string (blaze/canvas format). */
  value: string;
  /** Called in real time whenever the canvas document changes. */
  onChange?: (nextJson: string) => void;
  /** Theme hint so default strokes adapt to dark/light backgrounds. */
  isLightTheme?: boolean;
  /** Optional className for outer container. */
  className?: string;
}

const STROKE_SWATCHES = ['#18181b', '#e4e4e7', '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#a855f7'];
const FILL_SWATCHES = ['transparent', '#ef444426', '#f9731626', '#eab30826', '#22c55e26', '#3b82f626', '#a855f726'];

function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function getElementBounds(el: CanvasElement) {
  return {
    x: el.x,
    y: el.y,
    width: Math.max(1, el.width),
    height: Math.max(1, el.height),
  };
}

function rectsIntersect(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
) {
  return a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
}

function pointInRect(px: number, py: number, r: { x: number; y: number; width: number; height: number }, pad = 6) {
  return px >= r.x - pad && px <= r.x + r.width + pad && py >= r.y - pad && py <= r.y + r.height + pad;
}

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export function BlazeCanvas({ value, onChange, isLightTheme = false, className }: BlazeCanvasProps) {
  const initialDoc = useMemo(() => {
    const res = parseCanvasDocument(value);
    return res.ok ? res.doc : createEmptyCanvasDocument();
  }, []);

  const [doc, setDoc] = useState<BlazeCanvasDocument>(initialDoc);
  const docRef = useRef<BlazeCanvasDocument>(initialDoc);
  docRef.current = doc;
  const [tool, setTool] = useState<CanvasTool>('select');
  const [locked, setLocked] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [strokeColor, setStrokeColor] = useState(isLightTheme ? '#18181b' : '#e4e4e7');
  const [fillColor, setFillColor] = useState('transparent');
  const [strokeWidth, setStrokeWidth] = useState(2);

  const [zoom, setZoom] = useState(initialDoc.appState.zoom ?? 1);
  const [pan, setPan] = useState({ x: initialDoc.appState.panX ?? 0, y: initialDoc.appState.panY ?? 0 });
  const [spacePressed, setSpacePressed] = useState(false);

  // Undo / Redo stacks
  const historyRef = useRef<CanvasElement[][]>([initialDoc.elements]);
  const historyIdxRef = useRef<number>(0);

  // Text editing state
  const [editingText, setEditingText] = useState<{
    id: string | null;
    x: number;
    y: number;
    text: string;
    fontSize: number;
    strokeColor: string;
  } | null>(null);

  // Marquee selection rect in world coords
  const [marquee, setMarquee] = useState<{ x: number; y: number; width: number; height: number } | null>(null);

  // Draft element while drawing
  const [draftEl, setDraftEl] = useState<CanvasElement | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);

  // Keep default stroke synced when switching theme if user hasn't picked a custom color
  useEffect(() => {
    setStrokeColor((prev) => {
      if (isLightTheme && prev === '#e4e4e7') return '#18181b';
      if (!isLightTheme && prev === '#18181b') return '#e4e4e7';
      return prev;
    });
  }, [isLightTheme]);

  // Sync external value changes (e.g. edited in JSON mode or reloaded)
  const lastEmittedRef = useRef<string>(value);
  useEffect(() => {
    if (value === lastEmittedRef.current) return;
    const res = parseCanvasDocument(value);
    if (res.ok) {
      setDoc(res.doc);
      if (typeof res.doc.appState.zoom === 'number') setZoom(res.doc.appState.zoom);
      if (typeof res.doc.appState.panX === 'number' && typeof res.doc.appState.panY === 'number') {
        setPan({ x: res.doc.appState.panX, y: res.doc.appState.panY });
      }
      lastEmittedRef.current = value;
    }
  }, [value]);

  const emitDoc = useCallback(
    (nextDoc: BlazeCanvasDocument, pushHistory = false) => {
      docRef.current = nextDoc;
      setDoc(nextDoc);
      if (pushHistory) {
        const sliced = historyRef.current.slice(0, historyIdxRef.current + 1);
        sliced.push(nextDoc.elements);
        historyRef.current = sliced.slice(-60);
        historyIdxRef.current = historyRef.current.length - 1;
      }
      const json = serializeCanvasDocument(nextDoc);
      lastEmittedRef.current = json;
      onChange?.(json);
    },
    [onChange]
  );

  // If brand-new empty .canvas file, initialize valid JSON right away
  useEffect(() => {
    if (value.trim() === '') {
      const json = serializeCanvasDocument(doc);
      lastEmittedRef.current = json;
      onChange?.(json);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateElements = useCallback(
    (updater: (prev: CanvasElement[]) => CanvasElement[], pushHistory = true) => {
      setDoc((prev) => {
        const nextElements = updater(prev.elements);
        const nextDoc: BlazeCanvasDocument = {
          ...prev,
          appState: { ...prev.appState, zoom, panX: pan.x, panY: pan.y },
          elements: nextElements,
        };
        if (pushHistory) {
          const sliced = historyRef.current.slice(0, historyIdxRef.current + 1);
          sliced.push(nextElements);
          historyRef.current = sliced.slice(-60);
          historyIdxRef.current = historyRef.current.length - 1;
        }
        const json = serializeCanvasDocument(nextDoc);
        lastEmittedRef.current = json;
        onChange?.(json);
        return nextDoc;
      });
    },
    [onChange, pan.x, pan.y, zoom]
  );

  const undo = useCallback(() => {
    if (historyIdxRef.current <= 0) return;
    historyIdxRef.current -= 1;
    const prevEls = historyRef.current[historyIdxRef.current] ?? [];
    emitDoc({ ...doc, elements: prevEls }, false);
    setSelectedIds([]);
  }, [doc, emitDoc]);

  const redo = useCallback(() => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    historyIdxRef.current += 1;
    const nextEls = historyRef.current[historyIdxRef.current] ?? [];
    emitDoc({ ...doc, elements: nextEls }, false);
    setSelectedIds([]);
  }, [doc, emitDoc]);

  const deleteSelected = useCallback(() => {
    if (locked || selectedIds.length === 0) return;
    const selSet = new Set(selectedIds);
    updateElements((els) => els.filter((e) => !selSet.has(e.id)), true);
    setSelectedIds([]);
  }, [locked, selectedIds, updateElements]);

  const groupSelected = useCallback(() => {
    if (locked || selectedIds.length < 2) return;
    const gid = `grp_${uid()}`;
    const selSet = new Set(selectedIds);
    updateElements((els) => els.map((e) => (selSet.has(e.id) ? { ...e, groupId: gid } : e)), true);
  }, [locked, selectedIds, updateElements]);

  const ungroupSelected = useCallback(() => {
    if (locked || selectedIds.length === 0) return;
    const selSet = new Set(selectedIds);
    updateElements(
      (els) =>
        els.map((e) => {
          if (!selSet.has(e.id)) return e;
          const { groupId: _g, ...rest } = e;
          return rest;
        }),
      true
    );
  }, [locked, selectedIds, updateElements]);

  const duplicateSelected = useCallback(() => {
    if (locked || selectedIds.length === 0) return;
    const selSet = new Set(selectedIds);
    const groupMap = new Map<string, string>();
    const clones: CanvasElement[] = [];
    for (const el of doc.elements) {
      if (!selSet.has(el.id)) continue;
      let nextGroupId = el.groupId;
      if (nextGroupId) {
        if (!groupMap.has(nextGroupId)) groupMap.set(nextGroupId, `grp_${uid()}`);
        nextGroupId = groupMap.get(nextGroupId);
      }
      clones.push({
        ...el,
        id: uid(),
        x: el.x + 24,
        y: el.y + 24,
        groupId: nextGroupId,
      });
    }
    if (clones.length > 0) {
      updateElements((els) => [...els, ...clones], true);
      setSelectedIds(clones.map((c) => c.id));
    }
  }, [doc.elements, locked, selectedIds, updateElements]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): CanvasPoint => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan.x, pan.y, zoom]
  );

  // Insert uploaded or dropped image
  const insertImageFile = useCallback(
    (file: File, worldPos?: CanvasPoint) => {
      if (locked || !file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = () => {
        const src = typeof reader.result === 'string' ? reader.result : '';
        if (!src) return;
        const img = new window.Image();
        img.onload = () => {
          const maxDim = 360;
          const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const w = Math.max(40, Math.round((img.naturalWidth || 240) * scale));
          const h = Math.max(40, Math.round((img.naturalHeight || 180) * scale));
          const rect = containerRef.current?.getBoundingClientRect();
          const center = worldPos ?? {
            x: ((rect?.width ?? 800) / 2 - pan.x) / zoom - w / 2,
            y: ((rect?.height ?? 600) / 2 - pan.y) / zoom - h / 2,
          };
          const el: CanvasElement = {
            id: uid(),
            type: 'image',
            x: center.x,
            y: center.y,
            width: w,
            height: h,
            strokeColor: 'transparent',
            fillColor: 'transparent',
            strokeWidth: 0,
            src,
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
          };
          updateElements((els) => [...els, el], true);
          setSelectedIds([el.id]);
          setTool('select');
        };
        img.src = src;
      };
      reader.readAsDataURL(file);
    },
    [locked, pan.x, pan.y, updateElements, zoom]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (isInput) return;

      if (e.code === 'Space') {
        setSpacePressed(true);
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        if (e.shiftKey) ungroupSelected();
        else groupSelected();
        return;
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateSelected();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.length > 0) {
          e.preventDefault();
          deleteSelected();
        }
        return;
      }
      if (e.key === 'Escape') {
        setSelectedIds([]);
        setEditingText(null);
        setTool('select');
        return;
      }

      if (!mod && !e.altKey) {
        const keyMap: Record<string, CanvasTool> = {
          '1': 'select',
          '2': 'rect',
          '3': 'diamond',
          '4': 'circle',
          '5': 'arrow',
          '6': 'line',
          '7': 'brush',
          '8': 'text',
          '9': 'image',
          '0': 'eraser',
          h: 'hand',
        };
        const mapped = keyMap[e.key.toLowerCase()];
        if (mapped) {
          if (mapped === 'image') {
            if (!locked) fileInputRef.current?.click();
          } else {
            setTool(mapped);
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [deleteSelected, duplicateSelected, groupSelected, locked, redo, selectedIds.length, undo, ungroupSelected]);

  // Pointer interaction refs
  const interactionRef = useRef<
    | { mode: 'none' }
    | { mode: 'pan'; startX: number; startY: number; origPanX: number; origPanY: number }
    | { mode: 'draw'; startWorld: CanvasPoint; el: CanvasElement }
    | { mode: 'brush'; points: CanvasPoint[]; el: CanvasElement }
    | {
        mode: 'move';
        startWorld: CanvasPoint;
        origPositions: Map<string, { x: number; y: number }>;
        moved: boolean;
      }
    | {
        mode: 'resize';
        handle: ResizeHandle;
        startWorld: CanvasPoint;
        orig: CanvasElement;
        moved: boolean;
      }
    | {
        mode: 'endpoint';
        endpoint: 'start' | 'end';
        anchorWorld: CanvasPoint;
        orig: CanvasElement;
        moved: boolean;
      }
    | { mode: 'marquee'; startWorld: CanvasPoint }
    | { mode: 'erase'; erasedAny: boolean }
  >({ mode: 'none' });

  const commitTextEdit = useCallback(() => {
    if (!editingText) return;
    const trimmed = editingText.text.trimEnd();
    if (editingText.id) {
      if (!trimmed) {
        updateElements((els) => els.filter((e) => e.id !== editingText.id), true);
      } else {
        const lines = trimmed.split('\n');
        const maxLen = Math.max(1, ...lines.map((l) => l.length));
        const w = Math.max(40, maxLen * editingText.fontSize * 0.62);
        const h = Math.max(24, lines.length * editingText.fontSize * 1.35);
        updateElements(
          (els) =>
            els.map((e) => (e.id === editingText.id ? { ...e, text: trimmed, width: w, height: h } : e)),
          true
        );
      }
    } else if (trimmed) {
      const lines = trimmed.split('\n');
      const maxLen = Math.max(1, ...lines.map((l) => l.length));
      const w = Math.max(40, maxLen * editingText.fontSize * 0.62);
      const h = Math.max(24, lines.length * editingText.fontSize * 1.35);
      const el: CanvasElement = {
        id: uid(),
        type: 'text',
        x: editingText.x,
        y: editingText.y,
        width: w,
        height: h,
        strokeColor: editingText.strokeColor,
        fillColor: 'transparent',
        strokeWidth: 1,
        text: trimmed,
        fontSize: editingText.fontSize,
      };
      updateElements((els) => [...els, el], true);
      setSelectedIds([el.id]);
    }
    setEditingText(null);
    setTool('select');
  }, [editingText, updateElements]);

  const findTopElementAt = useCallback(
    (pt: CanvasPoint): CanvasElement | null => {
      for (let i = doc.elements.length - 1; i >= 0; i -= 1) {
        const el = doc.elements[i]!;
        if (pointInRect(pt.x, pt.y, getElementBounds(el), 8)) {
          return el;
        }
      }
      return null;
    },
    [doc.elements]
  );

  const expandSelectionWithGroups = useCallback(
    (ids: string[]): string[] => {
      const groupIds = new Set<string>();
      for (const el of doc.elements) {
        if (ids.includes(el.id) && el.groupId) groupIds.add(el.groupId);
      }
      if (groupIds.size === 0) return ids;
      const expanded = new Set(ids);
      for (const el of doc.elements) {
        if (el.groupId && groupIds.has(el.groupId)) expanded.add(el.id);
      }
      return Array.from(expanded);
    },
    [doc.elements]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (editingText) {
      commitTextEdit();
      return;
    }

    const activeTool: CanvasTool = spacePressed || e.button === 1 ? 'hand' : tool;
    if (activeTool === 'hand') {
      e.currentTarget.setPointerCapture(e.pointerId);
      interactionRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origPanX: pan.x,
        origPanY: pan.y,
      };
      return;
    }

    if (locked || e.button !== 0) return;

    const world = screenToWorld(e.clientX, e.clientY);

    if (activeTool === 'text') {
      setEditingText({
        id: null,
        x: world.x,
        y: world.y,
        text: '',
        fontSize: 18,
        strokeColor,
      });
      requestAnimationFrame(() => textAreaRef.current?.focus());
      return;
    }

    if (activeTool === 'eraser') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const hit = findTopElementAt(world);
      if (hit) {
        updateElements((els) => els.filter((x) => x.id !== hit.id), true);
        interactionRef.current = { mode: 'erase', erasedAny: true };
      } else {
        interactionRef.current = { mode: 'erase', erasedAny: false };
      }
      return;
    }

    if (activeTool === 'select') {
      const hit = findTopElementAt(world);
      if (hit) {
        let nextSel: string[];
        if (e.shiftKey) {
          const exists = selectedIds.includes(hit.id);
          nextSel = exists ? selectedIds.filter((id) => id !== hit.id) : [...selectedIds, hit.id];
          nextSel = expandSelectionWithGroups(nextSel);
        } else if (selectedIds.includes(hit.id)) {
          nextSel = selectedIds;
        } else {
          nextSel = expandSelectionWithGroups([hit.id]);
        }
        setSelectedIds(nextSel);
        const origPositions = new Map<string, { x: number; y: number }>();
        for (const el of doc.elements) {
          if (nextSel.includes(el.id)) origPositions.set(el.id, { x: el.x, y: el.y });
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        interactionRef.current = { mode: 'move', startWorld: world, origPositions, moved: false };
      } else {
        if (!e.shiftKey) setSelectedIds([]);
        e.currentTarget.setPointerCapture(e.pointerId);
        interactionRef.current = { mode: 'marquee', startWorld: world };
        setMarquee({ x: world.x, y: world.y, width: 0, height: 0 });
      }
      return;
    }

    if (activeTool === 'brush') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const el: CanvasElement = {
        id: uid(),
        type: 'brush',
        x: world.x,
        y: world.y,
        width: 2,
        height: 2,
        strokeColor,
        fillColor: 'transparent',
        strokeWidth,
        points: [{ x: 0, y: 0 }],
      };
      setDraftEl(el);
      interactionRef.current = { mode: 'brush', points: [world], el };
      return;
    }

    if (
      activeTool === 'rect' ||
      activeTool === 'diamond' ||
      activeTool === 'circle' ||
      activeTool === 'arrow' ||
      activeTool === 'line'
    ) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const el: CanvasElement = {
        id: uid(),
        type: activeTool as CanvasElementType,
        x: world.x,
        y: world.y,
        width: 1,
        height: 1,
        strokeColor,
        fillColor: activeTool === 'arrow' || activeTool === 'line' ? 'transparent' : fillColor,
        strokeWidth,
      };
      setDraftEl(el);
      interactionRef.current = { mode: 'draw', startWorld: world, el };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = interactionRef.current;
    if (st.mode === 'none') return;

    if (st.mode === 'pan') {
      setPan({
        x: st.origPanX + (e.clientX - st.startX),
        y: st.origPanY + (e.clientY - st.startY),
      });
      return;
    }

    const world = screenToWorld(e.clientX, e.clientY);

    if (st.mode === 'erase') {
      const hit = findTopElementAt(world);
      if (hit) {
        updateElements((els) => els.filter((x) => x.id !== hit.id), true);
        st.erasedAny = true;
      }
      return;
    }

    if (st.mode === 'marquee') {
      setMarquee({
        x: Math.min(st.startWorld.x, world.x),
        y: Math.min(st.startWorld.y, world.y),
        width: Math.abs(world.x - st.startWorld.x),
        height: Math.abs(world.y - st.startWorld.y),
      });
      return;
    }

    if (st.mode === 'move') {
      const dx = world.x - st.startWorld.x;
      const dy = world.y - st.startWorld.y;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) st.moved = true;
      setDoc((prev) => ({
        ...prev,
        elements: prev.elements.map((el) => {
          const orig = st.origPositions.get(el.id);
          return orig ? { ...el, x: orig.x + dx, y: orig.y + dy } : el;
        }),
      }));
      return;
    }

    if (st.mode === 'resize') {
      const dx = world.x - st.startWorld.x;
      const dy = world.y - st.startWorld.y;
      st.moved = true;
      const o = st.orig;
      let x = o.x;
      let y = o.y;
      let width = o.width;
      let height = o.height;

      if (st.handle.includes('e')) width = Math.max(12, o.width + dx);
      if (st.handle.includes('s')) height = Math.max(12, o.height + dy);
      if (st.handle.includes('w')) {
        const nw = Math.max(12, o.width - dx);
        x = o.x + (o.width - nw);
        width = nw;
      }
      if (st.handle.includes('n')) {
        const nh = Math.max(12, o.height - dy);
        y = o.y + (o.height - nh);
        height = nh;
      }

      const scaleX = width / Math.max(1, o.width);
      const scaleY = height / Math.max(1, o.height);

      setDoc((prev) => ({
        ...prev,
        elements: prev.elements.map((el) => {
          if (el.id !== o.id) return el;
          const nextPoints = o.points?.map((p) => ({ x: p.x * scaleX, y: p.y * scaleY }));
          const nextFontSize =
            o.type === 'text'
              ? Math.max(10, Math.round((o.fontSize ?? 18) * scaleY))
              : el.fontSize;
          return {
            ...el,
            x,
            y,
            width,
            height,
            ...(nextPoints ? { points: nextPoints } : {}),
            ...(nextFontSize !== undefined ? { fontSize: nextFontSize } : {}),
          };
        }),
      }));
      return;
    }

    if (st.mode === 'endpoint') {
      st.moved = true;
      const ax = st.anchorWorld.x;
      const ay = st.anchorWorld.y;
      const bx = world.x;
      const by = world.y;
      const isStartMoving = st.endpoint === 'start';
      const x1 = isStartMoving ? bx : ax;
      const y1 = isStartMoving ? by : ay;
      const x2 = isStartMoving ? ax : bx;
      const y2 = isStartMoving ? ay : by;

      setDoc((prev) => ({
        ...prev,
        elements: prev.elements.map((el) =>
          el.id !== st.orig.id
            ? el
            : {
                ...el,
                x: Math.min(x1, x2),
                y: Math.min(y1, y2),
                width: Math.max(1, Math.abs(x2 - x1)),
                height: Math.max(1, Math.abs(y2 - y1)),
                flipX: x2 < x1,
                flipY: y2 < y1,
              }
        ),
      }));
      return;
    }

    if (st.mode === 'brush') {
      st.points.push(world);
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of st.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const nextEl: CanvasElement = {
        ...st.el,
        x: minX,
        y: minY,
        width: Math.max(2, maxX - minX),
        height: Math.max(2, maxY - minY),
        points: st.points.map((p) => ({ x: p.x - minX, y: p.y - minY })),
      };
      st.el = nextEl;
      setDraftEl(nextEl);
      return;
    }

    if (st.mode === 'draw') {
      const dx = world.x - st.startWorld.x;
      const dy = world.y - st.startWorld.y;
      const nextEl: CanvasElement = {
        ...st.el,
        x: Math.min(st.startWorld.x, world.x),
        y: Math.min(st.startWorld.y, world.y),
        width: Math.abs(dx),
        height: Math.abs(dy),
        flipX: dx < 0,
        flipY: dy < 0,
      };
      st.el = nextEl;
      setDraftEl(nextEl);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = interactionRef.current;
    interactionRef.current = { mode: 'none' };
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (st.mode === 'move' || st.mode === 'resize' || st.mode === 'endpoint') {
      if (st.moved) {
        emitDoc(docRef.current, true);
      }
      return;
    }

    if (st.mode === 'marquee') {
      if (marquee && (marquee.width > 4 || marquee.height > 4)) {
        const hits = doc.elements.filter((el) => rectsIntersect(marquee, getElementBounds(el))).map((el) => el.id);
        setSelectedIds(expandSelectionWithGroups(hits));
      }
      setMarquee(null);
      return;
    }

    if (st.mode === 'brush') {
      setDraftEl(null);
      if (st.points.length >= 2) {
        updateElements((els) => [...els, st.el], true);
      }
      return;
    }

    if (st.mode === 'draw') {
      setDraftEl(null);
      if (st.el.width >= 4 || st.el.height >= 4) {
        updateElements((els) => [...els, st.el], true);
        setSelectedIds([st.el.id]);
        setTool('select');
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      const nextZoom = Math.min(4, Math.max(0.2, Number((zoom * factor).toFixed(2))));
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const wx = (cx - pan.x) / zoom;
        const wy = (cy - pan.y) / zoom;
        setPan({ x: cx - wx * nextZoom, y: cy - wy * nextZoom });
      }
      setZoom(nextZoom);
    } else {
      setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
    }
  };

  const selectedElements = useMemo(
    () => doc.elements.filter((el) => selectedIds.includes(el.id)),
    [doc.elements, selectedIds]
  );

  const hasGroupInSelection = useMemo(
    () => selectedElements.some((el) => Boolean(el.groupId)),
    [selectedElements]
  );

  const singleSelected = selectedElements.length === 1 ? selectedElements[0]! : null;

  const startResize = (handle: ResizeHandle, el: CanvasElement, e: React.PointerEvent) => {
    if (locked) return;
    e.stopPropagation();
    containerRef.current?.setPointerCapture(e.pointerId);
    interactionRef.current = {
      mode: 'resize',
      handle,
      startWorld: screenToWorld(e.clientX, e.clientY),
      orig: { ...el, points: el.points ? [...el.points] : undefined },
      moved: false,
    };
  };

  const renderElement = (el: CanvasElement) => {
    const isSelected = selectedIds.includes(el.id);

    switch (el.type) {
      case 'rect':
        return (
          <rect
            key={el.id}
            x={el.x}
            y={el.y}
            width={Math.max(1, el.width)}
            height={Math.max(1, el.height)}
            rx={6}
            fill={el.fillColor || 'transparent'}
            stroke={el.strokeColor}
            strokeWidth={el.strokeWidth}
          />
        );
      case 'circle':
        return (
          <ellipse
            key={el.id}
            cx={el.x + el.width / 2}
            cy={el.y + el.height / 2}
            rx={Math.max(1, el.width / 2)}
            ry={Math.max(1, el.height / 2)}
            fill={el.fillColor || 'transparent'}
            stroke={el.strokeColor}
            strokeWidth={el.strokeWidth}
          />
        );
      case 'diamond': {
        const cx = el.x + el.width / 2;
        const cy = el.y + el.height / 2;
        const pts = `${cx},${el.y} ${el.x + el.width},${cy} ${cx},${el.y + el.height} ${el.x},${cy}`;
        return (
          <polygon
            key={el.id}
            points={pts}
            fill={el.fillColor || 'transparent'}
            stroke={el.strokeColor}
            strokeWidth={el.strokeWidth}
            strokeLinejoin="round"
          />
        );
      }
      case 'line': {
        const x1 = el.flipX ? el.x + el.width : el.x;
        const y1 = el.flipY ? el.y + el.height : el.y;
        const x2 = el.flipX ? el.x : el.x + el.width;
        const y2 = el.flipY ? el.y : el.y + el.height;
        return (
          <line
            key={el.id}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={el.strokeColor}
            strokeWidth={el.strokeWidth}
            strokeLinecap="round"
          />
        );
      }
      case 'arrow': {
        const x1 = el.flipX ? el.x + el.width : el.x;
        const y1 = el.flipY ? el.y + el.height : el.y;
        const x2 = el.flipX ? el.x : el.x + el.width;
        const y2 = el.flipY ? el.y : el.y + el.height;
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const headLen = Math.max(10, el.strokeWidth * 4.5);
        const hx1 = x2 - headLen * Math.cos(angle - Math.PI / 6);
        const hy1 = y2 - headLen * Math.sin(angle - Math.PI / 6);
        const hx2 = x2 - headLen * Math.cos(angle + Math.PI / 6);
        const hy2 = y2 - headLen * Math.sin(angle + Math.PI / 6);
        return (
          <g key={el.id}>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={el.strokeColor}
              strokeWidth={el.strokeWidth}
              strokeLinecap="round"
            />
            <polyline
              points={`${hx1},${hy1} ${x2},${y2} ${hx2},${hy2}`}
              fill="none"
              stroke={el.strokeColor}
              strokeWidth={el.strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        );
      }
      case 'brush': {
        const pts = el.points ?? [];
        if (pts.length === 0) return null;
        const d = pts
          .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${(el.x + p.x).toFixed(1)} ${(el.y + p.y).toFixed(1)}`)
          .join(' ');
        return (
          <path
            key={el.id}
            d={d}
            fill="none"
            stroke={el.strokeColor}
            strokeWidth={el.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      }
      case 'text': {
        if (editingText?.id === el.id) return null;
        const lines = (el.text ?? '').split('\n');
        const fs = el.fontSize ?? 18;
        return (
          <text
            key={el.id}
            x={el.x}
            y={el.y + fs}
            fill={el.strokeColor}
            fontSize={fs}
            fontFamily='"Google Sans", "Google Sans Text", var(--blaze-font-sans, system-ui, sans-serif)'
            style={{ userSelect: 'none' }}
          >
            {lines.map((line, i) => (
              <tspan key={i} x={el.x} dy={i === 0 ? 0 : fs * 1.35}>
                {line || ' '}
              </tspan>
            ))}
          </text>
        );
      }
      case 'image':
        return (
          <image
            key={el.id}
            href={el.src}
            x={el.x}
            y={el.y}
            width={Math.max(1, el.width)}
            height={Math.max(1, el.height)}
            preserveAspectRatio="none"
            style={{ outline: isSelected ? 'none' : undefined }}
          />
        );
    }
  };

  const toolbarItems: Array<{
    id: CanvasTool;
    label: string;
    shortcut?: string;
    icon: React.ReactNode;
  }> = [
    { id: 'hand', label: 'Hand (Pan) - Hold Space', icon: <Hand size={16} /> },
    { id: 'select', label: 'Select (1)', shortcut: '1', icon: <MousePointer size={16} /> },
    { id: 'rect', label: 'Rectangle (2)', shortcut: '2', icon: <Square size={16} /> },
    { id: 'diamond', label: 'Diamond (3)', shortcut: '3', icon: <Diamond size={16} /> },
    { id: 'circle', label: 'Circle (4)', shortcut: '4', icon: <Circle size={16} /> },
    { id: 'arrow', label: 'Arrow (5)', shortcut: '5', icon: <ArrowRight size={16} /> },
    { id: 'line', label: 'Line (6)', shortcut: '6', icon: <Minus size={16} /> },
    { id: 'brush', label: 'Brush (7)', shortcut: '7', icon: <Pencil size={16} /> },
    { id: 'text', label: 'Text (8)', shortcut: '8', icon: <Type size={16} /> },
    { id: 'image', label: 'Insert Image (9)', shortcut: '9', icon: <ImageIcon size={16} /> },
    { id: 'eraser', label: 'Eraser (0)', shortcut: '0', icon: <Eraser size={16} /> },
  ];

  const showStyleBar =
    !locked &&
    (selectedIds.length > 0 || ['rect', 'diamond', 'circle', 'arrow', 'line', 'brush', 'text'].includes(tool));

  return (
    <div
      ref={containerRef}
      className={className}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onDoubleClick={(e) => {
        if (locked) return;
        const hit = findTopElementAt(screenToWorld(e.clientX, e.clientY));
        if (hit && hit.type === 'text') {
          setSelectedIds([]);
          setEditingText({
            id: hit.id,
            x: hit.x,
            y: hit.y,
            text: hit.text ?? '',
            fontSize: hit.fontSize ?? 18,
            strokeColor: hit.strokeColor,
          });
          requestAnimationFrame(() => textAreaRef.current?.focus());
        }
      }}
      onWheel={handleWheel}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('image/')) {
          e.preventDefault();
          insertImageFile(file, screenToWorld(e.clientX, e.clientY));
        }
      }}
      style={{
        flex: 1,
        width: '100%',
        height: '100%',
        position: 'relative',
        overflow: 'hidden',
        background: 'var(--blaze-bg, #09090b)',
        backgroundImage: `radial-gradient(${isLightTheme ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.09)'} 1px, transparent 1px)`,
        backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
        cursor:
          spacePressed || tool === 'hand'
            ? 'grab'
            : tool === 'select'
            ? 'default'
            : tool === 'eraser'
            ? 'cell'
            : tool === 'text'
            ? 'text'
            : 'crosshair',
        userSelect: 'none',
        touchAction: 'none',
        fontFamily: '"Google Sans", "Google Sans Text", var(--blaze-font-sans, system-ui, sans-serif)',
      }}
    >
      {/* Hidden file input for Image tool */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) insertImageFile(f);
          e.target.value = '';
        }}
      />

      {/* World SVG layer */}
      <svg
        width="100%"
        height="100%"
        style={{ position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none' }}
      >
        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {doc.elements.map((el) => renderElement(el))}
          {draftEl && renderElement(draftEl)}

          {/* Selection outlines */}
          {selectedElements.map((el) =>
            selectedElements.length === 1 && (el.type === 'line' || el.type === 'arrow') ? null : (
              <rect
                key={`sel_${el.id}`}
                x={el.x - 4}
                y={el.y - 4}
                width={Math.max(1, el.width) + 8}
                height={Math.max(1, el.height) + 8}
                fill="none"
                stroke="var(--blaze-accent, #6366f1)"
                strokeWidth={1.5 / zoom}
                strokeDasharray={el.groupId ? `${4 / zoom} ${3 / zoom}` : undefined}
              />
            )
          )}

          {/* Marquee selection box */}
          {marquee && (
            <rect
              x={marquee.x}
              y={marquee.y}
              width={marquee.width}
              height={marquee.height}
              fill="color-mix(in srgb, var(--blaze-accent, #6366f1) 12%, transparent)"
              stroke="var(--blaze-accent, #6366f1)"
              strokeWidth={1 / zoom}
            />
          )}
        </g>
      </svg>

      {/* Resize / Endpoint handles for single selected element */}
      {singleSelected && !locked && (singleSelected.type === 'line' || singleSelected.type === 'arrow') && (() => {
        const x1 = singleSelected.flipX ? singleSelected.x + singleSelected.width : singleSelected.x;
        const y1 = singleSelected.flipY ? singleSelected.y + singleSelected.height : singleSelected.y;
        const x2 = singleSelected.flipX ? singleSelected.x : singleSelected.x + singleSelected.width;
        const y2 = singleSelected.flipY ? singleSelected.y : singleSelected.y + singleSelected.height;

        const startEndpointDrag = (endpoint: 'start' | 'end', e: React.PointerEvent) => {
          e.stopPropagation();
          containerRef.current?.setPointerCapture(e.pointerId);
          interactionRef.current = {
            mode: 'endpoint',
            endpoint,
            anchorWorld: endpoint === 'start' ? { x: x2, y: y2 } : { x: x1, y: y1 },
            orig: { ...singleSelected },
            moved: false,
          };
        };

        return (
          <>
            <div
              onPointerDown={(ev) => startEndpointDrag('start', ev)}
              style={{
                position: 'absolute',
                left: pan.x + x1 * zoom - 5,
                top: pan.y + y1 * zoom - 5,
                width: 10,
                height: 10,
                borderRadius: '50%',
                background: 'var(--blaze-accent, #6366f1)',
                border: '1.5px solid var(--blaze-bg, #09090b)',
                cursor: 'crosshair',
                zIndex: 20,
              }}
            />
            <div
              onPointerDown={(ev) => startEndpointDrag('end', ev)}
              style={{
                position: 'absolute',
                left: pan.x + x2 * zoom - 5,
                top: pan.y + y2 * zoom - 5,
                width: 10,
                height: 10,
                borderRadius: '50%',
                background: 'var(--blaze-accent, #6366f1)',
                border: '1.5px solid var(--blaze-bg, #09090b)',
                cursor: 'crosshair',
                zIndex: 20,
              }}
            />
          </>
        );
      })()}

      {singleSelected && !locked && singleSelected.type !== 'line' && singleSelected.type !== 'arrow' && (
        <div
          style={{
            position: 'absolute',
            left: pan.x + singleSelected.x * zoom,
            top: pan.y + singleSelected.y * zoom,
            width: Math.max(1, singleSelected.width) * zoom,
            height: Math.max(1, singleSelected.height) * zoom,
            pointerEvents: 'none',
          }}
        >
          {(
            [
              ['nw', -4, -4, 'nwse-resize'],
              ['n', '50%', -4, 'ns-resize'],
              ['ne', 'calc(100% - 4px)', -4, 'nesw-resize'],
              ['e', 'calc(100% - 4px)', '50%', 'ew-resize'],
              ['se', 'calc(100% - 4px)', 'calc(100% - 4px)', 'nwse-resize'],
              ['s', '50%', 'calc(100% - 4px)', 'ns-resize'],
              ['sw', -4, 'calc(100% - 4px)', 'nesw-resize'],
              ['w', -4, '50%', 'ew-resize'],
            ] as const
          ).map(([handle, left, top, cursor]) => (
            <div
              key={handle}
              onPointerDown={(ev) => startResize(handle, singleSelected, ev)}
              style={{
                position: 'absolute',
                left,
                top,
                transform: left === '50%' ? 'translateX(-50%)' : top === '50%' ? 'translateY(-50%)' : undefined,
                width: 8,
                height: 8,
                borderRadius: 2,
                background: 'var(--blaze-panel, #ffffff)',
                border: '1.5px solid var(--blaze-accent, #6366f1)',
                pointerEvents: 'auto',
                cursor,
              }}
            />
          ))}
        </div>
      )}

      {/* Inline Text Editor (blinking cursor only, no box/placeholder) */}
      {editingText && (
        <textarea
          ref={textAreaRef}
          value={editingText.text}
          onChange={(e) => setEditingText({ ...editingText, text: e.target.value })}
          onBlur={commitTextEdit}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
              e.preventDefault();
              commitTextEdit();
            }
          }}
          style={{
            position: 'absolute',
            left: pan.x + editingText.x * zoom,
            top: pan.y + editingText.y * zoom,
            minWidth: 160,
            minHeight: 32,
            background: 'transparent',
            color: editingText.strokeColor,
            caretColor: editingText.strokeColor,
            fontSize: editingText.fontSize * zoom,
            lineHeight: 1.35,
            fontFamily: '"Google Sans", "Google Sans Text", var(--blaze-font-sans, system-ui, sans-serif)',
            border: 'none',
            outline: 'none',
            padding: 0,
            margin: 0,
            resize: 'none',
            overflow: 'hidden',
            zIndex: 40,
          }}
        />
      )}

      {/* Top Centered Floating Pill Toolbar (matches screenshot) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          top: 14,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 3,
          padding: '4px 6px',
          borderRadius: 6,
          background: isLightTheme ? 'rgba(255, 255, 255, 0.94)' : 'rgba(24, 24, 28, 0.92)',
          backdropFilter: 'blur(12px)',
          border: '1px solid var(--blaze-border, rgba(128,128,128,0.22))',
          boxShadow: '0 6px 24px rgba(0, 0, 0, 0.14)',
          zIndex: 30,
        }}
      >
        <button
          type="button"
          title={locked ? 'Unlock Canvas' : 'Lock Canvas'}
          onClick={() => setLocked((v) => !v)}
          style={toolBtnStyle(locked, isLightTheme)}
        >
          {locked ? <Lock size={15} /> : <Unlock size={15} />}
        </button>

        <div style={{ width: 1, height: 20, background: 'var(--blaze-border, rgba(128,128,128,0.25))', margin: '0 4px' }} />

        {toolbarItems.map((item) => {
          const active = tool === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={item.label}
              disabled={locked && item.id !== 'hand' && item.id !== 'select'}
              onClick={() => {
                if (item.id === 'image') {
                  fileInputRef.current?.click();
                } else {
                  setTool(item.id);
                }
              }}
              style={{
                ...toolBtnStyle(active, isLightTheme),
                opacity: locked && item.id !== 'hand' && item.id !== 'select' ? 0.4 : 1,
              }}
            >
              {item.icon}
              {item.shortcut && (
                <span
                  style={{
                    position: 'absolute',
                    right: 3,
                    bottom: 2,
                    fontSize: 9,
                    lineHeight: 1,
                    fontWeight: 600,
                    opacity: active ? 0.95 : 0.55,
                  }}
                >
                  {item.shortcut}
                </span>
              )}
            </button>
          );
        })}

        <div style={{ width: 1, height: 20, background: 'var(--blaze-border, rgba(128,128,128,0.25))', margin: '0 4px' }} />

        <button
          type="button"
          title="Reset Canvas"
          disabled={locked}
          onClick={() => {
            if (locked) return;
            setSelectedIds([]);
            setEditingText(null);
            setZoom(1);
            setPan({ x: 0, y: 0 });
            emitDoc(createEmptyCanvasDocument(), true);
          }}
          style={{
            ...toolBtnStyle(false, isLightTheme),
            opacity: locked ? 0.4 : 1,
          }}
        >
          <RotateCcw size={15} />
        </button>
      </div>

      {/* Contextual Style & Group Pill (Top-Left) */}
      {showStyleBar && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: 66,
            left: 14,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '5px 10px',
            borderRadius: 6,
            background: isLightTheme ? 'rgba(255, 255, 255, 0.92)' : 'rgba(24, 24, 28, 0.9)',
            backdropFilter: 'blur(12px)',
            border: '1px solid var(--blaze-border, rgba(128,128,128,0.22))',
            boxShadow: '0 6px 20px rgba(0, 0, 0, 0.12)',
            zIndex: 25,
            flexWrap: 'wrap',
          }}
        >
          {/* Stroke color */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
            <span style={{ fontSize: 10.5, color: 'var(--blaze-text-muted)', marginRight: 2 }}>Stroke</span>
            {STROKE_SWATCHES.slice(0, 5).map((c) => (
              <button
                key={c}
                type="button"
                title={c}
                onClick={() => {
                  setStrokeColor(c);
                  if (selectedIds.length > 0) {
                    const sel = new Set(selectedIds);
                    updateElements((els) => els.map((e) => (sel.has(e.id) ? { ...e, strokeColor: c } : e)), true);
                  }
                }}
                style={{
                  width: 15,
                  height: 15,
                  borderRadius: 4,
                  background: c,
                  border: '1px solid var(--blaze-border)',
                  boxShadow:
                    strokeColor === c
                      ? '0 0 0 1.5px var(--blaze-panel), 0 0 0 3px color-mix(in srgb, var(--blaze-text) 38%, transparent)'
                      : 'none',
                  cursor: 'pointer',
                }}
              />
            ))}
            <input
              type="color"
              title="Custom Stroke Color"
              value={strokeColor}
              onChange={(e) => {
                const c = e.target.value;
                setStrokeColor(c);
                if (selectedIds.length > 0) {
                  const sel = new Set(selectedIds);
                  updateElements((els) => els.map((el) => (sel.has(el.id) ? { ...el, strokeColor: c } : el)), true);
                }
              }}
              style={{ width: 18, height: 18, padding: 0, border: 'none', background: 'transparent', cursor: 'pointer' }}
            />
          </div>

          {/* Fill color */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
            <span style={{ fontSize: 10.5, color: 'var(--blaze-text-muted)', marginRight: 2 }}>Fill</span>
            {FILL_SWATCHES.slice(0, 5).map((c) => (
              <button
                key={c}
                type="button"
                title={c === 'transparent' ? 'No Fill' : c}
                onClick={() => {
                  setFillColor(c);
                  if (selectedIds.length > 0) {
                    const sel = new Set(selectedIds);
                    updateElements((els) => els.map((e) => (sel.has(e.id) ? { ...e, fillColor: c } : e)), true);
                  }
                }}
                style={{
                  width: 15,
                  height: 15,
                  borderRadius: 4,
                  background: c === 'transparent' ? 'transparent' : c,
                  border: '1px solid var(--blaze-border)',
                  boxShadow:
                    fillColor === c
                      ? '0 0 0 1.5px var(--blaze-panel), 0 0 0 3px color-mix(in srgb, var(--blaze-text) 38%, transparent)'
                      : 'none',
                  cursor: 'pointer',
                }}
              />
            ))}
          </div>

          {/* Stroke width */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            {[1, 2, 4, 6].map((w) => (
              <button
                key={w}
                type="button"
                title={`Stroke ${w}px`}
                onClick={() => {
                  setStrokeWidth(w);
                  if (selectedIds.length > 0) {
                    const sel = new Set(selectedIds);
                    updateElements((els) => els.map((e) => (sel.has(e.id) ? { ...e, strokeWidth: w } : e)), true);
                  }
                }}
                style={{
                  ...smallActionBtnStyle,
                  background: strokeWidth === w ? 'var(--blaze-selection)' : 'transparent',
                  fontSize: 10.5,
                  width: 22,
                }}
              >
                {w}
              </button>
            ))}
          </div>

          {/* Group / Ungroup / Undo / Redo / Delete */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 2, borderLeft: '1px solid var(--blaze-border)', paddingLeft: 6 }}>
            <button type="button" title="Undo (Ctrl+Z)" onClick={undo} style={smallActionBtnStyle}>
              <Undo2 size={13} />
            </button>
            <button type="button" title="Redo (Ctrl+Shift+Z)" onClick={redo} style={smallActionBtnStyle}>
              <Redo2 size={13} />
            </button>
            {selectedIds.length >= 2 && (
              <button type="button" title="Group Items (Ctrl+G)" onClick={groupSelected} style={smallActionBtnStyle}>
                <Group size={13} />
              </button>
            )}
            {hasGroupInSelection && (
              <button type="button" title="Ungroup Items (Ctrl+Shift+G)" onClick={ungroupSelected} style={smallActionBtnStyle}>
                <Ungroup size={13} />
              </button>
            )}
            {selectedIds.length > 0 && (
              <button type="button" title="Delete Selected (Del)" onClick={deleteSelected} style={smallActionBtnStyle}>
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Bottom-Right Zoom Controls (matching Image Viewer) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="glass-surface"
        style={{
          position: 'absolute',
          bottom: 16,
          right: 16,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 2,
          padding: 3,
          borderRadius: 6,
          border: '1px solid var(--blaze-border)',
          boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
          zIndex: 30,
        }}
      >
        <button
          type="button"
          title="Zoom Out"
          onClick={() => setZoom((z) => Math.max(0.2, Number((z - 0.15).toFixed(2))))}
          style={zoomBtnStyle}
        >
          <ZoomOut size={14} />
        </button>
        <span style={{ fontSize: 11.5, padding: '0 6px', color: 'var(--blaze-text-muted)', minWidth: 42, textAlign: 'center' }}>
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          title="Zoom In"
          onClick={() => setZoom((z) => Math.min(4, Number((z + 0.15).toFixed(2))))}
          style={zoomBtnStyle}
        >
          <ZoomIn size={14} />
        </button>
        <button
          type="button"
          title="Reset Zoom & Pan"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          style={zoomBtnStyle}
        >
          <RotateCcw size={13} />
        </button>
      </div>
    </div>
  );
}

function toolBtnStyle(active: boolean, isLightTheme: boolean): React.CSSProperties {
  return {
    position: 'relative',
    width: 32,
    height: 30,
    borderRadius: 6,
    border: 'none',
    background: active
      ? isLightTheme
        ? 'rgba(99, 102, 241, 0.15)'
        : 'rgba(226, 248, 123, 0.16)'
      : 'transparent',
    color: active ? (isLightTheme ? '#4338ca' : 'var(--blaze-accent, #e2f87b)') : 'var(--blaze-text, #e4e4e7)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    transition: 'background 0.12s ease',
  };
}

const smallActionBtnStyle: React.CSSProperties = {
  width: 24,
  height: 24,
  borderRadius: 6,
  border: 'none',
  background: 'transparent',
  color: 'var(--blaze-text)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};

const zoomBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  color: 'var(--blaze-text)',
  width: 26,
  height: 26,
  borderRadius: 6,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};
