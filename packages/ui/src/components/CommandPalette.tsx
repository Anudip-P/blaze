'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { commandRegistry, formatKeybinding, fuzzyScore } from '../lib/commands';
import { rpc } from '../lib/rpc';
import { baseName } from '../lib/languages';
import { useWorkbench } from '../state/workbench';

interface CommandPaletteProps {
  open: boolean;
  initialQuery: string;
  onClose: () => void;
  onGotoLine?: (line: number) => void;
}

interface PaletteItem {
  id: string;
  label: string;
  detail?: string;
  keybinding?: string;
  action: () => void | Promise<void>;
}

export function CommandPalette({ open, initialQuery, onClose, onGotoLine }: CommandPaletteProps) {
  const { workspacePath, platform, tabs, activeTabPath, openFile } = useWorkbench();
  const [query, setQuery] = useState(initialQuery);
  const [files, setFiles] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    setQuery(initialQuery);
    setSelectedIndex(0);
  }, [initialQuery, open]);

  useEffect(() => {
    if (!open || !workspacePath) return;
    void rpc.request<string[]>('search', 'findFiles', { root: workspacePath }).then(setFiles).catch(() => {});
  }, [open, workspacePath]);

  const activeTab = tabs.find((t) => t.path === activeTabPath);

  const items = useMemo<PaletteItem[]>(() => {
    const trimmed = query.trim();

    // Mode: > commands
    if (trimmed.startsWith('>')) {
      const q = trimmed.slice(1).trim();
      return commandRegistry
        .getAll()
        .map((cmd) => {
          const fullTitle = cmd.category ? `${cmd.category}: ${cmd.title}` : cmd.title;
          const score = fuzzyScore(q, fullTitle) + commandRegistry.getRecencyRank(cmd.id);
          return { cmd, fullTitle, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 50)
        .map((x) => ({
          id: x.cmd.id,
          label: x.fullTitle,
          keybinding: formatKeybinding(x.cmd.keybinding, platform),
          action: () => commandRegistry.execute(x.cmd.id),
        }));
    }

    // Mode: : goto line
    if (trimmed.startsWith(':')) {
      const line = Number(trimmed.slice(1).trim());
      if (!Number.isNaN(line) && line > 0) {
        return [
          {
            id: `goto:${line}`,
            label: `Go to Line ${line}`,
            detail: activeTab?.name,
            action: () => onGotoLine?.(line),
          },
        ];
      }
      return [{ id: 'goto:hint', label: 'Type a line number to jump to...', action: () => {} }];
    }

    // Mode: @ symbols in active file
    if (trimmed.startsWith('@')) {
      const q = trimmed.slice(1).trim();
      if (!activeTab) return [];
      const lines = activeTab.content.split(/\r?\n/);
      const symbols: PaletteItem[] = [];
      const symRegex = /(?:function|class|interface|type|const|let|def|fn|func)\s+([A-Za-z0-9_]+)/;
      for (let i = 0; i < lines.length; i++) {
        const m = symRegex.exec(lines[i]!);
        if (m && m[1]) {
          const score = fuzzyScore(q, m[1]);
          if (score > 0) {
            const lineNum = i + 1;
            symbols.push({
              id: `sym:${lineNum}:${m[1]}`,
              label: m[1],
              detail: `Line ${lineNum}`,
              action: () => onGotoLine?.(lineNum),
            });
          }
        }
      }
      return symbols.slice(0, 50);
    }

    // Mode: default fuzzy files
    return files
      .map((f) => {
        const name = baseName(f);
        const rel = workspacePath && f.startsWith(workspacePath) ? f.slice(workspacePath.length + 1) : f;
        const score = fuzzyScore(trimmed, rel) + (fuzzyScore(trimmed, name) > 0 ? 20 : 0);
        return { f, name, rel, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 60)
      .map((x) => ({
        id: x.f,
        label: x.name,
        detail: x.rel,
        action: () => openFile(x.f),
      }));
  }, [activeTab, files, onGotoLine, openFile, platform, query, workspacePath]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'transparent',
        backdropFilter: 'blur(2px)',
        WebkitBackdropFilter: 'blur(2px)',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-start',
        paddingTop: 54,
        zIndex: 300,
      }}
    >
      <div
        className="glass-surface"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 600,
          maxWidth: '92vw',
          border: '1px solid var(--blaze-border)',
          borderRadius: 6,
          boxShadow: 'none',
          overflow: 'hidden',
        }}
      >
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelectedIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              onClose();
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setSelectedIndex((i) => Math.min(i + 1, Math.max(0, items.length - 1)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setSelectedIndex((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              const item = items[selectedIndex];
              if (item) {
                onClose();
                void item.action();
              }
            }
          }}
          placeholder="Type file name, > command, @ symbol, or : line..."
          style={{
            width: '100%',
            padding: '10px 14px',
            background: 'var(--blaze-bg)',
            color: 'var(--blaze-text)',
            border: 'none',
            borderBottom: '1px solid var(--blaze-border)',
            fontSize: 13,
            outline: 'none',
          }}
        />

        <div style={{ maxHeight: 340, overflowY: 'auto' }}>
          {items.length === 0 ? (
            <div style={{ padding: 14, fontSize: 12, color: 'var(--blaze-text-muted)' }}>
              No matching results
            </div>
          ) : (
            items.map((item, idx) => (
              <div
                key={item.id}
                onClick={() => {
                  onClose();
                  void item.action();
                }}
                onMouseEnter={() => setSelectedIndex(idx)}
                style={{
                  padding: '7px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  cursor: 'pointer',
                  background: idx === selectedIndex ? 'var(--blaze-selection)' : 'transparent',
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span style={{ color: 'var(--blaze-text)', whiteSpace: 'nowrap' }}>
                    {item.label}
                  </span>
                  {item.detail && (
                    <span
                      style={{
                        color: 'var(--blaze-text-muted)',
                        fontSize: 11,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.detail}
                    </span>
                  )}
                </div>
                {item.keybinding && (
                  <kbd
                    style={{
                      background: 'var(--blaze-bg)',
                      border: '1px solid var(--blaze-border)',
                      borderRadius: 4,
                      padding: '1px 6px',
                      fontSize: 11,
                      color: 'var(--blaze-text-muted)',
                      flexShrink: 0,
                    }}
                  >
                    {item.keybinding}
                  </kbd>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
