'use client';

import React, { useEffect, useState } from 'react';
import { Check, GitBranch } from 'lucide-react';
import { rpc } from '../lib/rpc';
import { useWorkbench } from '../state/workbench';
import { PomodoroWidget } from './PomodoroWidget';
import { LspStatusWidget } from './LspStatusWidget';

export function StatusBar() {
  const { workspacePath, tabs, activeTabPath, cursor, loadDir } = useWorkbench();
  const activeTab = tabs.find((t) => t.path === activeTabPath);

  const [isRepo, setIsRepo] = useState(false);
  const [branch, setBranch] = useState('');
  const [dirtyCount, setDirtyCount] = useState(0);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [branches, setBranches] = useState<string[]>([]);

  const refreshGit = async () => {
    if (!workspacePath) return;
    try {
      const st = await rpc.request<{ isRepo: boolean; branch: string; dirtyCount: number }>('git', 'status');
      setIsRepo(st.isRepo);
      setBranch(st.branch);
      setDirtyCount(st.dirtyCount);
    } catch {
      setIsRepo(false);
    }
  };

  useEffect(() => {
    void refreshGit();
    const unsub = rpc.onEvent((ev) => {
      if (ev.channel === 'fs' && ev.event === 'changed') {
        void refreshGit();
      }
    });
    const onFocus = () => void refreshGit();
    window.addEventListener('focus', onFocus);
    return () => {
      unsub();
      window.removeEventListener('focus', onFocus);
    };
  }, [workspacePath]);

  const openBranchPicker = async () => {
    if (branchMenuOpen) {
      setBranchMenuOpen(false);
      return;
    }
    const res = await rpc.request<{ current: string; branches: string[] }>('git', 'branches');
    setBranches(res.branches);
    setBranch(res.current || branch);
    setBranchMenuOpen(true);
  };

  const switchBranch = async (target: string) => {
    setBranchMenuOpen(false);
    if (target === branch) return;
    await rpc.request('git', 'checkout', { branch: target });
    await refreshGit();
    if (workspacePath) {
      await loadDir(workspacePath);
    }
  };

  return (
    <footer
      style={{
        height: 24,
        background: 'var(--blaze-statusbar)',
        borderTop: '1px solid var(--blaze-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 12px',
        fontSize: 11,
        color: 'var(--blaze-text-muted)',
        flexShrink: 0,
        position: 'relative',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {isRepo && (
          <button
            type="button"
            onClick={() => void openBranchPicker()}
            title="Switch Git Branch"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              background: 'transparent',
              border: 'none',
              borderRadius: 4,
              padding: '1px 6px',
              color: 'var(--blaze-text-muted)',
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            <GitBranch size={12} />
            <span>{branch || 'HEAD'}</span>
            {dirtyCount > 0 && <span style={{ opacity: 0.75 }}>({dirtyCount})</span>}
          </button>
        )}
      </div>

      {branchMenuOpen && (
        <div
          className="glass-surface"
          style={{
            position: 'fixed',
            bottom: 28,
            left: 12,
            minWidth: 190,
            maxHeight: 240,
            overflowY: 'auto',
            border: '1px solid var(--blaze-border)',
            borderRadius: 8,
            padding: 4,
            zIndex: 320,
            boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
          }}
        >
          {branches.length === 0 ? (
            <div style={{ padding: '6px 10px', fontSize: 12, color: 'var(--blaze-text-muted)' }}>
              No branches found
            </div>
          ) : (
            branches.map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => void switchBranch(b)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  width: '100%',
                  textAlign: 'left',
                  background: 'transparent',
                  border: 'none',
                  borderRadius: 5,
                  padding: '5px 8px',
                  fontSize: 12,
                  color: 'var(--blaze-text)',
                  cursor: 'pointer',
                }}
              >
                <span style={{ width: 14, display: 'inline-flex' }}>
                  {b === branch && <Check size={12} />}
                </span>
                <span>{b}</span>
              </button>
            ))
          )}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        {activeTab && activeTab.path !== 'blaze://settings' && (
          <>
            <button
              type="button"
              title="Go to Line (Ctrl+G)"
              onClick={() => window.dispatchEvent(new CustomEvent('blaze:gotoLine'))}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'inherit',
                font: 'inherit',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              Ln {cursor.line}, Col {cursor.col}
            </button>
            <button
              type="button"
              title="Toggle Line Ending (LF / CRLF)"
              onClick={() => useWorkbench.getState().toggleTabEol(activeTab.path)}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'inherit',
                font: 'inherit',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              {activeTab.eol}
            </button>
            <span>
              {activeTab.encoding.toUpperCase()}
              {activeTab.bom ? ' with BOM' : ''}
            </span>
          </>
        )}
        <LspStatusWidget
          language={activeTab && activeTab.path !== 'blaze://settings' && activeTab.path !== 'blaze://browser' ? activeTab.language : undefined}
        />
        <PomodoroWidget />
      </div>
    </footer>
  );
}
