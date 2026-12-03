'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Columns3,
  LayoutList,
  MoreHorizontal,
  Plus,
  Search,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  type BlazeKanbanDocument,
  type KanbanCard,
  type KanbanColumn,
  type KanbanPriority,
  type KanbanViewMode,
  createEmptyKanbanDocument,
  parseKanbanDocument,
  serializeKanbanDocument,
} from './schema';

export interface BlazeKanbanProps {
  /** Initial or controlled serialized JSON string (blaze/kanban format). */
  value: string;
  /** Called in real time whenever the board changes. */
  onChange?: (nextJson: string) => void;
  /** Theme hint for subtle contrast adjustments. */
  isLightTheme?: boolean;
  /** Optional extra control rendered on the right of the header bar (e.g. JSON toggle). */
  headerRightExtra?: React.ReactNode;
  /** Default board title when creating a brand-new .kanban file (e.g. filename). */
  defaultTitle?: string;
  /** Optional className for outer container. */
  className?: string;
}

const PRIORITY_META: Record<KanbanPriority, { label: string; color: string; bg: string }> = {
  low: { label: 'Low', color: '#22c55e', bg: 'rgba(34, 197, 94, 0.12)' },
  medium: { label: 'Medium', color: '#eab308', bg: 'rgba(234, 179, 8, 0.14)' },
  high: { label: 'High', color: '#f97316', bg: 'rgba(249, 115, 22, 0.14)' },
  urgent: { label: 'Urgent', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.14)' },
};

const COLUMN_COLORS = ['#818cf8', '#38bdf8', '#34d399', '#fbbf24', '#f472b6', '#fb7185', '#a78bfa', '#2dd4bf'];

