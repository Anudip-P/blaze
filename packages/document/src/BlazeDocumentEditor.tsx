'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  Bold,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Code,
  Code2,
  Copy,
  Download,
  FileDown,
  FileText,
  Film,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Paperclip,
  Plus,
  Quote,
  Redo2,
  RotateCcw,
  Strikethrough,
  Table as TableIcon,
  Trash2,
  Type,
  Underline,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  type BlazeDocument,
  type DocumentBlock,
  type DocumentBlockType,
  createEmptyDocument,
  parseDocumentFile,
  serializeDocumentFile,
  uid,
} from './schema';
import { documentToMarkdownBundle, type ExportedAsset } from './exporters';

export interface BlazeDocumentEditorProps {
  /** Initial or controlled serialized JSON string (blaze/document format). */
  value: string;
  /** Called in real time whenever the document changes. */
  onChange?: (nextJson: string) => void;
  /** Optional hook to export Markdown + assets to disk; if omitted, triggers browser download. */
  onExportMarkdown?: (markdown: string, assets: ExportedAsset[]) => void | Promise<void>;
  /** Modular feature subset: optionally restrict which block types are enabled. */
  enabledBlocks?: DocumentBlockType[];
  /** Theme hint for light/dark contrast. */
  isLightTheme?: boolean;
  /** Optional extra control rendered on the right of the top bar (e.g. JSON toggle). */
  headerRightExtra?: React.ReactNode;
  /** Optional className for outer container. */
  className?: string;
}

interface SlashCommandItem {
  type: DocumentBlockType;
  category: 'Headings' | 'Basic blocks' | 'Media & Data';
  label: string;
  description: string;
  shortcut?: string;
  icon: React.ReactNode;
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  { type: 'h1', category: 'Headings', label: 'Heading 1', description: 'Top-level heading', shortcut: 'Ctrl+Alt-1', icon: <Heading1 size={15} /> },
  { type: 'h2', category: 'Headings', label: 'Heading 2', description: 'Key section heading', shortcut: 'Ctrl+Alt-2', icon: <Heading2 size={15} /> },
  { type: 'h3', category: 'Headings', label: 'Heading 3', description: 'Subsection heading', shortcut: 'Ctrl+Alt-3', icon: <Heading3 size={15} /> },
  { type: 'quote', category: 'Basic blocks', label: 'Quote', description: 'Quote or callout excerpt', icon: <Quote size={15} /> },
  { type: 'toggle_list', category: 'Basic blocks', label: 'Toggle List', description: 'Collapsible section', shortcut: 'Ctrl+Shift-6', icon: <ChevronRight size={15} /> },
  { type: 'numbered_list', category: 'Basic blocks', label: 'Numbered List', description: 'Ordered list items', shortcut: 'Ctrl+Shift-7', icon: <ListOrdered size={15} /> },
  { type: 'bullet_list', category: 'Basic blocks', label: 'Bullet List', description: 'Unordered list items', shortcut: 'Ctrl+Shift-8', icon: <List size={15} /> },
  { type: 'check_list', category: 'Basic blocks', label: 'Check List', description: 'List with checkboxes', shortcut: 'Ctrl+Shift-9', icon: <CheckSquare size={15} /> },
  { type: 'paragraph', category: 'Basic blocks', label: 'Paragraph', description: 'Plain body text', shortcut: 'Ctrl+Alt-0', icon: <Type size={15} /> },
  { type: 'code', category: 'Basic blocks', label: 'Code Block', description: 'Monospace code snippet', shortcut: 'Ctrl+Alt-C', icon: <Code2 size={15} /> },
  { type: 'divider', category: 'Basic blocks', label: 'Divider', description: 'Horizontal separator', icon: <Minus size={15} /> },
  { type: 'table', category: 'Media & Data', label: 'Table', description: 'Editable data grid', icon: <TableIcon size={15} /> },
  { type: 'image', category: 'Media & Data', label: 'Image', description: 'Upload & embed image (base64)', icon: <ImageIcon size={15} /> },
  { type: 'video', category: 'Media & Data', label: 'Video', description: 'Upload & play video (base64)', icon: <Film size={15} /> },
  { type: 'file', category: 'Media & Data', label: 'File Attachment', description: 'Embed any file (base64)', icon: <Paperclip size={15} /> },
];

