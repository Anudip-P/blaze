'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  FilePlus,
  Folder,
  FolderOpen,
  FolderPlus,
  RefreshCw,
} from 'lucide-react';
import { useWorkbench, type DirEntry } from '../state/workbench';
import { baseName, dirName, joinPath } from '../lib/languages';
import {
  computeNextSelectionAfterDelete,
  computeRangeSelection,
  getRenameSelectionEnd,
  isPathEqualOrInside,
  pruneNestedPaths,
  toRelativePath,
} from '../lib/explorerUtils';
import { FileIcon } from './FileIcon';

const BLAZE_DRAG_MIME = 'application/x-blaze-paths';

export function Explorer() {
  const {
    platform,
    workspacePath,
    dirCache,
    expandedDirs,
    activeTabPath,
    toggleDir,
    collapseAllDirs,
    openFile,
    refreshWorkspaceDirs,
    createFile,
    createDir,
    renamePath,
    duplicatePath,
    copyPath,
    deletePath,
  } = useWorkbench();

  const isMac = platform === 'darwin';
  const parentRef = useRef<HTMLDivElement>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const inlineInputRef = useRef<HTMLInputElement>(null);
  const submittingInlineRef = useRef(false);
  const typeAheadRef = useRef<{ query: string; timer: ReturnType<typeof setTimeout> | null }>({
    query: '',
    timer: null,
  });

  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(() => new Set());
  const [focusedPath, setFocusedPath] = useState<string | null>(null);
  const [anchorPath, setAnchorPath] = useState<string | null>(null);
  const [explorerFocused, setExplorerFocused] = useState(false);
  const [clipboard, setClipboard] = useState<{ paths: string[]; op: 'copy' | 'cut' } | null>(null);
  const [dragOverPath, setDragOverPath] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    entry: DirEntry | null;
  } | null>(null);
  const [inlineAction, setInlineAction] = useState<{
    mode: 'newFile' | 'newDir' | 'rename';
    targetDir: string;
    oldPath?: string;
    isDir?: boolean;
    value: string;
  } | null>(null);

  type TreeRow =
    | { kind: 'entry'; entry: DirEntry; depth: number }
    | { kind: 'inlineCreate'; depth: number };

  const treeRows = useMemo(() => {
    if (!workspacePath) return [] as TreeRow[];
    const list: TreeRow[] = [];
    const creatingInRoot =
      inlineAction &&
      (inlineAction.mode === 'newFile' || inlineAction.mode === 'newDir') &&
      inlineAction.targetDir === workspacePath;

    if (creatingInRoot) {
      list.push({ kind: 'inlineCreate', depth: 0 });
    }

    const walk = (dir: string, depth: number) => {
      const entries = dirCache[dir] ?? [];
      for (const entry of entries) {
        list.push({ kind: 'entry', entry, depth });
        if (entry.isDir && expandedDirs[entry.path]) {
          if (
            inlineAction &&
            (inlineAction.mode === 'newFile' || inlineAction.mode === 'newDir') &&
            inlineAction.targetDir === entry.path
          ) {
            list.push({ kind: 'inlineCreate', depth: depth + 1 });
          }
          walk(entry.path, depth + 1);
        }
      }
    };
    walk(workspacePath, 0);
    return list;
  }, [workspacePath, dirCache, expandedDirs, inlineAction]);

  const flatNodes = useMemo(
    () =>
      treeRows
        .filter((r): r is { kind: 'entry'; entry: DirEntry; depth: number } => r.kind === 'entry')
        .map((r) => ({ entry: r.entry, depth: r.depth })),
    [treeRows]
  );

  const orderedPaths = useMemo(() => flatNodes.map((n) => n.entry.path), [flatNodes]);
  const entryByPath = useMemo(() => {
    const map = new Map<string, DirEntry>();
    for (const n of flatNodes) map.set(n.entry.path, n.entry);
    return map;
  }, [flatNodes]);

  const cutSet = useMemo(
    () => (clipboard?.op === 'cut' ? new Set(clipboard.paths) : null),
    [clipboard]
  );

  const virtualizer = useVirtualizer({
    count: treeRows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 24,
    overscan: 12,
  });

  // Reset local selection/clipboard when workspace changes
  useEffect(() => {
    setSelectedPaths(new Set());
    setFocusedPath(null);
    setAnchorPath(null);
    setClipboard(null);
    setInlineAction(null);
    setContextMenu(null);
    setDragOverPath(null);
  }, [workspacePath]);

  // Prune invisible/deleted entries from selection so hidden items are never acted upon accidentally
  useEffect(() => {
    setSelectedPaths((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const p of prev) {
        if (entryByPath.has(p)) next.add(p);
        else changed = true;
      }
      return changed ? next : prev;
    });
    setFocusedPath((prev) => (prev && !entryByPath.has(prev) ? null : prev));
    setAnchorPath((prev) => (prev && !entryByPath.has(prev) ? null : prev));
  }, [entryByPath]);

  // Dismiss context menu on outside click, Escape, scroll, or window blur
  useEffect(() => {
    if (!contextMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      if (contextMenuRef.current?.contains(e.target as Node)) return;
      setContextMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setContextMenu(null);
        parentRef.current?.focus({ preventScroll: true });
      }
    };
    const onBlur = () => setContextMenu(null);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
    };
  }, [contextMenu]);

  // Focus and select filename stem when entering inline rename or create
  useEffect(() => {
    if (!inlineAction) return;
    const raf = requestAnimationFrame(() => {
      const input = inlineInputRef.current;
      if (!input) return;
      input.focus();
      if (inlineAction.mode === 'rename') {
        const end = getRenameSelectionEnd(inlineAction.value, Boolean(inlineAction.isDir));
        input.setSelectionRange(0, end);
      } else {
        input.select();
      }
    });
    return () => cancelAnimationFrame(raf);
    // Only run when starting a new inline action, not on every keystroke
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inlineAction?.mode, inlineAction?.oldPath, inlineAction?.targetDir]);

  // Cleanup type-ahead timer on unmount
  useEffect(() => {
    return () => {
      if (typeAheadRef.current.timer) clearTimeout(typeAheadRef.current.timer);
    };
  }, []);

  const focusTree = () => {
    parentRef.current?.focus({ preventScroll: true });
  };

  const selectSingle = (targetPath: string) => {
    setSelectedPaths(new Set([targetPath]));
    setFocusedPath(targetPath);
    setAnchorPath(targetPath);
  };

  const selectMany = (paths: string[], primary?: string) => {
    const valid = paths.filter(Boolean);
    if (valid.length === 0) return;
    setSelectedPaths(new Set(valid));
    setFocusedPath(primary ?? valid[valid.length - 1] ?? null);
    setAnchorPath(valid[0] ?? null);
  };

  const clearSelection = () => {
    setSelectedPaths(new Set());
    setFocusedPath(null);
    setAnchorPath(null);
  };

  const visibleSelectedPaths = useMemo(
    () => orderedPaths.filter((p) => selectedPaths.has(p)),
    [orderedPaths, selectedPaths]
  );

  const effectiveTargetPaths = useMemo(() => {
    if (visibleSelectedPaths.length > 0) return pruneNestedPaths(visibleSelectedPaths);
    if (focusedPath && entryByPath.has(focusedPath)) return [focusedPath];
    return [];
  }, [visibleSelectedPaths, focusedPath, entryByPath]);

  const getTargetDir = (overrideEntry?: DirEntry | null): string => {
    if (overrideEntry !== undefined) {
      if (!overrideEntry) return workspacePath;
      return overrideEntry.isDir ? overrideEntry.path : dirName(overrideEntry.path);
    }
    const primary =
      (focusedPath ? entryByPath.get(focusedPath) : null) ??
      (visibleSelectedPaths[0] ? entryByPath.get(visibleSelectedPaths[0]) : null);
    if (primary) return primary.isDir ? primary.path : dirName(primary.path);
    return workspacePath;
  };

  const scrollPathIntoView = (targetPath: string) => {
    const rowIdx = treeRows.findIndex((r) => r.kind === 'entry' && r.entry.path === targetPath);
    if (rowIdx >= 0) virtualizer.scrollToIndex(rowIdx);
  };

  const startInlineCreate = async (mode: 'newFile' | 'newDir', targetDir: string) => {
    if (!targetDir) return;
    if (targetDir !== workspacePath && !expandedDirs[targetDir]) {
      await toggleDir(targetDir);
    }
    submittingInlineRef.current = false;
    setInlineAction({ mode, targetDir, value: '' });
  };

  const startRename = (entry: DirEntry) => {
    submittingInlineRef.current = false;
    setInlineAction({
      mode: 'rename',
      targetDir: dirName(entry.path),
      oldPath: entry.path,
      isDir: entry.isDir,
      value: entry.name,
    });
  };

  const handleCopy = (paths: string[]) => {
    const targets = pruneNestedPaths(paths);
    if (targets.length === 0) return;
    setClipboard({ paths: targets, op: 'copy' });
    void navigator.clipboard?.writeText(targets.join('\n')).catch(() => {});
  };

  const handleCut = (paths: string[]) => {
    const targets = pruneNestedPaths(paths);
    if (targets.length === 0) return;
    setClipboard({ paths: targets, op: 'cut' });
  };

  const handleCopyPath = (paths: string[], relative = false) => {
    if (paths.length === 0) return;
    const text = paths
      .map((p) => (relative ? toRelativePath(p, workspacePath) : p))
      .join('\n');
    void navigator.clipboard?.writeText(text).catch(() => {});
  };

  const handlePaste = async (destDir: string) => {
    if (!clipboard || !destDir) return;
    if (destDir !== workspacePath && !expandedDirs[destDir]) {
      await toggleDir(destDir);
    }
    const createdOrMoved: string[] = [];
    if (clipboard.op === 'copy') {
      for (const src of clipboard.paths) {
        try {
          const copied = await copyPath(src, destDir);
          createdOrMoved.push(copied);
        } catch {
          // Error toast already reported by workbench store
        }
      }
    } else {
      for (const src of clipboard.paths) {
        const dest = joinPath(destDir, baseName(src));
        if (dest === src) continue;
        try {
          const moved = await renamePath(src, dest);
          createdOrMoved.push(moved);
        } catch {
          // Error toast already reported by workbench store
        }
      }
      setClipboard(null);
    }
    if (createdOrMoved.length > 0) {
      selectMany(createdOrMoved, createdOrMoved[createdOrMoved.length - 1]);
    }
    focusTree();
  };

  const handleDelete = async (paths: string[], permanent: boolean) => {
    const targets = pruneNestedPaths(paths);
    if (targets.length === 0) return;
    const nextSelection = computeNextSelectionAfterDelete(orderedPaths, targets, focusedPath);
    const deleted: string[] = [];
    for (const target of targets) {
      try {
        await deletePath(target, permanent);
        deleted.push(target);
      } catch {
        // Error toast already reported by workbench store
      }
    }
    if (deleted.length > 0) {
      setClipboard((prev) => {
        if (!prev) return null;
        const remaining = prev.paths.filter(
          (p) => !deleted.some((d) => isPathEqualOrInside(p, d))
        );
        return remaining.length > 0 ? { ...prev, paths: remaining } : null;
      });
      if (nextSelection) {
        selectSingle(nextSelection);
      } else {
        clearSelection();
      }
    }
    focusTree();
  };

  const handleDuplicate = async (paths: string[]) => {
    const targets = pruneNestedPaths(paths);
    if (targets.length === 0) return;
    const created: string[] = [];
    for (const target of targets) {
      try {
        const dup = await duplicatePath(target);
        created.push(dup);
      } catch {
        // Error toast already reported by workbench store
      }
    }
    if (created.length > 0) {
      selectMany(created, created[created.length - 1]);
    }
    focusTree();
  };

  const handleDropPaths = async (rawPaths: string[], destDir: string) => {
    const targets = pruneNestedPaths(rawPaths);
    if (targets.length === 0 || !destDir) return;
    const movedPaths: string[] = [];
    for (const src of targets) {
      const dest = joinPath(destDir, baseName(src));
      if (dest === src || isPathEqualOrInside(destDir, src)) continue;
      try {
        const moved = await renamePath(src, dest);
        movedPaths.push(moved);
      } catch {
        // Error toast already reported by workbench store
      }
    }
    if (movedPaths.length > 0) {
      if (destDir !== workspacePath && !expandedDirs[destDir]) {
        await toggleDir(destDir);
      }
      selectMany(movedPaths, movedPaths[movedPaths.length - 1]);
    }
    focusTree();
  };

  const handleInlineSubmit = async () => {
    if (!inlineAction || submittingInlineRef.current) return;
    submittingInlineRef.current = true;
    const action = inlineAction;
    const trimmed = action.value.trim();
    setInlineAction(null);

    if (!trimmed) {
      requestAnimationFrame(() => focusTree());
      return;
    }

    try {
      if (action.mode === 'newFile') {
        if (action.targetDir !== workspacePath && !expandedDirs[action.targetDir]) {
          await toggleDir(action.targetDir);
        }
        const created = await createFile(action.targetDir, trimmed);
        selectSingle(created);
      } else if (action.mode === 'newDir') {
        if (action.targetDir !== workspacePath && !expandedDirs[action.targetDir]) {
          await toggleDir(action.targetDir);
        }
        const created = await createDir(action.targetDir, trimmed);
        selectSingle(created);
        requestAnimationFrame(() => focusTree());
      } else if (action.mode === 'rename' && action.oldPath) {
        const nextPath = joinPath(dirName(action.oldPath), trimmed);
        if (nextPath !== action.oldPath) {
          const renamed = await renamePath(action.oldPath, nextPath);
          selectSingle(renamed);
        }
        requestAnimationFrame(() => focusTree());
      }
    } catch {
      requestAnimationFrame(() => focusTree());
    }
  };

  const cancelInlineAction = () => {
    if (submittingInlineRef.current) return;
    setInlineAction(null);
    requestAnimationFrame(() => focusTree());
  };

  const navigateVertical = (nextIdx: number, extendRange: boolean) => {
    const nextPath = orderedPaths[nextIdx];
    if (!nextPath) return;
    if (extendRange) {
      const anchor = anchorPath ?? focusedPath ?? nextPath;
      setAnchorPath(anchor);
      setSelectedPaths(new Set(computeRangeSelection(orderedPaths, anchor, nextPath)));
      setFocusedPath(nextPath);
    } else {
      selectSingle(nextPath);
    }
    scrollPathIntoView(nextPath);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (inlineAction) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key;
    const lower = key.toLowerCase();
    const focusedEntry = focusedPath ? entryByPath.get(focusedPath) ?? null : null;

    if (key === 'ArrowDown') {
      e.preventDefault();
      if (orderedPaths.length === 0) return;
      const idx = focusedPath ? orderedPaths.indexOf(focusedPath) : -1;
      const nextIdx = idx === -1 ? 0 : Math.min(orderedPaths.length - 1, idx + 1);
      navigateVertical(nextIdx, e.shiftKey);
      return;
    }

    if (key === 'ArrowUp') {
      e.preventDefault();
      if (orderedPaths.length === 0) return;
      const idx = focusedPath ? orderedPaths.indexOf(focusedPath) : -1;
      const nextIdx = idx === -1 ? orderedPaths.length - 1 : Math.max(0, idx - 1);
      navigateVertical(nextIdx, e.shiftKey);
      return;
    }

    if (key === 'Home') {
      e.preventDefault();
      if (orderedPaths.length === 0) return;
      navigateVertical(0, e.shiftKey);
      return;
    }

    if (key === 'End') {
      e.preventDefault();
      if (orderedPaths.length === 0) return;
      navigateVertical(orderedPaths.length - 1, e.shiftKey);
      return;
    }

    if (key === 'ArrowRight' && focusedEntry?.isDir) {
      e.preventDefault();
      if (!expandedDirs[focusedEntry.path]) {
        void toggleDir(focusedEntry.path);
      } else {
        const idx = orderedPaths.indexOf(focusedEntry.path);
        const current = flatNodes[idx];
        const child = flatNodes[idx + 1];
        if (current && child && child.depth > current.depth) {
          selectSingle(child.entry.path);
          scrollPathIntoView(child.entry.path);
        }
      }
      return;
    }

    if (key === 'ArrowLeft' && focusedEntry) {
      e.preventDefault();
      if (focusedEntry.isDir && expandedDirs[focusedEntry.path]) {
        void toggleDir(focusedEntry.path);
      } else {
        const parent = dirName(focusedEntry.path);
        if (parent && parent !== workspacePath && entryByPath.has(parent)) {
          selectSingle(parent);
          scrollPathIntoView(parent);
        }
      }
      return;
    }

    if (key === 'Enter' && focusedEntry) {
      e.preventDefault();
      if (focusedEntry.isDir) {
        void toggleDir(focusedEntry.path);
      } else {
        void openFile(focusedEntry.path, undefined, { preserveFocus: false }).then(() => {
          window.dispatchEvent(new CustomEvent('blaze:focusEditor'));
        });
      }
      return;
    }

    if (key === ' ' && focusedEntry) {
      e.preventDefault();
      if (mod) {
        setSelectedPaths((prev) => {
          const next = new Set(prev);
          if (next.has(focusedEntry.path)) next.delete(focusedEntry.path);
          else next.add(focusedEntry.path);
          return next;
        });
        setAnchorPath(focusedEntry.path);
      } else if (focusedEntry.isDir) {
        void toggleDir(focusedEntry.path);
      } else {
        void openFile(focusedEntry.path, undefined, { preserveFocus: true });
      }
      return;
    }

    if (key === 'F2' && focusedEntry) {
      e.preventDefault();
      e.stopPropagation();
      startRename(focusedEntry);
      return;
    }

    const isDeleteKey = key === 'Delete' || e.code === 'Delete';
    const isMacBackspaceDelete = isMac && e.metaKey && !e.ctrlKey && key === 'Backspace';
    if ((isDeleteKey && !e.altKey) || (isMacBackspaceDelete && !e.altKey)) {
      if (effectiveTargetPaths.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        // Supports Del (Trash), Shift+Del, Ctrl+Shift+Del, Cmd+Shift+Del, Cmd+Backspace, Cmd+Shift+Backspace
        void handleDelete(effectiveTargetPaths, e.shiftKey);
      }
      return;
    }

    if (mod && !e.altKey && !e.shiftKey && lower === 'a') {
      e.preventDefault();
      e.stopPropagation();
      if (orderedPaths.length > 0) {
        setSelectedPaths(new Set(orderedPaths));
        setFocusedPath((prev) => prev ?? orderedPaths[0] ?? null);
        setAnchorPath((prev) => prev ?? orderedPaths[0] ?? null);
      }
      return;
    }

    if (mod && !e.altKey && !e.shiftKey && lower === 'c') {
      if (effectiveTargetPaths.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        handleCopy(effectiveTargetPaths);
      }
      return;
    }

    if (
      ((e.altKey && e.shiftKey && !mod) || (mod && e.altKey && !e.shiftKey)) &&
      lower === 'c'
    ) {
      if (effectiveTargetPaths.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        handleCopyPath(effectiveTargetPaths, false);
      }
      return;
    }

    if (mod && e.altKey && e.shiftKey && lower === 'c') {
      if (effectiveTargetPaths.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        handleCopyPath(effectiveTargetPaths, true);
      }
      return;
    }

    if (mod && !e.altKey && !e.shiftKey && lower === 'x') {
      if (effectiveTargetPaths.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        handleCut(effectiveTargetPaths);
      }
      return;
    }

    if (mod && !e.altKey && !e.shiftKey && lower === 'v') {
      if (clipboard) {
        e.preventDefault();
        e.stopPropagation();
        void handlePaste(getTargetDir());
      }
      return;
    }

    if (mod && !e.altKey && !e.shiftKey && lower === 'd') {
      if (effectiveTargetPaths.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        void handleDuplicate(effectiveTargetPaths);
      }
      return;
    }

    if (key === 'Escape') {
      e.preventDefault();
      if (contextMenu) {
        setContextMenu(null);
      } else if (clipboard?.op === 'cut') {
        setClipboard(null);
      } else if (selectedPaths.size > 1 && focusedPath && entryByPath.has(focusedPath)) {
        selectSingle(focusedPath);
      } else if (selectedPaths.size > 0) {
        clearSelection();
      }
      return;
    }

    // Type-ahead quick jump to matching file/folder name
    if (!mod && !e.altKey && key.length === 1 && !/\s/.test(key) && flatNodes.length > 0) {
      const ta = typeAheadRef.current;
      if (ta.timer) clearTimeout(ta.timer);
      const nextQuery = ta.query + lower;
      ta.query = nextQuery;
      ta.timer = setTimeout(() => {
        ta.query = '';
        ta.timer = null;
      }, 650);

      const currentIdx = focusedPath ? orderedPaths.indexOf(focusedPath) : -1;
      const startIdx = nextQuery.length === 1 ? (currentIdx + 1) % flatNodes.length : Math.max(0, currentIdx);
      for (let offset = 0; offset < flatNodes.length; offset++) {
        const idx = (startIdx + offset) % flatNodes.length;
        const node = flatNodes[idx]!;
        if (node.entry.name.toLowerCase().startsWith(nextQuery)) {
          selectSingle(node.entry.path);
          scrollPathIntoView(node.entry.path);
          break;
        }
      }
    }
  };

  // Native clipboard event fallbacks (ensures macOS Edit menu Copy/Cut/Paste also work)
  const handleNativeCopy = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (inlineAction || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (effectiveTargetPaths.length === 0) return;
    e.preventDefault();
    handleCopy(effectiveTargetPaths);
  };

  const handleNativeCut = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (inlineAction || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (effectiveTargetPaths.length === 0) return;
    e.preventDefault();
    handleCut(effectiveTargetPaths);
  };

  const handleNativePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (inlineAction || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (!clipboard) return;
    e.preventDefault();
    void handlePaste(getTargetDir());
  };

  const readDragPaths = (dt: DataTransfer): string[] => {
    const rawJson = dt.getData(BLAZE_DRAG_MIME);
    if (rawJson) {
      try {
        const parsed = JSON.parse(rawJson);
        if (Array.isArray(parsed)) return parsed.filter((p): p is string => typeof p === 'string');
      } catch {
        // Fallback below
      }
    }
    const plain = dt.getData('text/plain');
    return plain ? [plain] : [];
  };

  const contextTargets = useMemo(() => {
    if (!contextMenu?.entry) return [];
    if (selectedPaths.has(contextMenu.entry.path) && effectiveTargetPaths.length > 0) {
      return effectiveTargetPaths;
    }
    return [contextMenu.entry.path];
  }, [contextMenu, selectedPaths, effectiveTargetPaths]);

  const menuCountSuffix = contextTargets.length > 1 ? ` (${contextTargets.length})` : '';
  const shortcutLabels = {
    copy: isMac ? '⌘C' : 'Ctrl+C',
    cut: isMac ? '⌘X' : 'Ctrl+X',
    paste: isMac ? '⌘V' : 'Ctrl+V',
    duplicate: isMac ? '⌘D' : 'Ctrl+D',
    rename: 'F2',
    trash: isMac ? '⌘⌫' : 'Del',
    deletePerm: isMac ? '⇧⌘⌫' : 'Ctrl+Shift+Del',
  };

  const clampedMenuPos = contextMenu
    ? {
        left: Math.max(8, Math.min(contextMenu.x, (typeof window !== 'undefined' ? window.innerWidth : 1280) - 230)),
        top: Math.max(8, Math.min(contextMenu.y, (typeof window !== 'undefined' ? window.innerHeight : 800) - 360)),
      }
    : null;

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
      }}
    >
      <div
        style={{
          height: 34,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 10px',
          fontSize: 11,
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          color: 'var(--blaze-sidebar-text)',
          borderBottom: '1px solid var(--blaze-border)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span>Explorer</span>
          {visibleSelectedPaths.length > 1 && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 600,
                textTransform: 'none',
                letterSpacing: '0',
                padding: '1px 6px',
                borderRadius: 9999,
                background: 'color-mix(in srgb, var(--blaze-accent) 18%, transparent)',
                color: 'var(--blaze-accent)',
                whiteSpace: 'nowrap',
              }}
            >
              {visibleSelectedPaths.length} selected
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            title="New File"
            onClick={() => workspacePath && void startInlineCreate('newFile', getTargetDir())}
            style={iconBtnStyle}
          >
            <FilePlus size={14} />
          </button>
          <button
            type="button"
            title="New Folder"
            onClick={() => workspacePath && void startInlineCreate('newDir', getTargetDir())}
            style={iconBtnStyle}
          >
            <FolderPlus size={14} />
          </button>
          <button
            type="button"
            title="Refresh"
            onClick={() => workspacePath && void refreshWorkspaceDirs()}
            style={iconBtnStyle}
          >
            <RefreshCw size={13} />
          </button>
          <button
            type="button"
            title="Collapse All Folders"
            onClick={() => collapseAllDirs()}
            style={iconBtnStyle}
          >
            <ChevronsDownUp size={14} />
          </button>
        </div>
      </div>

      <div
        ref={parentRef}
        tabIndex={0}
        role="tree"
        aria-label="File Explorer"
        aria-multiselectable="true"
        onFocus={() => setExplorerFocused(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setExplorerFocused(false);
          }
        }}
        onKeyDown={handleKeyDown}
        onCopy={handleNativeCopy}
        onCut={handleNativeCut}
        onPaste={handleNativePaste}
        onClick={(e) => {
          if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.explorerRoot === 'true') {
            clearSelection();
          }
          setContextMenu(null);
          focusTree();
        }}
        onDragOver={(e) => {
          if (!workspacePath) return;
          if (
            e.dataTransfer.types.includes(BLAZE_DRAG_MIME) ||
            e.dataTransfer.types.includes('text/plain')
          ) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (dragOverPath !== workspacePath) setDragOverPath(workspacePath);
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setDragOverPath(null);
          }
        }}
        onDrop={(e) => {
          if (!workspacePath) return;
          e.preventDefault();
          setDragOverPath(null);
          const dropped = readDragPaths(e.dataTransfer);
          if (dropped.length > 0) {
            void handleDropPaths(dropped, workspacePath);
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          focusTree();
          setContextMenu({ x: e.clientX, y: e.clientY, entry: null });
        }}
        style={{
          flex: 1,
          overflow: 'auto',
          position: 'relative',
          outline: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          boxShadow:
            dragOverPath === workspacePath
              ? 'inset 0 0 0 1px var(--blaze-accent)'
              : 'none',
        }}
      >
        <div
          data-explorer-root="true"
          style={{
            height: `${Math.max(virtualizer.getTotalSize(), 1)}px`,
            minHeight: '100%',
            width: '100%',
            position: 'relative',
          }}
        >
          {virtualizer.getVirtualItems().map((vItem) => {
            const row = treeRows[vItem.index];
            if (!row) return null;

            if (row.kind === 'inlineCreate') {
              return (
                <div
                  key="__inline_create__"
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: `${vItem.size}px`,
                    transform: `translateY(${vItem.start}px)`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    paddingLeft: 8 + row.depth * 14,
                    paddingRight: 8,
                  }}
                >
                  <span style={{ width: 14 }} />
                  <input
                    ref={inlineInputRef}
                    value={inlineAction?.value ?? ''}
                    placeholder={inlineAction?.mode === 'newFile' ? 'New file name...' : 'New folder name...'}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => inlineAction && setInlineAction({ ...inlineAction, value: e.target.value })}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleInlineSubmit();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        cancelInlineAction();
                      }
                    }}
                    onBlur={() => cancelInlineAction()}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      background: 'var(--blaze-bg)',
                      color: 'var(--blaze-text)',
                      border: '1px solid var(--blaze-accent)',
                      borderRadius: 4,
                      padding: '1px 6px',
                      fontSize: 12,
                      outline: 'none',
                    }}
                  />
                </div>
              );
            }

            const { entry, depth } = row;
            const isExpanded = !!expandedDirs[entry.path];
            const isSelected = selectedPaths.has(entry.path);
            const isFocusedRow = focusedPath === entry.path;
            const isOpenTab = activeTabPath === entry.path;
            const isCut = Boolean(cutSet?.has(entry.path));
            const isDropTarget = entry.isDir && dragOverPath === entry.path;
            const isRenaming = inlineAction?.mode === 'rename' && inlineAction.oldPath === entry.path;

            const rowBackground = isDropTarget
              ? 'color-mix(in srgb, var(--blaze-accent) 22%, transparent)'
              : isSelected
              ? explorerFocused
                ? 'color-mix(in srgb, var(--blaze-accent) 18%, var(--blaze-selection))'
                : 'var(--blaze-selection)'
              : isOpenTab
              ? 'color-mix(in srgb, var(--blaze-hover) 70%, transparent)'
              : 'transparent';

            const rowShadow = isDropTarget
              ? 'inset 0 0 0 1px var(--blaze-accent)'
              : isFocusedRow && explorerFocused
              ? 'inset 0 0 0 1px color-mix(in srgb, var(--blaze-accent) 55%, transparent)'
              : isOpenTab && !isSelected
              ? 'inset 2px 0 0 0 var(--blaze-accent)'
              : 'none';

            return (
              <div
                key={entry.path}
                role="treeitem"
                aria-selected={isSelected}
                aria-expanded={entry.isDir ? isExpanded : undefined}
                data-selected={isSelected ? 'true' : 'false'}
                data-drop-target={isDropTarget ? 'true' : 'false'}
                className="blaze-explorer-row"
                draggable={!isRenaming}
                onMouseDown={(e) => {
                  if (e.shiftKey) e.preventDefault();
                }}
                onDragStart={(e) => {
                  const dragTargets = selectedPaths.has(entry.path)
                    ? effectiveTargetPaths
                    : [entry.path];
                  if (!selectedPaths.has(entry.path)) {
                    selectSingle(entry.path);
                  }
                  e.dataTransfer.setData(BLAZE_DRAG_MIME, JSON.stringify(dragTargets));
                  if (!entry.isDir) {
                    e.dataTransfer.setData('text/plain', entry.path);
                  }
                  e.dataTransfer.effectAllowed = 'copyMove';
                }}
                onDragOver={(e) => {
                  if (!entry.isDir) return;
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverPath !== entry.path) setDragOverPath(entry.path);
                }}
                onDragLeave={(e) => {
                  if (!entry.isDir) return;
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setDragOverPath((prev) => (prev === entry.path ? null : prev));
                  }
                }}
                onDrop={(e) => {
                  if (!entry.isDir) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setDragOverPath(null);
                  const dropped = readDragPaths(e.dataTransfer);
                  if (dropped.length > 0) {
                    void handleDropPaths(dropped, entry.path);
                  }
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  setContextMenu(null);
                  focusTree();
                  if (isRenaming) return;

                  const mod = e.metaKey || e.ctrlKey;
                  if (e.shiftKey) {
                    const anchor = anchorPath ?? focusedPath ?? entry.path;
                    const range = computeRangeSelection(orderedPaths, anchor, entry.path);
                    setAnchorPath(anchor);
                    setFocusedPath(entry.path);
                    setSelectedPaths((prev) => {
                      const next = mod ? new Set(prev) : new Set<string>();
                      for (const p of range) next.add(p);
                      return next;
                    });
                    return;
                  }

                  if (mod) {
                    setSelectedPaths((prev) => {
                      const next = new Set(prev);
                      if (next.has(entry.path)) next.delete(entry.path);
                      else next.add(entry.path);
                      return next;
                    });
                    setFocusedPath(entry.path);
                    setAnchorPath(entry.path);
                    return;
                  }

                  selectSingle(entry.path);
                  if (entry.isDir) {
                    void toggleDir(entry.path);
                  } else {
                    void openFile(entry.path, undefined, { preserveFocus: true });
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (isRenaming || entry.isDir) return;
                  selectSingle(entry.path);
                  void openFile(entry.path, undefined, { preserveFocus: false }).then(() => {
                    window.dispatchEvent(new CustomEvent('blaze:focusEditor'));
                  });
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!selectedPaths.has(entry.path)) {
                    selectSingle(entry.path);
                  } else {
                    setFocusedPath(entry.path);
                  }
                  focusTree();
                  setContextMenu({ x: e.clientX, y: e.clientY, entry });
                }}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: `${vItem.size}px`,
                  transform: `translateY(${vItem.start}px)`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  paddingLeft: 8 + depth * 14,
                  paddingRight: 8,
                  borderRadius: 5,
                  cursor: 'pointer',
                  fontSize: 13,
                  opacity: isCut ? 0.45 : 1,
                  background: rowBackground,
                  boxShadow: rowShadow,
                  color: isSelected || isOpenTab ? 'var(--blaze-text)' : 'var(--blaze-sidebar-text)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {entry.isDir ? (
                  <>
                    {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    {isExpanded ? (
                      <FolderOpen size={14} color="var(--blaze-accent)" />
                    ) : (
                      <Folder size={14} color="#94a3b8" />
                    )}
                  </>
                ) : (
                  <>
                    <span style={{ width: 14 }} />
                    <FileIcon name={entry.name} />
                  </>
                )}
                {isRenaming ? (
                  <input
                    ref={inlineInputRef}
                    value={inlineAction.value}
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => e.stopPropagation()}
                    onChange={(e) => setInlineAction({ ...inlineAction, value: e.target.value })}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleInlineSubmit();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        cancelInlineAction();
                      }
                    }}
                    onBlur={() => cancelInlineAction()}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      background: 'var(--blaze-bg)',
                      color: 'var(--blaze-text)',
                      border: '1px solid var(--blaze-accent)',
                      borderRadius: 4,
                      padding: '1px 6px',
                      fontSize: 12,
                      outline: 'none',
                    }}
                  />
                ) : (
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{entry.name}</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {contextMenu && clampedMenuPos && createPortal((
        <div
          ref={contextMenuRef}
          className="glass-surface"
          style={{
            position: 'fixed',
            top: clampedMenuPos.top,
            left: clampedMenuPos.left,
            border: '1px solid var(--blaze-border)',
            borderRadius: 8,
            padding: 4,
            minWidth: 215,
            zIndex: 10000,
            boxShadow: '0 12px 32px rgba(0,0,0,0.35)',
          }}
        >
          <button
            type="button"
            style={menuItemStyle}
            onClick={() => {
              const targetDir = getTargetDir(contextMenu.entry);
              setContextMenu(null);
              void startInlineCreate('newFile', targetDir);
            }}
          >
            <span>New File</span>
          </button>
          <button
            type="button"
            style={menuItemStyle}
            onClick={() => {
              const targetDir = getTargetDir(contextMenu.entry);
              setContextMenu(null);
              void startInlineCreate('newDir', targetDir);
            }}
          >
            <span>New Folder</span>
          </button>
          {clipboard && (
            <button
              type="button"
              style={menuItemStyle}
              onClick={() => {
                const targetDir = getTargetDir(contextMenu.entry);
                setContextMenu(null);
                void handlePaste(targetDir);
              }}
            >
              <span>Paste{clipboard.paths.length > 1 ? ` (${clipboard.paths.length})` : ''}</span>
              <span style={shortcutHint}>{shortcutLabels.paste}</span>
            </button>
          )}
          {contextMenu.entry && (
            <>
              <div style={{ height: 1, background: 'var(--blaze-border)', margin: '3px 4px' }} />
              <button
                type="button"
                style={menuItemStyle}
                onClick={() => {
                  handleCut(contextTargets);
                  setContextMenu(null);
                  focusTree();
                }}
              >
                <span>Cut{menuCountSuffix}</span>
                <span style={shortcutHint}>{shortcutLabels.cut}</span>
              </button>
              <button
                type="button"
                style={menuItemStyle}
                onClick={() => {
                  handleCopy(contextTargets);
                  setContextMenu(null);
                  focusTree();
                }}
              >
                <span>Copy{menuCountSuffix}</span>
                <span style={shortcutHint}>{shortcutLabels.copy}</span>
              </button>
              <button
                type="button"
                style={menuItemStyle}
                onClick={() => {
                  handleCopyPath(contextTargets, false);
                  setContextMenu(null);
                  focusTree();
                }}
              >
                <span>Copy Path{menuCountSuffix}</span>
              </button>
              <button
                type="button"
                style={menuItemStyle}
                onClick={() => {
                  handleCopyPath(contextTargets, true);
                  setContextMenu(null);
                  focusTree();
                }}
              >
                <span>Copy Relative Path{menuCountSuffix}</span>
              </button>
              <div style={{ height: 1, background: 'var(--blaze-border)', margin: '3px 4px' }} />
              {contextTargets.length === 1 && (
                <button
                  type="button"
                  style={menuItemStyle}
                  onClick={() => {
                    const targetEntry = contextMenu.entry!;
                    setContextMenu(null);
                    startRename(targetEntry);
                  }}
                >
                  <span>Rename</span>
                  <span style={shortcutHint}>{shortcutLabels.rename}</span>
                </button>
              )}
              <button
                type="button"
                style={menuItemStyle}
                onClick={() => {
                  setContextMenu(null);
                  void handleDuplicate(contextTargets);
                }}
              >
                <span>Duplicate{menuCountSuffix}</span>
                <span style={shortcutHint}>{shortcutLabels.duplicate}</span>
              </button>
              <button
                type="button"
                style={menuItemStyle}
                onClick={() => {
                  setContextMenu(null);
                  void handleDelete(contextTargets, false);
                }}
              >
                <span>Move to Trash{menuCountSuffix}</span>
                <span style={shortcutHint}>{shortcutLabels.trash}</span>
              </button>
              <button
                type="button"
                style={{ ...menuItemStyle, color: '#f87171' }}
                onClick={() => {
                  setContextMenu(null);
                  void handleDelete(contextTargets, true);
                }}
              >
                <span>Delete Permanently{menuCountSuffix}</span>
                <span style={shortcutHint}>{shortcutLabels.deletePerm}</span>
              </button>
              {contextTargets.length === 1 && (
                <>
                  <div style={{ height: 1, background: 'var(--blaze-border)', margin: '3px 4px' }} />
                  <button
                    type="button"
                    style={menuItemStyle}
                    onClick={() => {
                      window.blazeDesktop?.revealInOS?.(contextMenu.entry!.path);
                      setContextMenu(null);
                      focusTree();
                    }}
                  >
                    <span>Reveal in File Manager</span>
                  </button>
                </>
              )}
            </>
          )}
        </div>
      ), document.body)}
    </div>
  );
}

const iconBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  color: 'var(--blaze-text-muted)',
  cursor: 'pointer',
  padding: 2,
  display: 'inline-flex',
  alignItems: 'center',
};

const menuItemStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  width: '100%',
  textAlign: 'left',
  background: 'transparent',
  border: 'none',
  color: 'var(--blaze-text)',
  padding: '5px 10px',
  fontSize: 12,
  borderRadius: 4,
  cursor: 'pointer',
};

const shortcutHint: React.CSSProperties = {
  fontSize: 11,
  color: 'var(--blaze-text-muted)',
};