function uid(): string {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

export function BlazeKanban({
  value,
  onChange,
  isLightTheme = false,
  headerRightExtra,
  defaultTitle,
  className,
}: BlazeKanbanProps) {
  const initialDoc = useMemo(() => {
    if (value.trim() === '') {
      return createEmptyKanbanDocument(defaultTitle || 'Board');
    }
    const res = parseKanbanDocument(value);
    return res.ok ? res.doc : createEmptyKanbanDocument(defaultTitle || 'Board');
  }, []);

  const [doc, setDoc] = useState<BlazeKanbanDocument>(initialDoc);
  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<KanbanPriority | 'all'>('all');
  const [dragCardId, setDragCardId] = useState<string | null>(null);
  const [dropColId, setDropColId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [renamingColId, setRenamingColId] = useState<string | null>(null);
  const [newColModal, setNewColModal] = useState<{ title: string; color: string } | null>(null);

  // Modal state for creating/editing a card
  const [modalCard, setModalCard] = useState<{
    isNew: boolean;
    id: string;
    columnId: string;
    title: string;
    description: string;
    priority: KanbanPriority;
    tagsText: string;
    assignee: string;
    dueDate: string;
    createdAt: number;
  } | null>(null);

  const lastEmittedRef = useRefSafe(value);
  useEffect(() => {
    if (value === lastEmittedRef.current) return;
    const res = parseKanbanDocument(value);
    if (res.ok) {
      setDoc(res.doc);
      lastEmittedRef.current = value;
    }
  }, [value]);

  const emit = useCallback(
    (nextDoc: BlazeKanbanDocument) => {
      setDoc(nextDoc);
      const json = serializeKanbanDocument(nextDoc);
      lastEmittedRef.current = json;
      onChange?.(json);
    },
    [onChange]
  );

  // Initialize brand-new empty .kanban file immediately
  useEffect(() => {
    if (value.trim() === '') {
      const json = serializeKanbanDocument(doc);
      lastEmittedRef.current = json;
      onChange?.(json);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const viewMode: KanbanViewMode = doc.viewMode ?? 'board';

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return doc.cards.filter((c) => {
      if (priorityFilter !== 'all' && (c.priority ?? 'medium') !== priorityFilter) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        (c.description?.toLowerCase().includes(q) ?? false) ||
        (c.assignee?.toLowerCase().includes(q) ?? false) ||
        (c.tags?.some((t) => t.toLowerCase().includes(q)) ?? false)
      );
    });
  }, [doc.cards, priorityFilter, searchQuery]);

  const openNewCardModal = (columnId?: string) => {
    const targetCol = columnId ?? doc.columns[0]?.id ?? 'todo';
    setModalCard({
      isNew: true,
      id: uid(),
      columnId: targetCol,
      title: '',
      description: '',
      priority: 'medium',
      tagsText: '',
      assignee: '',
      dueDate: '',
      createdAt: Date.now(),
    });
  };

  const openEditCardModal = (card: KanbanCard) => {
    setModalCard({
      isNew: false,
      id: card.id,
      columnId: card.columnId,
      title: card.title,
      description: card.description ?? '',
      priority: card.priority ?? 'medium',
      tagsText: (card.tags ?? []).join(', '),
      assignee: card.assignee ?? '',
      dueDate: card.dueDate ?? '',
      createdAt: card.createdAt,
    });
  };

  const saveModalCard = () => {
    if (!modalCard || !modalCard.title.trim()) return;
    const tags = modalCard.tagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const card: KanbanCard = {
      id: modalCard.id,
      columnId: modalCard.columnId,
      title: modalCard.title.trim(),
      description: modalCard.description.trim() || undefined,
      priority: modalCard.priority,
      tags: tags.length > 0 ? tags : undefined,
      assignee: modalCard.assignee.trim() || undefined,
      dueDate: modalCard.dueDate.trim() || undefined,
      createdAt: modalCard.createdAt,
    };

    if (modalCard.isNew) {
      emit({ ...doc, cards: [...doc.cards, card] });
    } else {
      emit({ ...doc, cards: doc.cards.map((c) => (c.id === card.id ? card : c)) });
    }
    setModalCard(null);
  };

  const deleteCard = (cardId: string) => {
    emit({ ...doc, cards: doc.cards.filter((c) => c.id !== cardId) });
    if (modalCard?.id === cardId) setModalCard(null);
  };

  const moveCardToColumn = (cardId: string, targetColumnId: string, targetCardId?: string) => {
    const moving = doc.cards.find((c) => c.id === cardId);
    if (!moving) return;

    const remaining = doc.cards.filter((c) => c.id !== cardId);
    const updated: KanbanCard = { ...moving, columnId: targetColumnId };

    if (targetCardId && targetCardId !== cardId) {
      const idx = remaining.findIndex((c) => c.id === targetCardId);
      if (idx >= 0) {
        remaining.splice(idx, 0, updated);
        emit({ ...doc, cards: remaining });
        return;
      }
    }

    remaining.push(updated);
    emit({ ...doc, cards: remaining });
  };

  const addColumn = () => {
    setNewColModal({
      title: `Stage ${doc.columns.length + 1}`,
      color: COLUMN_COLORS[doc.columns.length % COLUMN_COLORS.length]!,
    });
  };

  const confirmAddColumn = () => {
    if (!newColModal || !newColModal.title.trim()) return;
    const newCol: KanbanColumn = {
      id: `col_${uid()}`,
      title: newColModal.title.trim(),
      color: newColModal.color,
    };
    emit({ ...doc, columns: [...doc.columns, newCol] });
    setNewColModal(null);
  };

  const deleteColumn = (colId: string) => {
    if (doc.columns.length <= 1) return;
    emit({
      ...doc,
      columns: doc.columns.filter((c) => c.id !== colId),
      cards: doc.cards.filter((c) => c.columnId !== colId),
    });
  };

  const cardSurface = isLightTheme ? '#ffffff' : 'var(--blaze-panel, #111114)';
  const boardBg = isLightTheme ? '#f6f7f9' : 'var(--blaze-bg, #09090b)';

  return (
    <div
      className={className}
      style={{
        flex: 1,
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: boardBg,
        color: 'var(--blaze-text)',
        fontFamily: '"Google Sans", "Google Sans Text", var(--blaze-font-sans, system-ui, sans-serif)',
        overflow: 'hidden',
      }}
    >
      {/* Top Header Bar (matches screenshot layout & Blaze theme) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          minHeight: 50,
          padding: '12px 20px',
          borderBottom: '1px solid var(--blaze-border)',
          background: cardSurface,
          flexWrap: 'wrap',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, fontWeight: 600 }}>
          {editingTitle ? (
            <input
              autoFocus
              value={doc.title}
              onChange={(e) => emit({ ...doc, title: e.target.value })}
              onBlur={() => setEditingTitle(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') setEditingTitle(false);
              }}
              style={{
                background: 'var(--blaze-bg)',
                color: 'var(--blaze-text)',
                border: '1px solid var(--blaze-accent)',
                borderRadius: 6,
                padding: '2px 8px',
                fontSize: 15,
                fontWeight: 600,
                outline: 'none',
              }}
            />
          ) : (
            <span
              title="Click to rename board"
              onClick={() => setEditingTitle(true)}
              style={{ cursor: 'pointer' }}
            >
              {doc.title}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {/* Search */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 5,
              border: '1px solid var(--blaze-border)',
              background: 'var(--blaze-bg)',
            }}
          >
            <Search size={13} color="var(--blaze-text-muted)" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter tasks..."
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--blaze-text)',
                fontSize: 12,
                width: 120,
                outline: 'none',
              }}
            />
          </div>

          {/* Segmented List View | Board View */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: 2,
              borderRadius: 5,
              border: '1px solid var(--blaze-border)',
              background: 'var(--blaze-bg)',
            }}
          >
            <button
              type="button"
              onClick={() => emit({ ...doc, viewMode: 'list' })}
              style={segmentedBtnStyle(viewMode === 'list')}
            >
              <LayoutList size={13} />
              <span>List View</span>
            </button>
            <button
              type="button"
              onClick={() => emit({ ...doc, viewMode: 'board' })}
              style={segmentedBtnStyle(viewMode === 'board')}
            >
              <Columns3 size={13} />
              <span>Board View</span>
            </button>
          </div>

          {/* Priority Filter */}
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as KanbanPriority | 'all')}
            style={{
              height: 30,
              padding: '0 8px',
              borderRadius: 5,
              border: '1px solid var(--blaze-border)',
              background: 'var(--blaze-bg)',
              color: 'var(--blaze-text)',
              fontSize: 12,
              cursor: 'pointer',
              outline: 'none',
            }}
          >
            <option value="all">All Priorities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>

          <button
            type="button"
            onClick={addColumn}
            style={{
              height: 30,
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
            }}
          >
            <Plus size={13} />
            <span>Column</span>
          </button>
          {headerRightExtra}
        </div>
      </div>

      {/* Main Content */}
      {viewMode === 'board' ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            gap: 16,
            padding: 20,
            overflowX: 'auto',
            overflowY: 'hidden',
            alignItems: 'flex-start',
          }}
        >
          {doc.columns.map((col) => {
            const colCards = filteredCards.filter((c) => c.columnId === col.id);
            const isDropTarget = dropColId === col.id;

            return (
              <div
                key={col.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dropColId !== col.id) setDropColId(col.id);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setDropColId(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropColId(null);
                  if (dragCardId) {
                    moveCardToColumn(dragCardId, col.id);
                    setDragCardId(null);
                  }
                }}
                style={{
                  minWidth: 275,
                  width: 300,
                  maxHeight: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  flexShrink: 0,
                  borderRadius: 6,
                  padding: isDropTarget ? 4 : 0,
                  outline: isDropTarget ? '2px dashed var(--blaze-accent)' : 'none',
                  transition: 'outline 0.1s ease',
                }}
              >
                {/* Column Header Pill (matches screenshot) */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    borderRadius: 6,
                    background: cardSurface,
                    border: '1px solid var(--blaze-border)',
                    boxShadow: isLightTheme ? '0 1px 3px rgba(0,0,0,0.04)' : 'none',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                    <button
                      type="button"
                      title={`Add task to ${col.title}`}
                      onClick={() => openNewCardModal(col.id)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--blaze-text-muted)',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        padding: 2,
                      }}
                    >
                      <Plus size={14} />
                    </button>

                    {renamingColId === col.id ? (
                      <input
                        autoFocus
                        value={col.title}
                        onChange={(e) =>
                          emit({
                            ...doc,
                            columns: doc.columns.map((c) =>
                              c.id === col.id ? { ...c, title: e.target.value } : c
                            ),
                          })
                        }
                        onBlur={() => setRenamingColId(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') setRenamingColId(null);
                        }}
                        style={{
                          background: 'var(--blaze-bg)',
                          color: 'var(--blaze-text)',
                          border: '1px solid var(--blaze-accent)',
                          borderRadius: 4,
                          padding: '1px 6px',
                          fontSize: 12.5,
                          fontWeight: 600,
                          width: '100%',
                          outline: 'none',
                        }}
                      />
                    ) : (
                      <span
                        title="Double-click to rename column"
                        onDoubleClick={() => setRenamingColId(col.id)}
                        style={{
                          fontSize: 12.5,
                          fontWeight: 600,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          cursor: 'text',
                        }}
                      >
                        {col.title}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {doc.columns.length > 1 && (
                      <button
                        type="button"
                        title="Delete Column"
                        onClick={() => deleteColumn(col.id)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#ef4444',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          padding: 2,
                          opacity: 0.9,
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                    <span
                      style={{
                        minWidth: 22,
                        height: 22,
                        padding: '0 6px',
                        borderRadius: 4,
                        background: `${col.color}24`,
                        border: `1px solid ${col.color}55`,
                        color: col.color,
                        fontSize: 11.5,
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {colCards.length}
                    </span>
                  </div>
                </div>

                {/* Cards List */}
                <div
                  style={{
                    flex: 1,
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    paddingBottom: 12,
                  }}
                >
                  {colCards.map((card) => {
                    const prio = PRIORITY_META[card.priority ?? 'medium'];
                    return (
                      <div
                        key={card.id}
                        draggable
                        onDragStart={() => setDragCardId(card.id)}
                        onDragEnd={() => {
                          setDragCardId(null);
                          setDropColId(null);
                        }}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (dragCardId) {
                            moveCardToColumn(dragCardId, col.id, card.id);
                            setDragCardId(null);
                            setDropColId(null);
                          }
                        }}
                        onClick={() => openEditCardModal(card)}
                        style={{
                          padding: 12,
                          borderRadius: 6,
                          background: cardSurface,
                          border: '1px solid var(--blaze-border)',
                          boxShadow: isLightTheme ? '0 1px 4px rgba(0,0,0,0.04)' : 'none',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 9,
                          opacity: dragCardId === card.id ? 0.5 : 1,
                        }}
                      >
                        {/* Card Top Badges */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 600,
                                padding: '2px 7px',
                                borderRadius: 5,
                                color: col.color,
                                background: `${col.color}1a`,
                                border: `1px solid ${col.color}33`,
                              }}
                            >
                              {col.title}
                            </span>
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 600,
                                padding: '2px 7px',
                                borderRadius: 5,
                                color: prio.color,
                                background: prio.bg,
                              }}
                            >
                              {prio.label}
                            </span>
                          </div>
                          <button
                            type="button"
                            title="Edit Task"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditCardModal(card);
                            }}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--blaze-text-muted)',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              padding: 2,
                            }}
                          >
                            <MoreHorizontal size={14} />
                          </button>
                        </div>

                        {/* Title & Description */}
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.35, color: 'var(--blaze-text)' }}>
                            {card.title}
                          </div>
                          {card.description && (
                            <div
                              style={{
                                fontSize: 11.5,
                                color: 'var(--blaze-text-muted)',
                                marginTop: 4,
                                lineHeight: 1.4,
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                              }}
                            >
                              {card.description}
                            </div>
                          )}
                        </div>

                        {/* Tags */}
                        {card.tags && card.tags.length > 0 && (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            {card.tags.slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                style={{
                                  fontSize: 10,
                                  padding: '1px 6px',
                                  borderRadius: 4,
                                  background: 'var(--blaze-bg)',
                                  border: '1px solid var(--blaze-border)',
                                  color: 'var(--blaze-text-muted)',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 3,
                                }}
                              >
                                <Tag size={9} />
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Card Footer */}
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingTop: 6,
                            borderTop: '1px solid var(--blaze-border)',
                            fontSize: 11,
                            color: 'var(--blaze-text-muted)',
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <User size={11} />
                            {card.assignee || 'Unassigned'}
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Calendar size={11} />
                            {card.dueDate || 'No due date'}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {colCards.length === 0 && (
                    <button
                      type="button"
                      onClick={() => openNewCardModal(col.id)}
                      style={{
                        padding: '16px 12px',
                        borderRadius: 6,
                        border: '1px dashed var(--blaze-border)',
                        background: 'transparent',
                        color: 'var(--blaze-text-muted)',
                        fontSize: 12,
                        cursor: 'pointer',
                      }}
                    >
                      + Add task to {col.title}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* List View */
        <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 18 }}>
          {doc.columns.map((col) => {
            const colCards = filteredCards.filter((c) => c.columnId === col.id);
            return (
              <div key={col.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 3,
                      background: col.color,
                    }}
                  />
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{col.title}</span>
                  <span style={{ fontSize: 11.5, color: 'var(--blaze-text-muted)' }}>({colCards.length})</span>
                </div>
                <div
                  style={{
                    borderRadius: 6,
                    border: '1px solid var(--blaze-border)',
                    background: cardSurface,
                    overflow: 'hidden',
                  }}
                >
                  {colCards.length === 0 ? (
                    <div style={{ padding: '12px 14px', fontSize: 12, color: 'var(--blaze-text-muted)' }}>
                      No tasks in {col.title}
                    </div>
                  ) : (
                    colCards.map((card, idx) => {
                      const prio = PRIORITY_META[card.priority ?? 'medium'];
                      return (
                        <div
                          key={card.id}
                          onClick={() => openEditCardModal(card)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 12,
                            padding: '10px 14px',
                            borderTop: idx === 0 ? 'none' : '1px solid var(--blaze-border)',
                            cursor: 'pointer',
                            fontSize: 12.5,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 600,
                                padding: '2px 7px',
                                borderRadius: 5,
                                color: prio.color,
                                background: prio.bg,
                                flexShrink: 0,
                              }}
                            >
                              {prio.label}
                            </span>
                            <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {card.title}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 11.5, color: 'var(--blaze-text-muted)', flexShrink: 0 }}>
                            <span>{card.assignee || 'Unassigned'}</span>
                            <span>{card.dueDate || '-'}</span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Task Create / Edit Modal */}
      {modalCard && (
        <div
          onClick={() => setModalCard(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'transparent',
            backdropFilter: 'blur(2px)',
            WebkitBackdropFilter: 'blur(2px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 460,
              borderRadius: 6,
              background: cardSurface,
              border: '1px solid var(--blaze-border)',
              boxShadow: 'none',
              padding: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>
                {modalCard.isNew ? 'New Task' : 'Edit Task'}
              </span>
              <button
                type="button"
                onClick={() => setModalCard(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--blaze-text-muted)', cursor: 'pointer' }}
              >
                <X size={16} />
              </button>
            </div>

            <input
              autoFocus
              value={modalCard.title}
              onChange={(e) => setModalCard({ ...modalCard, title: e.target.value })}
              placeholder="Task title..."
              style={inputStyle}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) saveModalCard();
              }}
            />

            <textarea
              value={modalCard.description}
              onChange={(e) => setModalCard({ ...modalCard, description: e.target.value })}
              placeholder="Description (optional)..."
              rows={3}
              style={{ ...inputStyle, resize: 'vertical' }}
            />

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label style={labelStyle}>
                <span>Status</span>
                <select
                  value={modalCard.columnId}
                  onChange={(e) => setModalCard({ ...modalCard, columnId: e.target.value })}
                  style={inputStyle}
                >
                  {doc.columns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </label>

              <label style={labelStyle}>
                <span>Priority</span>
                <select
                  value={modalCard.priority}
                  onChange={(e) => setModalCard({ ...modalCard, priority: e.target.value as KanbanPriority })}
                  style={inputStyle}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </label>

              <label style={labelStyle}>
                <span>Assignee</span>
                <input
                  value={modalCard.assignee}
                  onChange={(e) => setModalCard({ ...modalCard, assignee: e.target.value })}
                  placeholder="e.g. Alex"
                  style={inputStyle}
                />
              </label>

              <label style={labelStyle}>
                <span>Due Date</span>
                <input
                  type="date"
                  value={modalCard.dueDate}
                  onChange={(e) => setModalCard({ ...modalCard, dueDate: e.target.value })}
                  style={inputStyle}
                />
              </label>
            </div>

            <label style={labelStyle}>
              <span>Tags (comma-separated)</span>
              <input
                value={modalCard.tagsText}
                onChange={(e) => setModalCard({ ...modalCard, tagsText: e.target.value })}
                placeholder="ui, bug, v1"
                style={inputStyle}
              />
            </label>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
              {!modalCard.isNew ? (
                <button
                  type="button"
                  onClick={() => deleteCard(modalCard.id)}
                  style={{
                    height: 32,
                    padding: '0 12px',
                    borderRadius: 5,
                    border: '1px solid rgba(239, 68, 68, 0.35)',
                    background: 'rgba(239, 68, 68, 0.1)',
                    color: '#ef4444',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Delete
                </button>
              ) : (
                <span />
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setModalCard(null)}
                  style={{
                    height: 32,
                    padding: '0 12px',
                    borderRadius: 5,
                    border: '1px solid var(--blaze-border)',
                    background: 'transparent',
                    color: 'var(--blaze-text)',
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveModalCard}
                  style={{
                    height: 32,
                    padding: '0 14px',
                    borderRadius: 5,
                    border: 'none',
                    background: isLightTheme ? '#18181b' : 'var(--blaze-accent, #e2f87b)',
                    color: isLightTheme ? '#ffffff' : '#09090b',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Save Task
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Column Modal with Color Palette */}
      {newColModal && (
        <div
          onClick={() => setNewColModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'transparent',
            backdropFilter: 'blur(2px)',
            WebkitBackdropFilter: 'blur(2px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 360,
              borderRadius: 6,
              background: cardSurface,
              border: '1px solid var(--blaze-border)',
              boxShadow: 'none',
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>New Column</span>
              <button
                type="button"
                onClick={() => setNewColModal(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--blaze-text-muted)', cursor: 'pointer' }}
              >
                <X size={16} />
              </button>
            </div>

            <label style={labelStyle}>
              <span>Column Name</span>
              <input
                autoFocus
                value={newColModal.title}
                onChange={(e) => setNewColModal({ ...newColModal, title: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') confirmAddColumn();
                  if (e.key === 'Escape') setNewColModal(null);
                }}
                placeholder="e.g. Backlog"
                style={inputStyle}
              />
            </label>

            <div style={labelStyle}>
              <span>Badge Color</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                {COLUMN_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewColModal({ ...newColModal, color: c })}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 4,
                      background: c,
                      border: newColModal.color === c ? '2px solid var(--blaze-text)' : '1px solid var(--blaze-border)',
                      cursor: 'pointer',
                    }}
                  />
                ))}
                <input
                  type="color"
                  value={newColModal.color}
                  onChange={(e) => setNewColModal({ ...newColModal, color: e.target.value })}
                  style={{ width: 24, height: 24, padding: 0, border: 'none', background: 'transparent', cursor: 'pointer' }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                onClick={() => setNewColModal(null)}
                style={{
                  height: 30,
                  padding: '0 12px',
                  borderRadius: 4,
                  border: '1px solid var(--blaze-border)',
                  background: 'transparent',
                  color: 'var(--blaze-text)',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmAddColumn}
                style={{
                  height: 30,
                  padding: '0 14px',
                  borderRadius: 4,
                  border: 'none',
                  background: isLightTheme ? '#18181b' : 'var(--blaze-accent, #e2f87b)',
                  color: isLightTheme ? '#ffffff' : '#09090b',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Create Column
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function useRefSafe<T>(initial: T) {
  return React.useRef<T>(initial);
}

function segmentedBtnStyle(active: boolean): React.CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    padding: '4px 10px',
    borderRadius: 6,
    border: 'none',
    background: active ? 'var(--blaze-selection, rgba(128,128,128,0.16))' : 'transparent',
    color: active ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
    fontSize: 12,
    fontWeight: active ? 600 : 500,
    cursor: 'pointer',
  };
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '7px 10px',
  borderRadius: 5,
  border: '1px solid var(--blaze-border)',
  background: 'var(--blaze-bg)',
  color: 'var(--blaze-text)',
  fontSize: 12.5,
  outline: 'none',
  fontFamily: 'inherit',
};

const labelStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  fontSize: 11.5,
  color: 'var(--blaze-text-muted)',
};