function createDefaultBlock(type: DocumentBlockType): DocumentBlock {
  switch (type) {
    case 'bullet_list':
    case 'numbered_list':
      return { id: uid(), type, items: [{ id: uid(), html: '' }] };
    case 'check_list':
      return { id: uid(), type, items: [{ id: uid(), html: '', checked: false }] };
    case 'toggle_list':
      return { id: uid(), type, html: 'Toggle section', childrenHtml: '', open: true };
    case 'code':
      return { id: uid(), type, code: '', language: 'typescript' };
    case 'table':
      return {
        id: uid(),
        type,
        rows: [
          ['Column 1', 'Column 2', 'Column 3'],
          ['', '', ''],
        ],
      };
    case 'divider':
      return { id: uid(), type };
    default:
      return { id: uid(), type, html: '' };
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function BlazeDocumentEditor({
  value,
  onChange,
  onExportMarkdown,
  enabledBlocks,
  isLightTheme = false,
  headerRightExtra,
  className,
}: BlazeDocumentEditorProps) {
  const initialDoc = useMemo(() => {
    const res = parseDocumentFile(value);
    return res.ok ? res.doc : createEmptyDocument();
  }, []);

  const [doc, setDoc] = useState<BlazeDocument>(initialDoc);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(
    initialDoc.blocks[initialDoc.blocks.length - 1]?.id ?? null
  );
  const [hoveredBlockId, setHoveredBlockId] = useState<string | null>(null);
  const blocksContainerRef = useRef<HTMLDivElement>(null);
  const [slashMenu, setSlashMenu] = useState<{
    blockId: string;
    filter: string;
    selectedIndex: number;
    top: number;
    left: number;
  } | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [dragBlockId, setDragBlockId] = useState<string | null>(null);
  const [dragOverBlockId, setDragOverBlockId] = useState<string | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [bubbleMenu, setBubbleMenu] = useState<{ top: number; left: number } | null>(null);
  const [linkPopover, setLinkPopover] = useState<{ top: number; left: number; url: string; range: Range | null } | null>(null);

  const historyRef = useRef<BlazeDocument[]>([initialDoc]);
  const historyIdxRef = useRef(0);
  const lastEmittedRef = useRef(value);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingUploadRef = useRef<{ blockId: string; kind: 'image' | 'video' | 'file' } | null>(null);
  const slashMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!slashMenu) return;
    requestAnimationFrame(() => {
      const el = slashMenuRef.current?.querySelector<HTMLElement>('[data-slash-active="true"]');
      el?.scrollIntoView({ block: 'nearest' });
    });
  }, [slashMenu?.selectedIndex, slashMenu?.filter]);

  useEffect(() => {
    const onSelChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.toString().trim() || !blocksContainerRef.current) {
        setBubbleMenu(null);
        return;
      }
      const anchorNode = sel.anchorNode;
      if (!anchorNode || !blocksContainerRef.current.contains(anchorNode)) {
        setBubbleMenu(null);
        return;
      }
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if (rect.width > 0) {
        setBubbleMenu({
          top: Math.max(10, rect.top - 42),
          left: Math.max(16, Math.min(window.innerWidth - 260, rect.left + rect.width / 2 - 110)),
        });
      }
    };
    document.addEventListener('selectionchange', onSelChange);
    return () => document.removeEventListener('selectionchange', onSelChange);
  }, []);

  const availableCommands = useMemo(() => {
    if (!enabledBlocks) return SLASH_COMMANDS;
    const allowed = new Set(enabledBlocks);
    return SLASH_COMMANDS.filter((c) => allowed.has(c.type));
  }, [enabledBlocks]);

  const filteredSlashCommands = useMemo(() => {
    if (!slashMenu) return [];
    const q = slashMenu.filter.trim().toLowerCase();
    if (!q) return availableCommands;
    return availableCommands.filter(
      (c) => c.label.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)
    );
  }, [availableCommands, slashMenu]);

  useEffect(() => {
    if (value === lastEmittedRef.current) return;
    const res = parseDocumentFile(value);
    if (res.ok) {
      setDoc(res.doc);
      lastEmittedRef.current = value;
    }
  }, [value]);

  const emitDoc = useCallback(
    (nextDoc: BlazeDocument, pushHistory = true) => {
      setDoc(nextDoc);
      if (pushHistory) {
        const sliced = historyRef.current.slice(0, historyIdxRef.current + 1);
        sliced.push(nextDoc);
        historyRef.current = sliced.slice(-50);
        historyIdxRef.current = historyRef.current.length - 1;
      }
      const json = serializeDocumentFile(nextDoc);
      lastEmittedRef.current = json;
      onChange?.(json);
    },
    [onChange]
  );

  // Initialize empty .document file immediately and autofocus default block
  useEffect(() => {
    if (value.trim() === '') {
      const json = serializeDocumentFile(doc);
      lastEmittedRef.current = json;
      onChange?.(json);
    }
    const first = doc.blocks[0];
    if (first && (value.trim() === '' || (doc.blocks.length === 1 && first.type === 'paragraph' && !(first.html ?? '').trim()))) {
      setActiveBlockId(first.id);
      setTimeout(() => {
        const wrapper = blocksContainerRef.current?.querySelector(`[data-block-id="${first.id}"]`);
        const editable = wrapper?.querySelector<HTMLElement>('[contenteditable="true"], textarea, input:not([type="checkbox"])');
        editable?.focus();
      }, 30);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const undo = useCallback(() => {
    if (historyIdxRef.current <= 0) return;
    historyIdxRef.current -= 1;
    const prev = historyRef.current[historyIdxRef.current]!;
    emitDoc(prev, false);
  }, [emitDoc]);

  const redo = useCallback(() => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    historyIdxRef.current += 1;
    const next = historyRef.current[historyIdxRef.current]!;
    emitDoc(next, false);
  }, [emitDoc]);

  const updateBlock = useCallback(
    (blockId: string, patch: Partial<DocumentBlock>) => {
      emitDoc({
        ...doc,
        blocks: doc.blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b)),
      });
    },
    [doc, emitDoc]
  );

  const focusBlockById = useCallback((id: string, caret: 'start' | 'end' = 'start') => {
    requestAnimationFrame(() => {
      const wrapper = blocksContainerRef.current?.querySelector(`[data-block-id="${id}"]`);
      if (!wrapper) return;
      const editable = wrapper.querySelector<HTMLElement>('[contenteditable="true"], textarea, input:not([type="checkbox"])');
      if (!editable) return;
      editable.focus();
      if (editable.isContentEditable) {
        const sel = window.getSelection();
        if (sel) {
          const range = document.createRange();
          range.selectNodeContents(editable);
          range.collapse(caret === 'start');
          sel.removeAllRanges();
          sel.addRange(range);
        }
      } else if (editable instanceof HTMLTextAreaElement || editable instanceof HTMLInputElement) {
        const pos = caret === 'start' ? 0 : editable.value.length;
        editable.setSelectionRange(pos, pos);
      }
    });
  }, []);

  const insertBlockAfter = useCallback(
    (afterId: string, type: DocumentBlockType = 'paragraph') => {
      const next = createDefaultBlock(type);
      const idx = doc.blocks.findIndex((b) => b.id === afterId);
      const blocks = [...doc.blocks];
      blocks.splice(idx >= 0 ? idx + 1 : blocks.length, 0, next);
      emitDoc({ ...doc, blocks });
      setActiveBlockId(next.id);
      focusBlockById(next.id, 'start');
      return next;
    },
    [doc, emitDoc, focusBlockById]
  );

  const deleteBlock = useCallback(
    (blockId: string, direction: 'prev' | 'next' = 'prev') => {
      if (doc.blocks.length <= 1) {
        emitDoc({ ...doc, blocks: [{ id: blockId, type: 'paragraph', html: '' }] });
        focusBlockById(blockId, 'start');
        return;
      }
      const idx = doc.blocks.findIndex((b) => b.id === blockId);
      const blocks = doc.blocks.filter((b) => b.id !== blockId);
      emitDoc({ ...doc, blocks });
      if (direction === 'next' && idx < blocks.length) {
        const nextBlock = blocks[idx];
        if (nextBlock) {
          setActiveBlockId(nextBlock.id);
          focusBlockById(nextBlock.id, 'start');
          return;
        }
      }
      const prev = blocks[Math.max(0, idx - 1)];
      if (prev) {
        setActiveBlockId(prev.id);
        focusBlockById(prev.id, 'end');
      }
    },
    [doc, emitDoc, focusBlockById]
  );

  const reorderBlocks = useCallback(
    (fromId: string, toId: string) => {
      if (fromId === toId) return;
      const fromIdx = doc.blocks.findIndex((b) => b.id === fromId);
      const toIdx = doc.blocks.findIndex((b) => b.id === toId);
      if (fromIdx < 0 || toIdx < 0) return;
      const nextBlocks = [...doc.blocks];
      const [moved] = nextBlocks.splice(fromIdx, 1);
      if (!moved) return;
      nextBlocks.splice(toIdx, 0, moved);
      emitDoc({ ...doc, blocks: nextBlocks });
      setActiveBlockId(moved.id);
    },
    [doc, emitDoc]
  );

  const moveBlockBy = useCallback(
    (blockId: string, delta: -1 | 1) => {
      const idx = doc.blocks.findIndex((b) => b.id === blockId);
      const targetIdx = idx + delta;
      if (idx < 0 || targetIdx < 0 || targetIdx >= doc.blocks.length) return;
      const nextBlocks = [...doc.blocks];
      const [moved] = nextBlocks.splice(idx, 1);
      if (!moved) return;
      nextBlocks.splice(targetIdx, 0, moved);
      emitDoc({ ...doc, blocks: nextBlocks });
      setActiveBlockId(moved.id);
      focusBlockById(moved.id, 'start');
    },
    [doc, emitDoc, focusBlockById]
  );

  const duplicateBlock = useCallback(
    (blockId: string) => {
      const idx = doc.blocks.findIndex((b) => b.id === blockId);
      if (idx < 0) return;
      const orig = doc.blocks[idx]!;
      const copy: DocumentBlock = {
        ...JSON.parse(JSON.stringify(orig)),
        id: uid(),
      };
      const nextBlocks = [...doc.blocks];
      nextBlocks.splice(idx + 1, 0, copy);
      emitDoc({ ...doc, blocks: nextBlocks });
      setActiveBlockId(copy.id);
      focusBlockById(copy.id, 'start');
    },
    [doc, emitDoc, focusBlockById]
  );

  const focusSiblingBlock = useCallback(
    (blockId: string, dir: 'prev' | 'next') => {
      const idx = doc.blocks.findIndex((b) => b.id === blockId);
      if (idx < 0) return;
      const target = dir === 'prev' ? doc.blocks[idx - 1] : doc.blocks[idx + 1];
      if (!target) return;
      setActiveBlockId(target.id);
      focusBlockById(target.id, dir === 'prev' ? 'end' : 'start');
    },
    [doc.blocks, focusBlockById]
  );

  const triggerMediaUpload = useCallback((blockId: string, kind: 'image' | 'video' | 'file') => {
    pendingUploadRef.current = { blockId, kind };
    if (fileInputRef.current) {
      fileInputRef.current.accept =
        kind === 'image' ? 'image/*' : kind === 'video' ? 'video/*' : '*/*';
      fileInputRef.current.click();
    }
  }, []);

  const handleFileSelected = useCallback(
    (file: File, targetBlockId?: string) => {
      const kind: 'image' | 'video' | 'file' = file.type.startsWith('image/')
        ? 'image'
        : file.type.startsWith('video/')
        ? 'video'
        : 'file';

      const reader = new FileReader();
      reader.onload = () => {
        const src = typeof reader.result === 'string' ? reader.result : '';
        if (!src) return;
        const bId = targetBlockId ?? pendingUploadRef.current?.blockId;
        const resolvedId = bId ?? uid();
        const newBlock: DocumentBlock = {
          id: resolvedId,
          type: kind,
          src,
          name: file.name,
          size: file.size,
          mimeType: file.type || 'application/octet-stream',
          caption: '',
        };
        const nextPara = createDefaultBlock('paragraph');
        if (bId && doc.blocks.some((b) => b.id === bId)) {
          const idx = doc.blocks.findIndex((b) => b.id === bId);
          const nextBlocks = doc.blocks.map((b) => (b.id === bId ? newBlock : b));
          const after = nextBlocks[idx + 1];
          const shouldAddPara = !after || after.type !== 'paragraph' || Boolean((after.html ?? '').trim());
          if (shouldAddPara) {
            nextBlocks.splice(idx + 1, 0, nextPara);
          }
          emitDoc({ ...doc, blocks: nextBlocks });
          const focusId = shouldAddPara ? nextPara.id : after!.id;
          setActiveBlockId(focusId);
          focusBlockById(focusId, 'start');
        } else {
          emitDoc({
            ...doc,
            blocks: [...doc.blocks, newBlock, nextPara],
          });
          setActiveBlockId(nextPara.id);
          focusBlockById(nextPara.id, 'start');
        }
        pendingUploadRef.current = null;
      };
      reader.readAsDataURL(file);
    },
    [doc, emitDoc, focusBlockById]
  );

  const applySlashCommand = useCallback(
    (blockId: string, type: DocumentBlockType) => {
      setSlashMenu(null);
      if (type === 'image' || type === 'video' || type === 'file') {
        updateBlock(blockId, { type: 'paragraph', html: '' });
        triggerMediaUpload(blockId, type);
        return;
      }
      const fresh = createDefaultBlock(type);
      if (type === 'divider') {
        const idx = doc.blocks.findIndex((b) => b.id === blockId);
        const nextBlocks = doc.blocks.map((b) => (b.id === blockId ? { ...fresh, id: blockId } : b));
        const after = nextBlocks[idx + 1];
        const nextPara = createDefaultBlock('paragraph');
        const shouldAddPara = !after || after.type !== 'paragraph' || Boolean((after.html ?? '').trim());
        if (shouldAddPara) {
          nextBlocks.splice(idx + 1, 0, nextPara);
        }
        emitDoc({ ...doc, blocks: nextBlocks });
        const focusId = shouldAddPara ? nextPara.id : after!.id;
        setActiveBlockId(focusId);
        focusBlockById(focusId, 'start');
        return;
      }
      emitDoc({
        ...doc,
        blocks: doc.blocks.map((b) => (b.id === blockId ? { ...fresh, id: blockId } : b)),
      });
      setActiveBlockId(blockId);
      focusBlockById(blockId, 'start');
    },
    [doc, emitDoc, focusBlockById, triggerMediaUpload, updateBlock]
  );

  const execInlineFormat = (cmd: string, val?: string) => {
    document.execCommand(cmd, false, val);
    const activeEl = document.activeElement;
    if (activeEl instanceof HTMLElement && activeEl.isContentEditable) {
      activeEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };

  const openLinkPopover = (anchorRect: DOMRect) => {
    const sel = window.getSelection();
    const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null;
    let initialUrl = 'https://';
    if (range) {
      const node = range.commonAncestorContainer;
      const anchor = (node instanceof Element ? node : node.parentElement)?.closest('a');
      if (anchor?.getAttribute('href')) {
        initialUrl = anchor.getAttribute('href')!;
      }
    }
    setLinkPopover({
      top: Math.min(window.innerHeight - 90, anchorRect.bottom + 8),
      left: Math.max(16, Math.min(window.innerWidth - 320, anchorRect.left)),
      url: initialUrl,
      range,
    });
  };

  const applyLinkPopover = () => {
    if (!linkPopover) return;
    const trimmed = linkPopover.url.trim();
    const sel = window.getSelection();
    if (sel && linkPopover.range) {
      sel.removeAllRanges();
      sel.addRange(linkPopover.range);
    }
    if (!trimmed) {
      execInlineFormat('unlink');
    } else if (linkPopover.range?.collapsed) {
      const safeHref = trimmed.replace(/"/g, '&quot;');
      execInlineFormat('insertHTML', `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${trimmed}</a>`);
    } else {
      execInlineFormat('createLink', trimmed);
    }
    setLinkPopover(null);
  };

  const handleExportMd = async () => {
    try {
      const { markdown, assets } = documentToMarkdownBundle(doc);
      if (onExportMarkdown) {
        await onExportMarkdown(markdown, assets);
      } else {
        const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${doc.title || 'document'}.md`;
        a.click();
        URL.revokeObjectURL(url);
      }
      setExportStatus('Exported MD');
    } catch (err) {
      setExportStatus(err instanceof Error ? `Export failed: ${err.message}` : 'Export failed');
    }
    setTimeout(() => setExportStatus(null), 2600);
  };

  const fontScale = doc.fontScale ?? 1;
  const pageBg = isLightTheme ? '#ffffff' : 'var(--blaze-bg, #09090b)';
  const surfaceBg = isLightTheme ? '#f8fafc' : 'var(--blaze-panel, #111114)';
  const quoteBg = isLightTheme ? '#fef9c3' : 'rgba(234, 179, 8, 0.1)';

  return (
    <div
      className={className}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        const f = e.dataTransfer.files?.[0];
        if (f) {
          e.preventDefault();
          handleFileSelected(f);
        }
      }}
      onClick={() => {
        if (slashMenu) setSlashMenu(null);
      }}
      style={{
        flex: 1,
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: pageBg,
        color: 'var(--blaze-text)',
        fontFamily: '"Google Sans", "Google Sans Text", var(--blaze-font-sans, system-ui, sans-serif)',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileSelected(f);
          e.target.value = '';
        }}
      />

      {/* Top Breadcrumb & Formatting Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          minHeight: 46,
          padding: '10px 18px',
          borderBottom: '1px solid var(--blaze-border)',
          background: surfaceBg,
          flexWrap: 'wrap',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, minWidth: 0 }}>
          <FileText size={14} color="var(--blaze-accent)" />
          <span style={{ color: 'var(--blaze-text-muted)' }}>Document /</span>
          <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 220 }}>
            {doc.title || 'Untitled Document'}
          </span>
        </div>

        {/* Inline Rich Formatting Controls */}
        <div
          onMouseDown={(e) => e.preventDefault()}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 2,
            padding: '2px 4px',
            borderRadius: 8,
            border: '1px solid var(--blaze-border)',
            background: pageBg,
          }}
        >
          <button type="button" title="Undo" onClick={undo} style={fmtBtnStyle}>
            <Undo2 size={13} />
          </button>
          <button type="button" title="Redo" onClick={redo} style={fmtBtnStyle}>
            <Redo2 size={13} />
          </button>
          <div style={sepStyle} />
          <button type="button" title="Bold (Ctrl+B)" onClick={() => execInlineFormat('bold')} style={fmtBtnStyle}>
            <Bold size={13} />
          </button>
          <button type="button" title="Italic (Ctrl+I)" onClick={() => execInlineFormat('italic')} style={fmtBtnStyle}>
            <Italic size={13} />
          </button>
          <button type="button" title="Underline (Ctrl+U)" onClick={() => execInlineFormat('underline')} style={fmtBtnStyle}>
            <Underline size={13} />
          </button>
          <button type="button" title="Strikethrough" onClick={() => execInlineFormat('strikeThrough')} style={fmtBtnStyle}>
            <Strikethrough size={13} />
          </button>
          <button
            type="button"
            title="Inline Code"
            onClick={() => {
              const sel = window.getSelection()?.toString() ?? '';
              if (sel) execInlineFormat('insertHTML', `<code>${sel}</code>`);
            }}
            style={fmtBtnStyle}
          >
            <Code size={13} />
          </button>
          <button
            type="button"
            title="Insert Link"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => openLinkPopover(e.currentTarget.getBoundingClientRect())}
            style={fmtBtnStyle}
          >
            <Link2 size={13} />
          </button>
          <div style={sepStyle} />
          <button
            type="button"
            title="Align Left (More Room)"
            onClick={() => emitDoc({ ...doc, align: 'left' })}
            style={{
              ...fmtBtnStyle,
              background: doc.align === 'left' ? 'var(--blaze-selection)' : 'transparent',
              color: doc.align === 'left' ? 'var(--blaze-accent)' : 'var(--blaze-text-muted)',
            }}
          >
            <AlignLeft size={13} />
          </button>
          <button
            type="button"
            title="Center Page"
            onClick={() => emitDoc({ ...doc, align: 'center' })}
            style={{
              ...fmtBtnStyle,
              background: doc.align !== 'left' ? 'var(--blaze-selection)' : 'transparent',
              color: doc.align !== 'left' ? 'var(--blaze-accent)' : 'var(--blaze-text-muted)',
            }}
          >
            <AlignCenter size={13} />
          </button>
        </div>

        {/* Direct Export MD Button + Extra Header Action (e.g. JSON toggle) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, position: 'relative' }}>
          {exportStatus && (
            <span style={{ fontSize: 11.5, color: 'var(--blaze-accent)', fontWeight: 500 }}>
              {exportStatus}
            </span>
          )}
          <button
            type="button"
            title="Export to Markdown folder with assets"
            onClick={() => void handleExportMd()}
            style={exportBtnStyle}
          >
            <FileDown size={13} />
            <span>Export MD</span>
          </button>
          {headerRightExtra}
        </div>
      </div>

      {/* Scrollable Document Canvas */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '36px 56px 90px' }}>
        <div
          style={{
            maxWidth: doc.align === 'left' ? 980 : 760,
            margin: doc.align === 'left' ? '0' : '0 auto',
            fontSize: `${Math.round(15 * fontScale)}px`,
            lineHeight: 1.65,
          }}
        >
          {/* Document Title */}
          <input
            value={doc.title}
            onChange={(e) => emitDoc({ ...doc, title: e.target.value })}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === 'ArrowDown') && doc.blocks[0]) {
                e.preventDefault();
                setActiveBlockId(doc.blocks[0].id);
                focusBlockById(doc.blocks[0].id, 'start');
              }
            }}
            placeholder="Untitled Document"
            style={{
              width: '100%',
              border: 'none',
              background: 'transparent',
              color: 'var(--blaze-text)',
              fontSize: `${Math.round(32 * fontScale)}px`,
              fontWeight: 700,
              letterSpacing: '-0.02em',
              outline: 'none',
              marginBottom: 18,
              fontFamily: 'inherit',
            }}
          />

          {/* Blocks */}
          <div ref={blocksContainerRef} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {doc.blocks.map((block) => {
              const showGutter = activeBlockId === block.id || hoveredBlockId === block.id;
              const isDropTarget = dragOverBlockId === block.id && dragBlockId !== block.id;
              return (
              <div
                key={block.id}
                data-block-id={block.id}
                onFocus={() => setActiveBlockId(block.id)}
                onMouseEnter={() => setHoveredBlockId(block.id)}
                onMouseLeave={() => setHoveredBlockId((v) => (v === block.id ? null : v))}
                onDragOver={(e) => {
                  if (!dragBlockId) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setDragOverBlockId(block.id);
                }}
                onDrop={(e) => {
                  if (!dragBlockId) return;
                  e.preventDefault();
                  e.stopPropagation();
                  reorderBlocks(dragBlockId, block.id);
                  setDragBlockId(null);
                  setDragOverBlockId(null);
                }}
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 6,
                  padding: '2px 0',
                  borderTop: isDropTarget ? '2px solid var(--blaze-accent)' : '2px solid transparent',
                  opacity: dragBlockId === block.id ? 0.55 : 1,
                }}
              >
                {/* Gutter Controls (Drag / + / Delete) positioned to the left so content aligns flush with title */}
                <div
                  style={{
                    position: 'absolute',
                    left: -70,
                    top: 4,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 2,
                    opacity: showGutter ? 0.95 : 0,
                    pointerEvents: showGutter ? 'auto' : 'none',
                    transition: 'opacity 0.12s',
                  }}
                >
                  <button
                    type="button"
                    draggable
                    title="Drag to reorder block"
                    onDragStart={(e) => {
                      e.stopPropagation();
                      setDragBlockId(block.id);
                    }}
                    onDragEnd={() => {
                      setDragBlockId(null);
                      setDragOverBlockId(null);
                    }}
                    style={{ ...gutterBtnStyle, cursor: 'grab' }}
                  >
                    <GripVertical size={13} />
                  </button>
                  <button
                    type="button"
                    title="Add block below"
                    onClick={(e) => {
                      e.stopPropagation();
                      const b = insertBlockAfter(block.id, 'paragraph');
                      const rect = e.currentTarget.getBoundingClientRect();
                      setSlashMenu({
                        blockId: b.id,
                        filter: '',
                        selectedIndex: 0,
                        top: rect.bottom + 6,
                        left: rect.left + 20,
                      });
                    }}
                    style={gutterBtnStyle}
                  >
                    <Plus size={13} />
                  </button>
                  <button
                    type="button"
                    title="Delete block"
                    onClick={() => deleteBlock(block.id)}
                    style={{ ...gutterBtnStyle, color: '#ef4444' }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>

                {/* Block Body */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  {(block.type === 'paragraph' ||
                    block.type === 'h1' ||
                    block.type === 'h2' ||
                    block.type === 'h3' ||
                    block.type === 'quote') && (
                    <RichTextBlock
                      block={block}
                      isActive={activeBlockId === block.id}
                      fontScale={fontScale}
                      quoteBg={quoteBg}
                      onUpdateHtml={(html) => updateBlock(block.id, { html })}
                      onEnter={() => insertBlockAfter(block.id, 'paragraph')}
                      onDeleteEmpty={(dir) => deleteBlock(block.id, dir)}
                      onTransformBlock={(nextType) => applySlashCommand(block.id, nextType)}
                      onNavigateSibling={(dir) => focusSiblingBlock(block.id, dir)}
                      onMoveBlock={(delta) => moveBlockBy(block.id, delta)}
                      onDuplicateBlock={() => duplicateBlock(block.id)}
                      onOpenSlash={(filter, rect) =>
                        setSlashMenu({
                          blockId: block.id,
                          filter,
                          selectedIndex: 0,
                          top: rect.bottom + 4,
                          left: rect.left,
                        })
                      }
                      onCloseSlash={() => {
                        if (slashMenu?.blockId === block.id) setSlashMenu(null);
                      }}
                      onSlashKey={(e) => {
                        if (!slashMenu || slashMenu.blockId !== block.id) return false;
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setSlashMenu((m) =>
                            m ? { ...m, selectedIndex: (m.selectedIndex + 1) % Math.max(1, filteredSlashCommands.length) } : null
                          );
                          return true;
                        }
                        if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setSlashMenu((m) =>
                            m
                              ? {
                                  ...m,
                                  selectedIndex:
                                    (m.selectedIndex - 1 + Math.max(1, filteredSlashCommands.length)) %
                                    Math.max(1, filteredSlashCommands.length),
                                }
                              : null
                          );
                          return true;
                        }
                        if (e.key === 'Enter' || e.key === 'Tab') {
                          e.preventDefault();
                          const chosen = filteredSlashCommands[slashMenu.selectedIndex];
                          if (chosen) applySlashCommand(block.id, chosen.type);
                          return true;
                        }
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          setSlashMenu(null);
                          return true;
                        }
                        return false;
                      }}
                    />
                  )}

                  {(block.type === 'bullet_list' ||
                    block.type === 'numbered_list' ||
                    block.type === 'check_list') && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '2px 0' }}>
                      {(block.items ?? []).map((item, idx) => (
                        <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {block.type === 'check_list' ? (
                            <input
                              type="checkbox"
                              checked={Boolean(item.checked)}
                              onChange={(e) => {
                                const nextItems = (block.items ?? []).map((it) =>
                                  it.id === item.id ? { ...it, checked: e.target.checked } : it
                                );
                                updateBlock(block.id, { items: nextItems });
                              }}
                              style={{ accentColor: 'var(--blaze-accent)', cursor: 'pointer' }}
                            />
                          ) : block.type === 'numbered_list' ? (
                            <span style={{ color: 'var(--blaze-text-muted)', fontSize: '0.9em', minWidth: 18 }}>
                              {idx + 1}.
                            </span>
                          ) : (
                            <span style={{ color: 'var(--blaze-text-muted)', fontSize: '1.1em', lineHeight: 1 }}>
                              •
                            </span>
                          )}
                          <input
                            data-list-item-id={item.id}
                            value={item.html.replace(/<[^>]+>/g, '')}
                            placeholder="List item..."
                            onChange={(e) => {
                              const nextItems = (block.items ?? []).map((it) =>
                                it.id === item.id ? { ...it, html: e.target.value } : it
                              );
                              updateBlock(block.id, { items: nextItems });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const isEmpty = !item.html.replace(/<[^>]+>/g, '').trim();
                                const items = block.items ?? [];
                                if (isEmpty) {
                                  if (items.length <= 1) {
                                    emitDoc({
                                      ...doc,
                                      blocks: doc.blocks.map((b) =>
                                        b.id === block.id ? { id: block.id, type: 'paragraph', html: '' } : b
                                      ),
                                    });
                                    setActiveBlockId(block.id);
                                    focusBlockById(block.id, 'start');
                                  } else {
                                    const remaining = items.filter((it) => it.id !== item.id);
                                    const nextPara = createDefaultBlock('paragraph');
                                    const bIdx = doc.blocks.findIndex((b) => b.id === block.id);
                                    const nextBlocks = doc.blocks.map((b) =>
                                      b.id === block.id ? { ...b, items: remaining } : b
                                    );
                                    nextBlocks.splice(bIdx >= 0 ? bIdx + 1 : nextBlocks.length, 0, nextPara);
                                    emitDoc({ ...doc, blocks: nextBlocks });
                                    setActiveBlockId(nextPara.id);
                                    focusBlockById(nextPara.id, 'start');
                                  }
                                  return;
                                }
                                const nextId = uid();
                                const nextItems = [...items];
                                nextItems.splice(idx + 1, 0, { id: nextId, html: '', checked: false });
                                updateBlock(block.id, { items: nextItems });
                                requestAnimationFrame(() => {
                                  const el = blocksContainerRef.current?.querySelector<HTMLInputElement>(
                                    `[data-list-item-id="${nextId}"]`
                                  );
                                  el?.focus();
                                });
                              } else if (e.key === 'Backspace' && !item.html && (block.items ?? []).length > 1) {
                                e.preventDefault();
                                const items = block.items ?? [];
                                const prevItem = items[Math.max(0, idx - 1)];
                                updateBlock(block.id, {
                                  items: items.filter((it) => it.id !== item.id),
                                });
                                if (prevItem) {
                                  requestAnimationFrame(() => {
                                    const el = blocksContainerRef.current?.querySelector<HTMLInputElement>(
                                      `[data-list-item-id="${prevItem.id}"]`
                                    );
                                    if (el) {
                                      el.focus();
                                      el.setSelectionRange(el.value.length, el.value.length);
                                    }
                                  });
                                }
                              }
                            }}
                            style={{
                              flex: 1,
                              border: 'none',
                              background: 'transparent',
                              color: 'var(--blaze-text)',
                              textDecoration: item.checked ? 'line-through' : 'none',
                              opacity: item.checked ? 0.6 : 1,
                              fontSize: 'inherit',
                              outline: 'none',
                              fontFamily: 'inherit',
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {block.type === 'toggle_list' && (
                    <div
                      style={{
                        borderRadius: 8,
                        border: '1px solid var(--blaze-border)',
                        background: surfaceBg,
                        padding: '8px 12px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => updateBlock(block.id, { open: !block.open })}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--blaze-text)',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            padding: 2,
                          }}
                        >
                          {block.open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        </button>
                        <input
                          value={(block.html ?? '').replace(/<[^>]+>/g, '')}
                          onChange={(e) => updateBlock(block.id, { html: e.target.value })}
                          placeholder="Toggle title..."
                          style={{
                            flex: 1,
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--blaze-text)',
                            fontWeight: 600,
                            fontSize: 'inherit',
                            outline: 'none',
                          }}
                        />
                      </div>
                      {block.open && (
                        <textarea
                          value={(block.childrenHtml ?? '').replace(/<[^>]+>/g, '')}
                          onChange={(e) => updateBlock(block.id, { childrenHtml: e.target.value })}
                          placeholder="Toggle content..."
                          rows={2}
                          style={{
                            width: '100%',
                            marginTop: 6,
                            paddingLeft: 24,
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--blaze-text-muted)',
                            fontSize: '0.93em',
                            resize: 'vertical',
                            outline: 'none',
                            fontFamily: 'inherit',
                          }}
                        />
                      )}
                    </div>
                  )}

                  {block.type === 'code' && (
                    <div
                      style={{
                        borderRadius: 8,
                        border: '1px solid var(--blaze-border)',
                        background: surfaceBg,
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '4px 10px',
                          borderBottom: '1px solid var(--blaze-border)',
                        }}
                      >
                        <input
                          value={block.language ?? 'plaintext'}
                          onChange={(e) => updateBlock(block.id, { language: e.target.value })}
                          placeholder="language"
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--blaze-text-muted)',
                            fontSize: 11,
                            outline: 'none',
                          }}
                        />
                        <button
                          type="button"
                          title="Copy code"
                          onClick={() => {
                            void navigator.clipboard.writeText(block.code ?? '');
                            setCopiedCodeId(block.id);
                            setTimeout(() => setCopiedCodeId((id) => (id === block.id ? null : id)), 1400);
                          }}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: copiedCodeId === block.id ? 'var(--blaze-accent)' : 'var(--blaze-text-muted)',
                            fontSize: 11,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            cursor: 'pointer',
                          }}
                        >
                          <Copy size={11} />
                          <span>{copiedCodeId === block.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                      <textarea
                        value={block.code ?? ''}
                        onChange={(e) => updateBlock(block.id, { code: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Tab') {
                            e.preventDefault();
                            const el = e.currentTarget;
                            const start = el.selectionStart ?? 0;
                            const end = el.selectionEnd ?? start;
                            const nextCode = `${(block.code ?? '').slice(0, start)}  ${(block.code ?? '').slice(end)}`;
                            updateBlock(block.id, { code: nextCode });
                            requestAnimationFrame(() => el.setSelectionRange(start + 2, start + 2));
                          }
                        }}
                        placeholder="// Write code..."
                        rows={4}
                        style={{
                          width: '100%',
                          padding: 10,
                          border: 'none',
                          background: 'transparent',
                          color: 'var(--blaze-text)',
                          fontFamily: 'var(--blaze-font-mono, monospace)',
                          fontSize: 13,
                          lineHeight: 1.5,
                          resize: 'vertical',
                          outline: 'none',
                        }}
                      />
                    </div>
                  )}

                  {block.type === 'divider' && (
                    <hr style={{ border: 'none', borderTop: '1px solid var(--blaze-border)', margin: '10px 0' }} />
                  )}

                  {block.type === 'table' && (
                    <div style={{ overflowX: 'auto' }}>
                      <table
                        style={{
                          width: '100%',
                          borderCollapse: 'collapse',
                          fontSize: '0.9em',
                        }}
                      >
                        <tbody>
                          {(block.rows ?? []).map((row, rIdx) => (
                            <tr key={rIdx}>
                              {row.map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  style={{
                                    border: '1px solid var(--blaze-border)',
                                    background: rIdx === 0 ? surfaceBg : 'transparent',
                                    padding: '4px 8px',
                                  }}
                                >
                                  <input
                                    value={cell}
                                    onChange={(e) => {
                                      const nextRows = (block.rows ?? []).map((r, ri) =>
                                        ri === rIdx ? r.map((c, ci) => (ci === cIdx ? e.target.value : c)) : r
                                      );
                                      updateBlock(block.id, { rows: nextRows });
                                    }}
                                    style={{
                                      width: '100%',
                                      border: 'none',
                                      background: 'transparent',
                                      color: 'var(--blaze-text)',
                                      fontWeight: rIdx === 0 ? 600 : 400,
                                      outline: 'none',
                                    }}
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                        <button
                          type="button"
                          onClick={() => {
                            const cols = block.rows?.[0]?.length ?? 3;
                            updateBlock(block.id, { rows: [...(block.rows ?? []), Array(cols).fill('')] });
                          }}
                          style={miniTableBtnStyle}
                        >
                          + Row
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            updateBlock(block.id, {
                              rows: (block.rows ?? []).map((r) => [...r, '']),
                            });
                          }}
                          style={miniTableBtnStyle}
                        >
                          + Col
                        </button>
                      </div>
                    </div>
                  )}

                  {block.type === 'image' && block.src && (
                    <ResizableImageBlock
                      block={block}
                      onUpdate={(patch) => updateBlock(block.id, patch)}
                    />
                  )}

                  {block.type === 'video' && block.src && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <video
                        src={block.src}
                        controls
                        style={{
                          width: '100%',
                          maxHeight: 400,
                          borderRadius: 8,
                          border: '1px solid var(--blaze-border)',
                          background: '#000',
                        }}
                      />
                      <input
                        value={block.caption ?? ''}
                        onChange={(e) => updateBlock(block.id, { caption: e.target.value })}
                        placeholder="Add video caption..."
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: 'var(--blaze-text-muted)',
                          fontSize: 12,
                          outline: 'none',
                        }}
                      />
                    </div>
                  )}

                  {block.type === 'file' && block.src && (
                    <a
                      href={block.src}
                      download={block.name || 'attachment'}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '8px 14px',
                        borderRadius: 8,
                        background: surfaceBg,
                        border: '1px solid var(--blaze-border)',
                        color: 'var(--blaze-text)',
                        textDecoration: 'none',
                        fontSize: 13,
                      }}
                    >
                      <Paperclip size={15} color="var(--blaze-accent)" />
                      <span style={{ fontWeight: 600 }}>{block.name || 'Attachment'}</span>
                      <span style={{ color: 'var(--blaze-text-muted)', fontSize: 11.5 }}>
                        {formatBytes(block.size ?? 0)}
                      </span>
                      <Download size={13} color="var(--blaze-text-muted)" />
                    </a>
                  )}
                </div>
              </div>
              );
            })}
          </div>
          {/* Click empty area below blocks to focus last empty paragraph or append a new one */}
          <div
            onClick={() => {
              const last = doc.blocks[doc.blocks.length - 1];
              if (last && last.type === 'paragraph' && !(last.html ?? '').replace(/<[^>]+>/g, '').trim()) {
                setActiveBlockId(last.id);
                focusBlockById(last.id, 'start');
              } else if (last) {
                insertBlockAfter(last.id, 'paragraph');
              }
            }}
            style={{ minHeight: 160, cursor: 'text' }}
          />
        </div>
      </div>

      {/* Slash Command Menu (matches screenshot 2) */}
      {slashMenu && filteredSlashCommands.length > 0 && (
        <div
          ref={slashMenuRef}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: Math.min(slashMenu.top, window.innerHeight - 320),
            left: Math.min(slashMenu.left, window.innerWidth - 310),
            width: 295,
            maxHeight: 300,
            overflowY: 'auto',
            borderRadius: 10,
            background: isLightTheme ? '#ffffff' : 'var(--blaze-panel, #18181b)',
            border: '1px solid var(--blaze-border)',
            boxShadow: '0 14px 40px rgba(0, 0, 0, 0.25)',
            padding: 6,
            zIndex: 120,
          }}
        >
          {(['Headings', 'Basic blocks', 'Media & Data'] as const).map((cat) => {
            const catItems = filteredSlashCommands.filter((c) => c.category === cat);
            if (catItems.length === 0) return null;
            return (
              <div key={cat} style={{ marginBottom: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--blaze-text-muted)', padding: '4px 8px' }}>
                  {cat}
                </div>
                {catItems.map((item) => {
                  const globalIdx = filteredSlashCommands.indexOf(item);
                  const active = globalIdx === slashMenu.selectedIndex;
                  return (
                    <button
                      key={item.type}
                      type="button"
                      data-slash-active={active ? 'true' : undefined}
                      onClick={() => applySlashCommand(slashMenu.blockId, item.type)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '6px 8px',
                        borderRadius: 7,
                        border: active ? '1px solid var(--blaze-accent)' : '1px solid transparent',
                        background: active ? 'var(--blaze-selection, rgba(128,128,128,0.22))' : 'transparent',
                        color: 'var(--blaze-text)',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                        <span style={{ color: 'var(--blaze-text-muted)', display: 'inline-flex' }}>{item.icon}</span>
                        <div>
                          <div style={{ fontSize: 12.5, fontWeight: 600 }}>{item.label}</div>
                          <div style={{ fontSize: 11, color: 'var(--blaze-text-muted)' }}>{item.description}</div>
                        </div>
                      </div>
                      {item.shortcut && (
                        <span
                          style={{
                            fontSize: 10,
                            padding: '2px 6px',
                            borderRadius: 5,
                            border: '1px solid var(--blaze-border)',
                            color: 'var(--blaze-text-muted)',
                            flexShrink: 0,
                          }}
                        >
                          {item.shortcut}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {/* Floating Selection Bubble Toolbar (Notion / BlockNote style) */}
      {bubbleMenu && (
        <div
          onMouseDown={(e) => e.preventDefault()}
          style={{
            position: 'fixed',
            top: bubbleMenu.top,
            left: bubbleMenu.left,
            zIndex: 130,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 2,
            padding: 4,
            borderRadius: 8,
            background: isLightTheme ? '#ffffff' : 'var(--blaze-panel, #18181b)',
            border: '1px solid var(--blaze-border)',
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.28)',
          }}
        >
          <button type="button" title="Bold" onClick={() => execInlineFormat('bold')} style={fmtBtnStyle}>
            <Bold size={13} />
          </button>
          <button type="button" title="Italic" onClick={() => execInlineFormat('italic')} style={fmtBtnStyle}>
            <Italic size={13} />
          </button>
          <button type="button" title="Underline" onClick={() => execInlineFormat('underline')} style={fmtBtnStyle}>
            <Underline size={13} />
          </button>
          <button type="button" title="Strikethrough" onClick={() => execInlineFormat('strikeThrough')} style={fmtBtnStyle}>
            <Strikethrough size={13} />
          </button>
          <button
            type="button"
            title="Inline Code"
            onClick={() => {
              const sel = window.getSelection()?.toString();
              if (sel) execInlineFormat('insertHTML', `<code>${sel}</code>`);
            }}
            style={fmtBtnStyle}
          >
            <Code size={13} />
          </button>
          <button
            type="button"
            title="Link"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => openLinkPopover(e.currentTarget.getBoundingClientRect())}
            style={fmtBtnStyle}
          >
            <Link2 size={13} />
          </button>
        </div>
      )}

      {/* Inline Link Popover (replaces window.prompt which is unsupported in Electron) */}
      {linkPopover && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            applyLinkPopover();
          }}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: linkPopover.top,
            left: linkPopover.left,
            zIndex: 140,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: 6,
            borderRadius: 8,
            background: isLightTheme ? '#ffffff' : 'var(--blaze-panel, #18181b)',
            border: '1px solid var(--blaze-border)',
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.32)',
          }}
        >
          <input
            autoFocus
            value={linkPopover.url}
            onChange={(e) => setLinkPopover((p) => (p ? { ...p, url: e.target.value } : null))}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setLinkPopover(null);
              }
            }}
            placeholder="https://example.com"
            style={{
              width: 210,
              height: 26,
              padding: '0 8px',
              borderRadius: 5,
              border: '1px solid var(--blaze-border)',
              background: 'var(--blaze-bg)',
              color: 'var(--blaze-text)',
              fontSize: 12,
              outline: 'none',
            }}
          />
          <button
            type="submit"
            style={{
              height: 26,
              padding: '0 10px',
              borderRadius: 5,
              border: 'none',
              background: 'var(--blaze-accent)',
              color: 'var(--blaze-accent-fg, #09090b)',
              fontSize: 11.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Apply
          </button>
        </form>
      )}

      {/* Bottom-Right Zoom Controls (matching Image Viewer & Canvas) */}
      <div
        className="glass-surface"
        style={{
          position: 'absolute',
          bottom: 16,
          right: 16,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 2,
          padding: 3,
          borderRadius: 8,
          border: '1px solid var(--blaze-border)',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
          zIndex: 30,
        }}
      >
        <button
          type="button"
          title="Zoom Out"
          onClick={() => emitDoc({ ...doc, fontScale: Math.max(0.75, Number((fontScale - 0.1).toFixed(2))) }, false)}
          style={docZoomBtnStyle}
        >
          <ZoomOut size={14} />
        </button>
        <span style={{ fontSize: 11.5, padding: '0 6px', color: 'var(--blaze-text-muted)', minWidth: 42, textAlign: 'center' }}>
          {Math.round(fontScale * 100)}%
        </span>
        <button
          type="button"
          title="Zoom In"
          onClick={() => emitDoc({ ...doc, fontScale: Math.min(1.6, Number((fontScale + 0.1).toFixed(2))) }, false)}
          style={docZoomBtnStyle}
        >
          <ZoomIn size={14} />
        </button>
        <button
          type="button"
          title="Reset Zoom"
          onClick={() => emitDoc({ ...doc, fontScale: 1 }, false)}
          style={docZoomBtnStyle}
        >
          <RotateCcw size={13} />
        </button>
      </div>
    </div>
  );
}

function RichTextBlock({
  block,
  isActive,
  fontScale,
  quoteBg,
  onUpdateHtml,
  onEnter,
  onDeleteEmpty,
  onTransformBlock,
  onNavigateSibling,
  onMoveBlock,
  onDuplicateBlock,
  onOpenSlash,
  onCloseSlash,
  onSlashKey,
}: {
  block: DocumentBlock;
  isActive: boolean;
  fontScale: number;
  quoteBg: string;
  onUpdateHtml: (html: string) => void;
  onEnter: () => void;
  onDeleteEmpty: (direction: 'prev' | 'next') => void;
  onTransformBlock: (type: DocumentBlockType) => void;
  onNavigateSibling: (dir: 'prev' | 'next') => void;
  onMoveBlock: (delta: -1 | 1) => void;
  onDuplicateBlock: () => void;
  onOpenSlash: (filter: string, rect: DOMRect) => void;
  onCloseSlash?: () => void;
  onSlashKey: (e: React.KeyboardEvent) => boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (document.activeElement !== el && el.innerHTML !== (block.html ?? '')) {
      el.innerHTML = block.html ?? '';
    }
  }, [block.id, block.type, block.html]);

  const styleByType: React.CSSProperties =
    block.type === 'h1'
      ? { fontSize: `${Math.round(24 * fontScale)}px`, fontWeight: 700, margin: '8px 0 4px' }
      : block.type === 'h2'
      ? { fontSize: `${Math.round(20 * fontScale)}px`, fontWeight: 600, margin: '6px 0 3px' }
      : block.type === 'h3'
      ? { fontSize: `${Math.round(17 * fontScale)}px`, fontWeight: 600, margin: '4px 0 2px' }
      : block.type === 'quote'
      ? {
          background: quoteBg,
          borderLeft: '3px solid var(--blaze-text)',
          padding: '10px 14px',
          borderRadius: '0 8px 8px 0',
          margin: '4px 0',
        }
      : { margin: 0 };

  const placeholderText =
    block.type === 'h1'
      ? 'Heading 1'
      : block.type === 'h2'
      ? 'Heading 2'
      : block.type === 'h3'
      ? 'Heading 3'
      : block.type === 'quote'
      ? 'Quote...'
      : isActive
      ? "Type '/' for commands, or '#' for headings..."
      : '';

  return (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      data-placeholder={placeholderText}
      onClick={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.target instanceof Element) {
          const anchor = e.target.closest('a');
          const href = anchor?.getAttribute('href');
          if (href) {
            e.preventDefault();
            window.open(href, '_blank', 'noopener,noreferrer');
          }
        }
      }}
      onInput={(e) => {
        const html = e.currentTarget.innerHTML;
        const text = e.currentTarget.textContent ?? '';
        if (block.type === 'paragraph') {
          if (text === '---') {
            onTransformBlock('divider');
            return;
          }
          if (text === '```') {
            onTransformBlock('code');
            return;
          }
        }
        onUpdateHtml(html);
        if (text.startsWith('/')) {
          onOpenSlash(text.slice(1), e.currentTarget.getBoundingClientRect());
        } else {
          onCloseSlash?.();
        }
      }}
      onKeyDown={(e) => {
        if (onSlashKey(e)) return;
        const mod = e.metaKey || e.ctrlKey;
        if (mod && e.shiftKey && e.key === 'ArrowUp') {
          e.preventDefault();
          onMoveBlock(-1);
          return;
        }
        if (mod && e.shiftKey && e.key === 'ArrowDown') {
          e.preventDefault();
          onMoveBlock(1);
          return;
        }
        if (mod && e.key.toLowerCase() === 'd') {
          e.preventDefault();
          onDuplicateBlock();
          return;
        }
        if (e.key === ' ' && block.type === 'paragraph') {
          const text = (e.currentTarget.textContent ?? '').trim();
          const mdMap: Record<string, DocumentBlockType> = {
            '#': 'h1',
            '##': 'h2',
            '###': 'h3',
            '-': 'bullet_list',
            '*': 'bullet_list',
            '1.': 'numbered_list',
            '[]': 'check_list',
            '[ ]': 'check_list',
            '>': 'quote',
          };
          const targetType = mdMap[text];
          if (targetType) {
            e.preventDefault();
            onTransformBlock(targetType);
            return;
          }
        }
        if (e.key === 'ArrowUp' && !e.shiftKey) {
          const sel = window.getSelection();
          if (sel && sel.isCollapsed && sel.anchorOffset === 0) {
            e.preventDefault();
            onNavigateSibling('prev');
            return;
          }
        }
        if (e.key === 'ArrowDown' && !e.shiftKey) {
          const sel = window.getSelection();
          const len = (e.currentTarget.textContent ?? '').length;
          if (sel && sel.isCollapsed && (len === 0 || sel.anchorOffset >= len)) {
            e.preventDefault();
            onNavigateSibling('next');
            return;
          }
        }
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          onEnter();
          return;
        }
        if ((e.key === 'Backspace' || e.key === 'Delete') && (e.currentTarget.textContent ?? '').trim() === '') {
          e.preventDefault();
          onDeleteEmpty(e.key === 'Backspace' ? 'prev' : 'next');
        }
      }}
      style={{
        outline: 'none',
        minHeight: '1.5em',
        wordBreak: 'break-word',
        ...styleByType,
      }}
    />
  );
}

