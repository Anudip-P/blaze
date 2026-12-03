'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Columns2,
  Copy,
  Database,
  FileCode2,
  KeyRound,
  Link2,
  ListTree,
  Network,
  RotateCcw,
  Sparkles,
  Table2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  type BlazeErdDocument,
  type ErdPoint,
  SAMPLE_LOGIN_DBML,
  createEmptyErdDocument,
  parseErdDocument,
  serializeErdDocument,
} from './schema';
import { type DbmlTable, dbmlToPostgresSql, parseDbml } from './dbml';

export type ErdViewMode = 'split' | 'erd' | 'dbml' | 'sql';

export interface BlazeErdEditorProps {
  /** Serialized JSON string (blaze/erd format). */
  value: string;
  /** Called in real time whenever DBML, positions, or view state change. */
  onChange?: (nextJson: string) => void;
  /** Default title when creating a brand-new .erd file (e.g. filename). */
  defaultTitle?: string;
  /** Theme hint for light/dark contrast. */
  isLightTheme?: boolean;
  /** Optional extra control rendered on the right of the header bar (e.g. JSON toggle). */
  headerRightExtra?: React.ReactNode;
  className?: string;
}

const NODE_WIDTH = 264;
const HEADER_HEIGHT = 36;
const ROW_HEIGHT = 26;

function getTableHeight(t: DbmlTable): number {
  const idxHeight = t.indexes.length > 0 ? 22 + t.indexes.length * 20 : 0;
  return HEADER_HEIGHT + Math.max(1, t.columns.length) * ROW_HEIGHT + 8 + idxHeight;
}

function defaultGridPosition(index: number): ErdPoint {
  const cols = 3;
  const col = index % cols;
  const row = Math.floor(index / cols);
  return { x: 40 + col * 320, y: 40 + row * 260 };
}

