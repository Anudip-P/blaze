'use client';

import React, { useMemo, useRef, useState } from 'react';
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
import { FileIcon } from './FileIcon';

interface FlatNode {
  entry: DirEntry;
  depth: number;
}

export function Explorer() {
  const {
    workspacePath,
    dirCache,
    expandedDirs,
    activeTabPath,
    toggleDir,
    collapseAllDirs,
    openFile,
    loadDir,
    createFile,
    createDir,
    renamePath,
    duplicatePath,
    copyPath,
    deletePath,
  } = useWorkbench();

  const parentRef = useRef<HTMLDivElement>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [clipboard, setClipboard] = useState<{ path: string; op: 'copy' | 'cut' } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    entry: DirEntry | null;
  } | null>(null);
  const [inlineAction, setInlineAction] = useState<{
    mode: 'newFile' | 'newDir' | 'rename';
    targetDir: string;
    oldPath?: string;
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

  const virtualizer = useVirtualizer({
    count: treeRows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 24,
    overscan: 12,
  });

  const startInlineCreate = async (mode: 'newFile' | 'newDir', targetDir: string) => {
    if (!targetDir) return;
    if (targetDir !== workspacePath && !expandedDirs[targetDir]) {
      await toggleDir(targetDir);
    }
    setInlineAction({ mode, targetDir, value: '' });
  };

  const getSelectedNode = () =>
    selectedPath ? flatNodes.find((n) => n.entry.path === selectedPath)?.entry ?? null : null;

  const getSelectedTargetDir = () => {
    const node = getSelectedNode();
    if (node) return node.isDir ? node.path : dirName(node.path);
    return workspacePath;
  };

  const handlePaste = async (destDir: string) => {
    if (!clipboard || !destDir) return;
    if (clipboard.op === 'copy') {
      await copyPath(clipboard.path, destDir);
    } else {
      const dest = joinPath(destDir, baseName(clipboard.path));
      if (dest !== clipboard.path) {
        await renamePath(clipboard.path, dest);
      }
      setClipboard(null);
    }
  };

  const handleInlineSubmit = async () => {
    if (!inlineAction) return;
    const trimmed = inlineAction.value.trim();
    if (!trimmed) {
      setInlineAction(null);
      return;
    }

    if (inlineAction.mode === 'newFile') {
      if (!expandedDirs[inlineAction.targetDir]) {
        await toggleDir(inlineAction.targetDir);
      }
      const created = await createFile(inlineAction.targetDir, trimmed);
      setSelectedPath(created);
    } else if (inlineAction.mode === 'newDir') {
      if (!expandedDirs[inlineAction.targetDir]) {
        await toggleDir(inlineAction.targetDir);
      }
      const created = await createDir(inlineAction.targetDir, trimmed);
      setSelectedPath(created);
    } else if (inlineAction.mode === 'rename' && inlineAction.oldPath) {
      await renamePath(inlineAction.oldPath, joinPath(dirName(inlineAction.oldPath), trimmed));
    }
    setInlineAction(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (inlineAction) return;
    const mod = e.metaKey || e.ctrlKey;
    const selectedEntry = getSelectedNode();

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatNodes.length === 0) return;
      const idx = flatNodes.findIndex((n) => n.entry.path === selectedPath);
      const nextIdx = Math.min(flatNodes.length - 1, idx + 1);
      setSelectedPath(flatNodes[nextIdx]!.entry.path);
      virtualizer.scrollToIndex(nextIdx);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatNodes.length === 0) return;
      const idx = flatNodes.findIndex((n) => n.entry.path === selectedPath);
      const nextIdx = Math.max(0, idx <= 0 ? 0 : idx - 1);
      setSelectedPath(flatNodes[nextIdx]!.entry.path);
      virtualizer.scrollToIndex(nextIdx);
    } else if (e.key === 'ArrowRight' && selectedEntry?.isDir) {
      e.preventDefault();
      if (!expandedDirs[selectedEntry.path]) void toggleDir(selectedEntry.path);
    } else if (e.key === 'ArrowLeft' && selectedEntry) {
      e.preventDefault();
      if (selectedEntry.isDir && expandedDirs[selectedEntry.path]) {
        void toggleDir(selectedEntry.path);
      } else {
        const parent = dirName(selectedEntry.path);
        if (parent && parent !== workspacePath) setSelectedPath(parent);
      }
    } else if (e.key === 'Enter' && selectedEntry) {
      e.preventDefault();
      if (selectedEntry.isDir) void toggleDir(selectedEntry.path);
      else void openFile(selectedEntry.path);
    } else if (e.key === 'F2' && selectedEntry) {
      e.preventDefault();
      setInlineAction({
        mode: 'rename',
        targetDir: dirName(selectedEntry.path),
        oldPath: selectedEntry.path,
        value: selectedEntry.name,
      });
    } else if (e.key === 'Delete' && selectedEntry) {
      e.preventDefault();
      void deletePath(selectedEntry.path, e.shiftKey);
    } else if (mod && e.key.toLowerCase() === 'c' && selectedEntry) {
      e.preventDefault();
      setClipboard({ path: selectedEntry.path, op: 'copy' });
      void navigator.clipboard?.writeText(selectedEntry.path).catch(() => {});
    } else if (mod && e.key.toLowerCase() === 'x' && selectedEntry) {
      e.preventDefault();
      setClipboard({ path: selectedEntry.path, op: 'cut' });
    } else if (mod && e.key.toLowerCase() === 'v' && clipboard) {
      e.preventDefault();
      void handlePaste(getSelectedTargetDir());
    } else if (mod && e.key.toLowerCase() === 'd' && selectedEntry) {
      e.preventDefault();
      void duplicatePath(selectedEntry.path);
    }
  };

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
      }}
      onClick={() => setContextMenu(null)}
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
        <span>Explorer</span>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            title="New File"
            onClick={() => workspacePath && void startInlineCreate('newFile', getSelectedTargetDir())}
            style={iconBtnStyle}
          >
            <FilePlus size={14} />
          </button>
          <button
            type="button"
            title="New Folder"
            onClick={() => workspacePath && void startInlineCreate('newDir', getSelectedTargetDir())}
            style={iconBtnStyle}
          >
            <FolderPlus size={14} />
          </button>
          <button
            type="button"
            title="Refresh"
            onClick={() => workspacePath && void loadDir(workspacePath)}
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
        onKeyDown={handleKeyDown}
        style={{ flex: 1, overflow: 'auto', position: 'relative', outline: 'none' }}
        onContextMenu={(e) => {
          e.preventDefault();
          setContextMenu({ x: e.clientX, y: e.clientY, entry: null });
        }}
      >
        <div
          style={{
            height: `${virtualizer.getTotalSize()}px`,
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
                    autoFocus
                    value={inlineAction?.value ?? ''}
                    placeholder={inlineAction?.mode === 'newFile' ? 'New file name...' : 'New folder name...'}
                    onChange={(e) => inlineAction && setInlineAction({ ...inlineAction, value: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleInlineSubmit();
                      if (e.key === 'Escape') setInlineAction(null);
                    }}
                    onBlur={() => setInlineAction(null)}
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
            const isActive = activeTabPath === entry.path || selectedPath === entry.path;
            const isCut = clipboard?.op === 'cut' && clipboard.path === entry.path;
            const isRenaming = inlineAction?.mode === 'rename' && inlineAction.oldPath === entry.path;

            return (
              <div
                key={entry.path}
                draggable={!isRenaming}
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', entry.path);
                }}
                onDragOver={(e) => {
                  if (entry.isDir) e.preventDefault();
                }}
                onDrop={(e) => {
                  if (!entry.isDir) return;
                  e.preventDefault();
                  const srcPath = e.dataTransfer.getData('text/plain');
                  if (srcPath && srcPath !== entry.path) {
                    void renamePath(srcPath, joinPath(entry.path, baseName(srcPath)));
                  }
                }}
                onClick={() => {
                  setSelectedPath(entry.path);
                  parentRef.current?.focus();
                  if (!isRenaming) {
                    if (entry.isDir) void toggleDir(entry.path);
                    else void openFile(entry.path);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setSelectedPath(entry.path);
                  parentRef.current?.focus();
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
                  opacity: isCut ? 0.5 : 1,
                  background: isActive ? 'var(--blaze-selection)' : 'transparent',
                  color: isActive ? 'var(--blaze-text)' : 'var(--blaze-sidebar-text)',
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
                    autoFocus
                    value={inlineAction.value}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setInlineAction({ ...inlineAction, value: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleInlineSubmit();
                      if (e.key === 'Escape') setInlineAction(null);
                    }}
                    onBlur={() => setInlineAction(null)}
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

      {contextMenu && createPortal((
        <div
          className="glass-surface"
          style={{
            position: 'fixed',
            top: contextMenu.y,
            left: contextMenu.x,
            border: '1px solid var(--blaze-border)',
            borderRadius: 8,
            padding: 4,
            minWidth: 195,
            zIndex: 10000,
            boxShadow: '0 12px 32px rgba(0,0,0,0.35)',
          }}
        >
          <button
            type="button"
            style={menuItemStyle}
            onClick={() => {
              const targetDir = contextMenu.entry?.isDir
                ? contextMenu.entry.path
                : contextMenu.entry
                ? dirName(contextMenu.entry.path)
                : workspacePath;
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
              const targetDir = contextMenu.entry?.isDir
                ? contextMenu.entry.path
                : contextMenu.entry
                ? dirName(contextMenu.entry.path)
                : workspacePath;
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
                const targetDir = contextMenu.entry?.isDir
                  ? contextMenu.entry.path
                  : contextMenu.entry
                  ? dirName(contextMenu.entry.path)
                  : workspacePath;
                void handlePaste(targetDir);
                setContextMenu(null);
              }}
            >
              <span>Paste</span>
              <span style={shortcutHint}>Ctrl+V</span>
            </button>
          )}
          {contextMenu.entry && (
            <>
              <div style={{ height: 1, background: 'var(--blaze-border)', margin: '3px 4px' }} />
              <button
                type="button"
                style={menuItemStyle}
                onClick={() => {
                  setClipboard({ path: contextMenu.entry!.path, op: 'cut' });
                  setContextMenu(null);
                }}
              >
                <span>Cut</span>
                <span style={shortcutHint}>Ctrl+X</span>
              </button>
              <button
                type="button"
                style={menuItemStyle}
                onClick={() => {
                  setClipboard({ path: contextMenu.entry!.path, op: 'copy' });
                  setContextMenu(null);
                }}
              >
                <span>Copy</span>
                <span style={shortcutHint}>Ctrl+C</span>
              </button>
              <button
                type="button"
                style={menuItemStyle}
                onClick={() => {
                  void navigator.clipboard?.writeText(contextMenu.entry!.path).catch(() => {});
                  setContextMenu(null);
                }}
              >
                <span>Copy Path</span>
              </button>
              <div style={{ height: 1, background: 'var(--blaze-border)', margin: '3px 4px' }} />
              <button
                type="button"
                style={menuItemStyle}
                onClick={() => {
                  const e = contextMenu.entry!;
                  setInlineAction({
                    mode: 'rename',
                    targetDir: dirName(e.path),
                    oldPath: e.path,
                    value: e.name,
                  });
                  setContextMenu(null);
                }}
              >
                <span>Rename</span>
                <span style={shortcutHint}>F2</span>
              </button>
              <button
                type="button"
                style={menuItemStyle}
                onClick={() => {
                  void duplicatePath(contextMenu.entry!.path);
                  setContextMenu(null);
                }}
              >
                <span>Duplicate</span>
                <span style={shortcutHint}>Ctrl+D</span>
              </button>
              <button
                type="button"
                style={menuItemStyle}
                onClick={() => {
                  void deletePath(contextMenu.entry!.path, false);
                  setContextMenu(null);
                }}
              >
                <span>Move to Trash</span>
                <span style={shortcutHint}>Del</span>
              </button>
              <button
                type="button"
                style={{ ...menuItemStyle, color: '#f87171' }}
                onClick={() => {
                  void deletePath(contextMenu.entry!.path, true);
                  setContextMenu(null);
                }}
              >
                <span>Delete Permanently</span>
                <span style={shortcutHint}>Shift+Del</span>
              </button>
              <div style={{ height: 1, background: 'var(--blaze-border)', margin: '3px 4px' }} />
              <button
                type="button"
                style={menuItemStyle}
                onClick={() => {
                  window.blazeDesktop?.revealInOS?.(contextMenu.entry!.path);
                  setContextMenu(null);
                }}
              >
                <span>Reveal in File Manager</span>
              </button>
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
