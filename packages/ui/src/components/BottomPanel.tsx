'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Columns2, Plus, Rows2, Trash2, X } from 'lucide-react';
import { useWorkbench, type BottomTab } from '../state/workbench';
import { getDefaultTermCwd, ShellIcon, TerminalPanel, type TermTab } from './TerminalPanel';

const TABS: { id: BottomTab; label: string }[] = [
  { id: 'terminal', label: 'Terminal' },
  { id: 'problems', label: 'Problems' },
];

export function BottomPanel({
  terminalFontSize = 12,
  isLightTheme = false,
}: {
  terminalFontSize?: number;
  isLightTheme?: boolean;
}) {
  const {
    bottomPanelOpen,
    bottomPanelHeight,
    activeBottomTab,
    workspacePath,
    activeTabPath,
    toggleBottomPanel,
  } = useWorkbench();

  const [termTabs, setTermTabs] = useState<TermTab[]>([]);
  const [activeTermTabId, setActiveTermTabId] = useState<string | null>(null);
  const [focusedPaneId, setFocusedPaneId] = useState<string | null>(null);
  const runnerRef = useRef<{ tabId: string; paneId: string } | null>(null);
  const autoCreateRequested = useRef(false);

  useEffect(() => {
    const onRunnerExec = (ev: Event) => {
      const detail = (ev as CustomEvent<{ command?: string; cwd?: string }>).detail;
      if (!detail?.command) return;

      if (!bottomPanelOpen || activeBottomTab !== 'terminal') {
        toggleBottomPanel('terminal');
      }

      const existing =
        runnerRef.current && termTabs.some((t) => t.tabId === runnerRef.current?.tabId)
          ? runnerRef.current
          : null;

      if (existing) {
        setActiveTermTabId(existing.tabId);
        setFocusedPaneId(existing.paneId);
        window.dispatchEvent(
          new CustomEvent('blaze:runnerWrite', {
            detail: { paneId: existing.paneId, command: detail.command },
          })
        );
      } else {
        const tabId = crypto.randomUUID();
        const paneId = crypto.randomUUID();
        const cwd =
          detail.cwd && detail.cwd !== '.' && workspacePath
            ? detail.cwd
            : workspacePath || getDefaultTermCwd(activeTabPath, workspacePath);
        const nextTab: TermTab = {
          tabId,
          direction: 'row',
          panes: [{ paneId, cwd, title: 'Runner' }],
        };
        runnerRef.current = { tabId, paneId };
        setTermTabs((prev) => [...prev, nextTab]);
        setActiveTermTabId(tabId);
        setFocusedPaneId(paneId);
        setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent('blaze:runnerWrite', {
              detail: { paneId, command: detail.command },
            })
          );
        }, 60);
      }
    };

    const onRunnerStop = () => {
      const targetPane = runnerRef.current?.paneId ?? focusedPaneId;
      if (!targetPane) return;
      window.dispatchEvent(
        new CustomEvent('blaze:runnerStopPane', { detail: { paneId: targetPane } })
      );
    };

    window.addEventListener('blaze:runnerExec', onRunnerExec);
    window.addEventListener('blaze:runnerStop', onRunnerStop);
    return () => {
      window.removeEventListener('blaze:runnerExec', onRunnerExec);
      window.removeEventListener('blaze:runnerStop', onRunnerStop);
    };
  }, [activeBottomTab, activeTabPath, bottomPanelOpen, focusedPaneId, termTabs, toggleBottomPanel, workspacePath]);

  const createTermTab = () => {
    const cwd = getDefaultTermCwd(activeTabPath, workspacePath);
    const paneId = crypto.randomUUID();
    const tabId = crypto.randomUUID();
    const nextTab: TermTab = {
      tabId,
      direction: 'row',
      panes: [{ paneId, cwd: cwd || workspacePath, title: 'terminal' }],
    };
    setTermTabs((prev) => [...prev, nextTab]);
    setActiveTermTabId(tabId);
    setFocusedPaneId(paneId);
  };

  const splitActiveTerm = (direction: 'row' | 'column') => {
    if (!activeTermTabId) {
      createTermTab();
      return;
    }
    const cwd = getDefaultTermCwd(activeTabPath, workspacePath);
    const paneId = crypto.randomUUID();
    setTermTabs((prev) =>
      prev.map((t) =>
        t.tabId === activeTermTabId
          ? {
              ...t,
              direction,
              panes: [...t.panes, { paneId, cwd: cwd || workspacePath, title: 'terminal' }],
            }
          : t
      )
    );
    setFocusedPaneId(paneId);
  };

  // Auto-create initial terminal only when panel opens with 0 terminals
  useEffect(() => {
    if (!bottomPanelOpen || activeBottomTab !== 'terminal' || termTabs.length > 0) {
      autoCreateRequested.current = false;
      return;
    }
    // React Strict Mode replays effects on mount. Keep this idempotent because
    // concurrent PTY startup can make Linux node-pty sessions exit with SIGHUP.
    if (!autoCreateRequested.current) {
      autoCreateRequested.current = true;
      createTermTab();
    }
  }, [bottomPanelOpen, activeBottomTab, workspacePath]);

  const killFocusedPane = () => {
    if (!activeTermTabId || !focusedPaneId) return;
    setTermTabs((prev) => {
      const next: TermTab[] = [];
      for (const t of prev) {
        if (t.tabId !== activeTermTabId) {
          next.push(t);
          continue;
        }
        const remaining = t.panes.filter((p) => p.paneId !== focusedPaneId);
        if (remaining.length > 0) next.push({ ...t, panes: remaining });
      }
      if (next.length === 0) {
        setActiveTermTabId(null);
        setFocusedPaneId(null);
        setTimeout(() => toggleBottomPanel(), 0);
      } else if (!next.some((t) => t.tabId === activeTermTabId)) {
        setActiveTermTabId(next[0]?.tabId ?? null);
        setFocusedPaneId(next[0]?.panes[0]?.paneId ?? null);
      }
      return next;
    });
  };

  const activeTermTab = termTabs.find((t) => t.tabId === activeTermTabId);
  const activeShellName = activeTermTab?.panes[0]?.title ?? 'powershell';

  return (
    <section
      style={{
        height: bottomPanelHeight,
        background: 'var(--blaze-panel)',
        borderTop: '1px solid var(--blaze-border)',
        display: bottomPanelOpen ? 'flex' : 'none',
        flexDirection: 'column',
        flexShrink: 0,
      }}
    >
      <div
        style={{
          height: 34,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 10px',
          borderBottom: '1px solid var(--blaze-border)',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', gap: 16, height: '100%' }}>
          {TABS.map((t) => {
            const active = activeBottomTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (activeBottomTab !== t.id) toggleBottomPanel(t.id);
                }}
                style={{
                  background: 'transparent',
                  border: 'none',
                  borderBottom: active ? '2px solid var(--blaze-accent)' : '2px solid transparent',
                  color: active ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: 'pointer',
                  height: '100%',
                  padding: '0 2px',
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {activeBottomTab === 'terminal' && (
            <>
              {termTabs.map((t, i) => {
                const active = t.tabId === activeTermTabId;
                const title = t.panes[0]?.title ?? activeShellName;
                return (
                  <button
                    key={t.tabId}
                    type="button"
                    onClick={() => {
                      setActiveTermTabId(t.tabId);
                      setFocusedPaneId(t.panes[0]?.paneId ?? null);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '2px 7px',
                      borderRadius: 5,
                      border: 'none',
                      background: active ? 'rgba(255,255,255,0.06)' : 'transparent',
                      color: active ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    <ShellIcon name={title} />
                    <span>{termTabs.length > 1 ? `${title} ${i + 1}` : title}</span>
                  </button>
                );
              })}

              <button type="button" title="New Terminal" onClick={createTermTab} style={iconBtnStyle}>
                <Plus size={14} />
              </button>
              <button type="button" title="Split Right (Ctrl+Shift+\)" onClick={() => splitActiveTerm('row')} style={iconBtnStyle}>
                <Columns2 size={14} />
              </button>
              <button type="button" title="Split Down" onClick={() => splitActiveTerm('column')} style={iconBtnStyle}>
                <Rows2 size={14} />
              </button>
              <button type="button" title="Kill Terminal" onClick={killFocusedPane} style={iconBtnStyle}>
                <Trash2 size={14} />
              </button>
              <span style={{ width: 1, height: 14, background: 'var(--blaze-border)', margin: '0 4px' }} />
            </>
          )}

          <button
            type="button"
            onClick={() => toggleBottomPanel()}
            title="Close Panel"
            style={iconBtnStyle}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Keep TerminalPanel mounted so PTY sessions & scrollback persist across tab/panel toggles */}
      <div
        style={{
          flex: 1,
          display: activeBottomTab === 'terminal' ? 'flex' : 'none',
          flexDirection: 'column',
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
        <TerminalPanel
          tabs={termTabs}
          activeTabId={activeTermTabId}
          focusedPaneId={focusedPaneId}
          fontSize={terminalFontSize}
          isLightTheme={isLightTheme}
          onFocusPane={setFocusedPaneId}
          onUpdatePaneTitle={(tabId, paneId, title) => {
            setTermTabs((prev) =>
              prev.map((t) =>
                t.tabId === tabId
                  ? {
                      ...t,
                      panes: t.panes.map((p) => (p.paneId === paneId ? { ...p, title } : p)),
                    }
                  : t
              )
            );
          }}
          onSplitActive={splitActiveTerm}
        />
      </div>

      <div
        style={{
          flex: 1,
          display: activeBottomTab === 'problems' ? 'flex' : 'none',
          padding: 12,
          fontSize: 12,
          color: 'var(--blaze-text-muted)',
        }}
      >
        No problems detected in workspace.
      </div>
    </section>
  );
}

const iconBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  borderRadius: 5,
  color: 'var(--blaze-text-muted)',
  cursor: 'pointer',
  padding: 4,
  display: 'inline-flex',
  alignItems: 'center',
};