export function BlazeErdEditor({
  value,
  onChange,
  defaultTitle,
  isLightTheme = false,
  headerRightExtra,
  className,
}: BlazeErdEditorProps) {
  const initialDoc = useMemo(() => {
    if (value.trim() === '') {
      return createEmptyErdDocument(defaultTitle || 'Database Schema');
    }
    const res = parseErdDocument(value);
    return res.ok ? res.doc : createEmptyErdDocument(defaultTitle || 'Database Schema');
  }, []);

  const [doc, setDoc] = useState<BlazeErdDocument>(initialDoc);
  const docRef = useRef(doc);
  docRef.current = doc;

  const [viewMode, setViewMode] = useState<ErdViewMode>('split');
  const [splitPercent, setSplitPercent] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('blaze:erd-split-percent'));
      return !Number.isNaN(v) && v >= 20 && v <= 75 ? v : 38;
    } catch {
      return 38;
    }
  });
  const [resizingSplit, setResizingSplit] = useState(false);
  const [zoom, setZoom] = useState(initialDoc.zoom ?? 1);
  const [pan, setPan] = useState<ErdPoint>({ x: initialDoc.panX ?? 40, y: initialDoc.panY ?? 40 });
  const [focusedTable, setFocusedTable] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  // Custom context menu for DBML selection / right-click
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    selectedText: string;
    tableUnderCursor: string | null;
  } | null>(null);

  // Quick SQL popup when user converts selected DBML syntax via context menu
  const [selectionSqlModal, setSelectionSqlModal] = useState<{
    title: string;
    sql: string;
  } | null>(null);

  const lastEmittedRef = useRef(value);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const dbmlTextareaRef = useRef<HTMLTextAreaElement>(null);
  const dbmlGutterRef = useRef<HTMLDivElement>(null);
  const graphRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (value === lastEmittedRef.current) return;
    const res = parseErdDocument(value);
    if (res.ok) {
      setDoc(res.doc);
      lastEmittedRef.current = value;
    }
  }, [value]);

  const emitDoc = useCallback(
    (nextDoc: BlazeErdDocument) => {
      docRef.current = nextDoc;
      setDoc(nextDoc);
      const json = serializeErdDocument(nextDoc);
      lastEmittedRef.current = json;
      onChange?.(json);
    },
    [onChange]
  );

  // Initialize brand-new empty .erd file immediately
  useEffect(() => {
    if (value.trim() === '') {
      const json = serializeErdDocument(doc);
      lastEmittedRef.current = json;
      onChange?.(json);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const parsed = useMemo(() => parseDbml(doc.dbml), [doc.dbml]);
  const fullSql = useMemo(() => dbmlToPostgresSql(parsed), [parsed]);

  // Compute effective positions: ALWAYS preserve saved doc.positions[table.name]!
  const tablePositions = useMemo(() => {
    const map: Record<string, ErdPoint> = {};
    parsed.tables.forEach((t, idx) => {
      map[t.name] = doc.positions[t.name] ?? defaultGridPosition(idx);
    });
    return map;
  }, [doc.positions, parsed.tables]);

  // Dragging table nodes or panning background
  const dragRef = useRef<
    | { mode: 'none' }
    | { mode: 'pan'; startX: number; startY: number; origPan: ErdPoint }
    | { mode: 'node'; tableName: string; startX: number; startY: number; origPos: ErdPoint; moved: boolean }
  >({ mode: 'none' });

  const handleGraphPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { mode: 'pan', startX: e.clientX, startY: e.clientY, origPan: pan };
  };

  const handleNodePointerDown = (tableName: string, e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    graphRef.current?.setPointerCapture(e.pointerId);
    const origPos = tablePositions[tableName] ?? { x: 40, y: 40 };
    setFocusedTable(tableName);
    dragRef.current = {
      mode: 'node',
      tableName,
      startX: e.clientX,
      startY: e.clientY,
      origPos,
      moved: false,
    };
  };

  const handleGraphPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (st.mode === 'none') return;
    if (st.mode === 'pan') {
      setPan({
        x: st.origPan.x + (e.clientX - st.startX),
        y: st.origPan.y + (e.clientY - st.startY),
      });
      return;
    }
    if (st.mode === 'node') {
      const dx = (e.clientX - st.startX) / zoom;
      const dy = (e.clientY - st.startY) / zoom;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) st.moved = true;
      const nextPos = {
        x: Math.round(st.origPos.x + dx),
        y: Math.round(st.origPos.y + dy),
      };
      setDoc((prev) => {
        const next = {
          ...prev,
          positions: { ...prev.positions, [st.tableName]: nextPos },
        };
        docRef.current = next;
        return next;
      });
    }
  };

  const handleGraphPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    dragRef.current = { mode: 'none' };
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    if (st.mode === 'node' && st.moved) {
      emitDoc(docRef.current);
    } else if (st.mode === 'pan') {
      emitDoc({ ...docRef.current, zoom, panX: pan.x, panY: pan.y });
    }
  };

  const autoArrange = () => {
    const nextPositions: Record<string, ErdPoint> = {};
    parsed.tables.forEach((t, idx) => {
      nextPositions[t.name] = defaultGridPosition(idx);
    });
    emitDoc({ ...doc, positions: nextPositions, zoom: 1, panX: 40, panY: 40 });
    setZoom(1);
    setPan({ x: 40, y: 40 });
  };

  const findTableAtCursor = (text: string, cursorIdx: number): string | null => {
    const before = text.slice(0, cursorIdx);
    const matches = [...before.matchAll(/Table\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/gi)];
    if (matches.length === 0) return null;
    const last = matches[matches.length - 1]!;
    const afterLast = before.slice(last.index ?? 0);
    if (afterLast.includes('}')) return null;
    return last[1] ?? null;
  };

  const handleDbmlContextMenu = (e: React.MouseEvent<HTMLTextAreaElement>) => {
    e.preventDefault();
    const ta = e.currentTarget;
    const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd).trim();
    const tableAtCursor = findTableAtCursor(ta.value, ta.selectionStart);
    setCtxMenu({
      x: e.clientX,
      y: e.clientY,
      selectedText: sel,
      tableUnderCursor: tableAtCursor,
    });
  };

  const handleConvertSelectionToSql = () => {
    if (!ctxMenu) return;
    if (ctxMenu.selectedText) {
      const subParsed = parseDbml(ctxMenu.selectedText);
      if (subParsed.tables.length > 0 || subParsed.enums.length > 0) {
        setSelectionSqlModal({
          title: 'PostgreSQL DDL (Selection)',
          sql: dbmlToPostgresSql(subParsed),
        });
        setCtxMenu(null);
        return;
      }
    }
    if (ctxMenu.tableUnderCursor) {
      setSelectionSqlModal({
        title: `PostgreSQL DDL - ${ctxMenu.tableUnderCursor}`,
        sql: dbmlToPostgresSql(parsed, { tableFilter: [ctxMenu.tableUnderCursor] }),
      });
      setCtxMenu(null);
      return;
    }
    setSelectionSqlModal({
      title: 'PostgreSQL DDL (Full Schema)',
      sql: fullSql,
    });
    setCtxMenu(null);
  };

  const copySql = async (sqlText: string) => {
    try {
      await navigator.clipboard.writeText(sqlText);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 1800);
    } catch {
      // ignore
    }
  };

  const surfaceBg = isLightTheme ? '#ffffff' : 'var(--blaze-panel, #111114)';
  const pageBg = isLightTheme ? '#f6f7f9' : 'var(--blaze-bg, #09090b)';

  return (
    <div
      className={className}
      onClick={() => ctxMenu && setCtxMenu(null)}
      style={{
        flex: 1,
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: pageBg,
        color: 'var(--blaze-text)',
        fontFamily: '"Google Sans", "Google Sans Text", var(--blaze-font-sans, system-ui, sans-serif)',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* Top Header Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          minHeight: 48,
          padding: '10px 18px',
          borderBottom: '1px solid var(--blaze-border)',
          background: surfaceBg,
          flexWrap: 'wrap',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Database size={15} color="var(--blaze-accent)" />
          <span style={{ fontSize: 14, fontWeight: 600 }}>{doc.title}</span>
          <span
            style={{
              fontSize: 11,
              padding: '2px 7px',
              borderRadius: 4,
              background: 'var(--blaze-bg)',
              border: '1px solid var(--blaze-border)',
              color: 'var(--blaze-text-muted)',
            }}
          >
            {parsed.tables.length} tables · {parsed.refs.length} refs
          </span>
        </div>

        {/* Segmented View Toggle */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            padding: 2,
            borderRadius: 6,
            border: '1px solid var(--blaze-border)',
            background: 'var(--blaze-bg)',
          }}
        >
          {(
            [
              ['split', 'Split', <Columns2 key="s" size={13} />],
              ['erd', 'ERD Graph', <Network key="e" size={13} />],
              ['dbml', 'DBML', <FileCode2 key="d" size={13} />],
              ['sql', 'PostgreSQL', <Database key="q" size={13} />],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewMode(id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '4px 10px',
                borderRadius: 4,
                border: 'none',
                background: viewMode === id ? 'var(--blaze-selection)' : 'transparent',
                color: viewMode === id ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
                fontSize: 12,
                fontWeight: viewMode === id ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            title="Auto-arrange table positions"
            onClick={autoArrange}
            style={hdrBtnStyle}
          >
            <Sparkles size={13} />
            <span>Auto Arrange</span>
          </button>
          {headerRightExtra}
        </div>
      </div>

      {/* Main Split / Single Content */}
      <div
        ref={splitContainerRef}
        style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden', userSelect: resizingSplit ? 'none' : undefined }}
      >
        {/* DBML Editor Pane */}
        {(viewMode === 'split' || viewMode === 'dbml') && (
          <div
            style={{
              width: viewMode === 'split' ? `${splitPercent}%` : '100%',
              minWidth: viewMode === 'split' ? 220 : undefined,
              display: 'flex',
              flexDirection: 'column',
              background: surfaceBg,
            }}
          >
            <div
              style={{
                padding: '6px 12px',
                fontSize: 11,
                color: 'var(--blaze-text-muted)',
                borderBottom: '1px solid var(--blaze-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span>DBML Source (Right-click selection for SQL)</span>
              {parsed.errors.length > 0 && (
                <span style={{ color: '#ef4444' }}>{parsed.errors[0]}</span>
              )}
            </div>
            <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden', position: 'relative' }}>
              {/* Line Numbers Gutter */}
              <div
                ref={dbmlGutterRef}
                aria-hidden="true"
                style={{
                  width: 40,
                  padding: '14px 6px',
                  overflow: 'hidden',
                  textAlign: 'right',
                  userSelect: 'none',
                  borderRight: '1px solid var(--blaze-border)',
                  background: isLightTheme ? 'rgba(0,0,0,0.02)' : 'rgba(255,255,255,0.02)',
                  color: 'var(--blaze-text-muted)',
                  fontFamily: 'var(--blaze-font-mono, "Google Sans Code", monospace)',
                  fontSize: 12,
                  lineHeight: '20.8px',
                  flexShrink: 0,
                }}
              >
                {doc.dbml.split(/\r?\n/).map((_, idx) => {
                  const lineNum = idx + 1;
                  const hasErr = parsed.errors.some((e) => e.startsWith(`Line ${lineNum},`));
                  return (
                    <div
                      key={lineNum}
                      style={{
                        color: hasErr ? '#ef4444' : 'var(--blaze-text-muted)',
                        fontWeight: hasErr ? 700 : 400,
                      }}
                    >
                      {lineNum}
                    </div>
                  );
                })}
              </div>

              <textarea
                ref={dbmlTextareaRef}
                value={doc.dbml}
                onChange={(e) => emitDoc({ ...doc, dbml: e.target.value })}
                onScroll={(e) => {
                  if (dbmlGutterRef.current) {
                    dbmlGutterRef.current.scrollTop = e.currentTarget.scrollTop;
                  }
                }}
                onContextMenu={handleDbmlContextMenu}
                placeholder="// Write DBML here, or right-click to insert Sample Login/User Schema..."
                spellCheck={false}
                style={{
                  flex: 1,
                  width: '100%',
                  padding: '14px 14px 14px 12px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--blaze-text)',
                  fontFamily: 'var(--blaze-font-mono, "Google Sans Code", monospace)',
                  fontSize: 13,
                  lineHeight: '20.8px',
                  resize: 'none',
                  outline: 'none',
                  whiteSpace: 'pre',
                  overflow: 'auto',
                }}
              />
            </div>
          </div>
        )}

        {/* Draggable Split Rail */}
        {viewMode === 'split' && (
          <div
            role="separator"
            aria-orientation="vertical"
            title="Drag to resize split"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setResizingSplit(true);
            }}
            onPointerMove={(e) => {
              if (!resizingSplit || !splitContainerRef.current) return;
              const rect = splitContainerRef.current.getBoundingClientRect();
              if (rect.width <= 0) return;
              const rawPct = ((e.clientX - rect.left) / rect.width) * 100;
              const clamped = Math.min(75, Math.max(20, Number(rawPct.toFixed(2))));
              setSplitPercent(clamped);
            }}
            onPointerUp={(e) => {
              if (!resizingSplit) return;
              e.currentTarget.releasePointerCapture(e.pointerId);
              setResizingSplit(false);
              try {
                localStorage.setItem('blaze:erd-split-percent', String(splitPercent));
              } catch {
                // ignore storage errors
              }
            }}
            style={{
              width: 5,
              flexShrink: 0,
              cursor: 'col-resize',
              position: 'relative',
              background: resizingSplit
                ? 'color-mix(in srgb, var(--blaze-accent) 28%, transparent)'
                : 'transparent',
              borderLeft: '1px solid var(--blaze-border)',
              transition: resizingSplit ? 'none' : 'background 0.15s ease',
            }}
          />
        )}

        {/* Interactive ERD Graph */}
        {(viewMode === 'split' || viewMode === 'erd') && (
          <div
            ref={graphRef}
            onPointerDown={handleGraphPointerDown}
            onPointerMove={handleGraphPointerMove}
            onPointerUp={handleGraphPointerUp}
            onWheel={(e) => {
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                const factor = e.deltaY < 0 ? 1.1 : 0.9;
                setZoom((z) => Math.min(2.5, Math.max(0.3, Number((z * factor).toFixed(2)))));
              } else {
                setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
              }
            }}
            style={{
              flex: 1,
              position: 'relative',
              overflow: 'hidden',
              background: pageBg,
              backgroundImage: `radial-gradient(${isLightTheme ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.09)'} 1px, transparent 1px)`,
              backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
              backgroundPosition: `${pan.x}px ${pan.y}px`,
              cursor: 'grab',
              userSelect: 'none',
            }}
          >
            {/* Relationship Edges SVG */}
            <svg
              width="100%"
              height="100%"
              style={{ position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none' }}
            >
              <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                {parsed.refs.map((r, idx) => {
                  const fromTbl = parsed.tables.find((t) => t.name === r.fromTable);
                  const toTbl = parsed.tables.find((t) => t.name === r.toTable);
                  const p1 = tablePositions[r.fromTable];
                  const p2 = tablePositions[r.toTable];
                  if (!fromTbl || !toTbl || !p1 || !p2) return null;

                  const fromRowIdx = Math.max(0, fromTbl.columns.findIndex((c) => c.name === r.fromColumn));
                  const toRowIdx = Math.max(0, toTbl.columns.findIndex((c) => c.name === r.toColumn));

                  const y1 = p1.y + HEADER_HEIGHT + fromRowIdx * ROW_HEIGHT + ROW_HEIGHT / 2 + 4;
                  const y2 = p2.y + HEADER_HEIGHT + toRowIdx * ROW_HEIGHT + ROW_HEIGHT / 2 + 4;

                  const fromLeft = p1.x > p2.x + NODE_WIDTH / 2;
                  const x1 = fromLeft ? p1.x : p1.x + NODE_WIDTH;
                  const x2 = fromLeft ? p2.x + NODE_WIDTH : p2.x;
                  const dx = Math.max(50, Math.abs(x2 - x1) * 0.5);
                  const c1x = fromLeft ? x1 - dx : x1 + dx;
                  const c2x = fromLeft ? x2 + dx : x2 - dx;

                  const isHighlighted = focusedTable === r.fromTable || focusedTable === r.toTable;
                  const stroke = isHighlighted ? 'var(--blaze-accent, #e2f87b)' : 'var(--blaze-text-muted, #71717a)';

                  return (
                    <g key={`${r.fromTable}.${r.fromColumn}->${r.toTable}.${r.toColumn}-${idx}`}>
                      <path
                        d={`M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={isHighlighted ? 2 : 1.4}
                        strokeOpacity={isHighlighted ? 0.95 : 0.55}
                      />
                      <circle cx={x1} cy={y1} r={3.5} fill={stroke} />
                      <circle cx={x2} cy={y2} r={3.5} fill={stroke} />
                    </g>
                  );
                })}
              </g>
            </svg>

            {/* Draggable Table Nodes */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: '0 0',
                pointerEvents: 'none',
              }}
            >
              {parsed.tables.map((tbl) => {
                const pos = tablePositions[tbl.name] ?? { x: 40, y: 40 };
                const isFocused = focusedTable === tbl.name;
                return (
                  <div
                    key={tbl.name}
                    onPointerDown={(e) => handleNodePointerDown(tbl.name, e)}
                    style={{
                      position: 'absolute',
                      left: pos.x,
                      top: pos.y,
                      width: NODE_WIDTH,
                      minHeight: getTableHeight(tbl),
                      borderRadius: 6,
                      background: surfaceBg,
                      border: isFocused
                        ? '1.5px solid var(--blaze-accent)'
                        : '1px solid var(--blaze-border)',
                      boxShadow: isLightTheme
                        ? '0 4px 16px rgba(0, 0, 0, 0.08)'
                        : '0 8px 24px rgba(0, 0, 0, 0.35)',
                      pointerEvents: 'auto',
                      cursor: 'move',
                      overflow: 'hidden',
                    }}
                  >
                    {/* Table Header */}
                    <div
                      style={{
                        height: HEADER_HEIGHT,
                        padding: '0 10px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        background: isLightTheme ? 'rgba(99, 102, 241, 0.08)' : 'rgba(226, 248, 123, 0.08)',
                        borderBottom: '1px solid var(--blaze-border)',
                        fontSize: 12.5,
                        fontWeight: 700,
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Table2 size={13} color="var(--blaze-accent)" />
                        {tbl.name}
                      </span>
                      <span style={{ fontSize: 10.5, color: 'var(--blaze-text-muted)', fontWeight: 500 }}>
                        {tbl.columns.length} cols
                      </span>
                    </div>

                    {/* Columns */}
                    <div style={{ padding: '4px 0' }}>
                      {tbl.columns.map((col) => {
                        const isFk = parsed.refs.some(
                          (r) => r.fromTable === tbl.name && r.fromColumn === col.name
                        );
                        const isIndexed = tbl.indexes.some((ix) => ix.columns.includes(col.name));
                        return (
                          <div
                            key={col.name}
                            style={{
                              height: ROW_HEIGHT,
                              padding: '0 10px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 6,
                              fontSize: 11.5,
                            }}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                              {col.pk ? (
                                <KeyRound size={11} color="#f59e0b" style={{ flexShrink: 0 }} />
                              ) : isFk ? (
                                <Link2 size={11} color="#38bdf8" style={{ flexShrink: 0 }} />
                              ) : (
                                <span style={{ width: 11, flexShrink: 0 }} />
                              )}
                              <span style={{ fontWeight: col.pk ? 600 : 400, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {col.name}
                              </span>
                            </span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                              {isIndexed && (
                                <span
                                  title="Indexed column"
                                  style={{
                                    fontSize: 9,
                                    fontWeight: 700,
                                    padding: '0 4px',
                                    borderRadius: 3,
                                    background: 'rgba(16, 185, 129, 0.16)',
                                    color: '#10b981',
                                  }}
                                >
                                  IDX
                                </span>
                              )}
                              {col.notNull && !col.pk && (
                                <span style={{ fontSize: 9.5, color: 'var(--blaze-text-muted)' }}>NN</span>
                              )}
                              {col.unique && !col.pk && (
                                <span style={{ fontSize: 9.5, color: '#a855f7' }}>UQ</span>
                              )}
                              <span style={{ fontSize: 10.5, color: 'var(--blaze-text-muted)', fontFamily: 'var(--blaze-font-mono, monospace)' }}>
                                {col.type}
                              </span>
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {tbl.indexes.length > 0 && (
                      <div
                        style={{
                          borderTop: '1px solid var(--blaze-border)',
                          padding: '5px 10px 6px',
                          background: isLightTheme ? 'rgba(0,0,0,0.02)' : 'rgba(255,255,255,0.02)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3,
                        }}
                      >
                        <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.05em', color: 'var(--blaze-text-muted)' }}>
                          INDEXES
                        </div>
                        {tbl.indexes.map((ix, i) => (
                          <div
                            key={i}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 6,
                              fontSize: 10.5,
                              color: 'var(--blaze-text)',
                            }}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                              <ListTree size={10} color="#10b981" style={{ flexShrink: 0 }} />
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                ({ix.columns.join(', ')})
                              </span>
                            </span>
                            <span style={{ fontSize: 9.5, color: ix.unique ? '#a855f7' : '#10b981', flexShrink: 0 }}>
                              {ix.unique ? 'UNIQUE' : ix.type ? ix.type.toUpperCase() : 'INDEX'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Bottom-Right Zoom Pill */}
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
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
                zIndex: 25,
              }}
            >
              <button
                type="button"
                title="Zoom Out"
                onClick={() => setZoom((z) => Math.max(0.3, Number((z - 0.15).toFixed(2))))}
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
                onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.15).toFixed(2))))}
                style={zoomBtnStyle}
              >
                <ZoomIn size={14} />
              </button>
              <button
                type="button"
                title="Reset View"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 40, y: 40 });
                }}
                style={zoomBtnStyle}
              >
                <RotateCcw size={13} />
              </button>
            </div>
          </div>
        )}

        {/* Full PostgreSQL DDL View */}
        {viewMode === 'sql' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: surfaceBg }}>
            <div
              style={{
                padding: '8px 16px',
                borderBottom: '1px solid var(--blaze-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 12,
                color: 'var(--blaze-text-muted)',
              }}
            >
              <span>Generated PostgreSQL DDL</span>
              <button type="button" onClick={() => void copySql(fullSql)} style={hdrBtnStyle}>
                {copiedSql ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedSql ? 'Copied' : 'Copy SQL'}</span>
              </button>
            </div>
            <pre
              style={{
                flex: 1,
                margin: 0,
                padding: 18,
                overflow: 'auto',
                fontFamily: 'var(--blaze-font-mono, "Google Sans Code", monospace)',
                fontSize: 13,
                lineHeight: 1.6,
                color: 'var(--blaze-text)',
                userSelect: 'text',
                WebkitUserSelect: 'text',
                cursor: 'text',
              }}
            >
              {fullSql}
            </pre>
          </div>
        )}
      </div>

      {/* Custom DBML Context Menu */}
      {ctxMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: Math.min(ctxMenu.y, window.innerHeight - 190),
            left: Math.min(ctxMenu.x, window.innerWidth - 240),
            minWidth: 225,
            borderRadius: 6,
            background: isLightTheme ? '#ffffff' : 'var(--blaze-panel, #18181b)',
            border: '1px solid var(--blaze-border)',
            boxShadow: '0 14px 36px rgba(0, 0, 0, 0.3)',
            padding: 4,
            zIndex: 130,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          <button type="button" onClick={handleConvertSelectionToSql} style={ctxItemStyle}>
            <Database size={13} color="var(--blaze-accent)" />
            <span>
              {ctxMenu.selectedText
                ? 'Convert Selection to PostgreSQL'
                : ctxMenu.tableUnderCursor
                ? `Generate SQL for "${ctxMenu.tableUnderCursor}"`
                : 'Generate Full PostgreSQL'}
            </span>
          </button>

          {ctxMenu.tableUnderCursor && (
            <button
              type="button"
              onClick={() => {
                const name = ctxMenu.tableUnderCursor!;
                setFocusedTable(name);
                const pos = tablePositions[name];
                if (pos && graphRef.current) {
                  const rect = graphRef.current.getBoundingClientRect();
                  setPan({
                    x: rect.width / 2 - (pos.x + NODE_WIDTH / 2) * zoom,
                    y: rect.height / 2 - pos.y * zoom - 40,
                  });
                }
                setCtxMenu(null);
              }}
              style={ctxItemStyle}
            >
              <Table2 size={13} />
              <span>Focus &ldquo;{ctxMenu.tableUnderCursor}&rdquo; on Graph</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const snippet = `\nTable new_table {\n  id uuid [pk]\n  name text [not null]\n  created_at timestamptz [not null]\n\n  indexes {\n    name [name: 'idx_new_table_name']\n  }\n}\n`;
              emitDoc({ ...doc, dbml: doc.dbml + snippet });
              setCtxMenu(null);
            }}
            style={ctxItemStyle}
          >
            <Code2 size={13} />
            <span>Insert Table + Index Template</span>
          </button>

          <button
            type="button"
            onClick={() => {
              emitDoc({
                ...doc,
                dbml: doc.dbml.trim() ? `${doc.dbml.trimEnd()}\n\n${SAMPLE_LOGIN_DBML}` : SAMPLE_LOGIN_DBML,
              });
              setCtxMenu(null);
            }}
            style={ctxItemStyle}
          >
            <Sparkles size={13} color="var(--blaze-accent)" />
            <span>Insert Sample (Login / Users)</span>
          </button>
        </div>
      )}

      {/* Selection SQL Modal */}
      {selectionSqlModal && (
        <div
          onClick={() => setSelectionSqlModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'transparent',
            backdropFilter: 'blur(2px)',
            WebkitBackdropFilter: 'blur(2px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 140,
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 620,
              maxHeight: '75vh',
              borderRadius: 6,
              background: surfaceBg,
              border: '1px solid var(--blaze-border)',
              boxShadow: 'none',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '10px 14px',
                borderBottom: '1px solid var(--blaze-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 600 }}>{selectionSqlModal.title}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => void copySql(selectionSqlModal.sql)}
                  style={hdrBtnStyle}
                >
                  {copiedSql ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedSql ? 'Copied' : 'Copy SQL'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectionSqlModal(null)}
                  style={{ background: 'transparent', border: 'none', color: 'var(--blaze-text-muted)', cursor: 'pointer' }}
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <pre
              style={{
                flex: 1,
                margin: 0,
                padding: 16,
                overflow: 'auto',
                fontFamily: 'var(--blaze-font-mono, "Google Sans Code", monospace)',
                fontSize: 12.5,
                lineHeight: 1.55,
                userSelect: 'text',
                WebkitUserSelect: 'text',
                cursor: 'text',
              }}
            >
              {selectionSqlModal.sql}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

const hdrBtnStyle: React.CSSProperties = {
  height: 28,
  padding: '0 10px',
  borderRadius: 5,
  border: '1px solid var(--blaze-border)',
  background: 'transparent',
  color: 'var(--blaze-text)',
  fontSize: 12,
  fontWeight: 500,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  cursor: 'pointer',
};

const zoomBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  color: 'var(--blaze-text)',
  width: 26,
  height: 26,
  borderRadius: 4,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};

const ctxItemStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  width: '100%',
  padding: '7px 10px',
  borderRadius: 4,
  border: 'none',
  background: 'transparent',
  color: 'var(--blaze-text)',
  fontSize: 12,
  textAlign: 'left',
  cursor: 'pointer',
};