const fmtBtnStyle: React.CSSProperties = {
  width: 26,
  height: 26,
  borderRadius: 6,
  border: 'none',
  background: 'transparent',
  color: 'var(--blaze-text)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};

const sepStyle: React.CSSProperties = {
  width: 1,
  height: 16,
  background: 'var(--blaze-border)',
  margin: '0 3px',
};

const exportBtnStyle: React.CSSProperties = {
  height: 28,
  padding: '0 10px',
  borderRadius: 7,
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

const gutterBtnStyle: React.CSSProperties = {
  width: 20,
  height: 20,
  borderRadius: 4,
  border: 'none',
  background: 'transparent',
  color: 'var(--blaze-text-muted)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};

const miniTableBtnStyle: React.CSSProperties = {
  padding: '2px 8px',
  borderRadius: 5,
  border: '1px solid var(--blaze-border)',
  background: 'transparent',
  color: 'var(--blaze-text-muted)',
  fontSize: 11,
  cursor: 'pointer',
};

const exportMenuItemStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  width: '100%',
  padding: '7px 10px',
  borderRadius: 6,
  border: 'none',
  background: 'transparent',
  color: 'var(--blaze-text)',
  cursor: 'pointer',
};

const docZoomBtnStyle: React.CSSProperties = {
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


function ResizableImageBlock({
  block,
  onUpdate,
}: {
  block: DocumentBlock;
  onUpdate: (patch: Partial<DocumentBlock>) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const [liveWidth, setLiveWidth] = useState<number | null>(block.width ?? null);
  const [resizing, setResizing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLiveWidth(block.width ?? null);
  }, [block.width]);

  const startResize = (side: 'left' | 'right', e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const rect = containerRef.current?.getBoundingClientRect();
    const startW = liveWidth ?? rect?.width ?? 420;
    let latestW = startW;
    setResizing(true);

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const delta = side === 'right' ? dx : -dx;
      latestW = Math.round(Math.max(120, Math.min(920, startW + delta)));
      setLiveWidth(latestW);
    };

    const onUp = () => {
      setResizing(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      onUpdate({ width: latestW });
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6, margin: '4px 0' }}>
      <div
        ref={containerRef}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{
          position: 'relative',
          display: 'inline-block',
          width: liveWidth ? `${liveWidth}px` : undefined,
          maxWidth: '100%',
        }}
      >
        <img
          src={block.src}
          alt={block.caption || block.name || 'image'}
          draggable={false}
          style={{
            display: 'block',
            width: liveWidth ? '100%' : 'auto',
            maxWidth: '100%',
            maxHeight: 540,
            objectFit: 'contain',
            borderRadius: 8,
            boxShadow: '0 4px 18px rgba(0, 0, 0, 0.18)',
          }}
        />

        {(hovered || resizing) && (
          <>
            <div
              title="Drag to resize"
              onMouseDown={(e) => startResize('left', e)}
              style={{
                position: 'absolute',
                left: 6,
                top: '50%',
                transform: 'translateY(-50%)',
                width: 6,
                height: 44,
                borderRadius: 4,
                background: 'rgba(15, 23, 42, 0.72)',
                border: '1px solid rgba(255, 255, 255, 0.55)',
                cursor: 'ew-resize',
              }}
            />
            <div
              title="Drag to resize"
              onMouseDown={(e) => startResize('right', e)}
              style={{
                position: 'absolute',
                right: 6,
                top: '50%',
                transform: 'translateY(-50%)',
                width: 6,
                height: 44,
                borderRadius: 4,
                background: 'rgba(15, 23, 42, 0.72)',
                border: '1px solid rgba(255, 255, 255, 0.55)',
                cursor: 'ew-resize',
              }}
            />
            {resizing && liveWidth && (
              <div
                style={{
                  position: 'absolute',
                  bottom: 8,
                  right: 10,
                  padding: '2px 7px',
                  borderRadius: 5,
                  background: 'rgba(0, 0, 0, 0.75)',
                  color: '#ffffff',
                  fontSize: 11,
                  pointerEvents: 'none',
                }}
              >
                {liveWidth}px
              </div>
            )}
          </>
        )}
      </div>

      <input
        value={block.caption ?? ''}
        onChange={(e) => onUpdate({ caption: e.target.value })}
        placeholder="Add image caption..."
        style={{
          width: liveWidth ? `${liveWidth}px` : '100%',
          maxWidth: '100%',
          border: 'none',
          background: 'transparent',
          color: 'var(--blaze-text-muted)',
          fontSize: 12,
          outline: 'none',
        }}
      />
    </div>
  );
}
