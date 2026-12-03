'use client';

import React, { useEffect, useState } from 'react';
import { FolderOpen, Globe, Maximize2, Minus, Square, Terminal as TerminalIcon, X } from 'lucide-react';
import { useWorkbench } from '../state/workbench';
import { baseName } from '../lib/languages';
import { HelpMenu } from './HelpMenu';

export function Titlebar({ isLightTheme = false }: { isLightTheme?: boolean }) {
  const {
    workspacePath,
    platform,
    bottomPanelOpen,
    activeBottomTab,
    setWorkspace,
    openBrowserTab,
    toggleBottomPanel,
  } = useWorkbench();
  const isMac = platform === 'darwin';
  const [isFullscreen, setIsFullscreen] = useState(false);
  const folderName = workspacePath ? baseName(workspacePath) : 'Blaze';
  const isTerminalActive = bottomPanelOpen && activeBottomTab === 'terminal';

  useEffect(() => {
    if (!isMac) return;
    let active = true;
    void window.blazeDesktop?.isFullscreen?.().then((val) => {
      if (active) setIsFullscreen(Boolean(val));
    });
    const unsub = window.blazeDesktop?.onFullscreenChange?.((val) => {
      setIsFullscreen(Boolean(val));
    });
    return () => {
      active = false;
      unsub?.();
    };
  }, [isMac]);

  const handleOpenFolder = async () => {
    const dir = await window.blazeDesktop?.openFolderDialog?.();
    if (dir) {
      await setWorkspace(dir);
    }
  };

  return (
    <header
      className="drag-region"
      style={{
        height: 34,
        background: 'var(--blaze-titlebar)',
        borderBottom: '1px solid var(--blaze-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingLeft: isMac && !isFullscreen ? 78 : 12,
        paddingRight: isMac ? 12 : 0,
        transition: 'padding-left 150ms ease',
        flexShrink: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontWeight: 600,
            fontSize: 12,
            letterSpacing: '0.02em',
            color: 'var(--blaze-text)',
          }}
        >
          <img
            src={isLightTheme ? '/applogoblaze_light.png' : '/applogoblaze_dark.png'}
            alt="Blaze"
            width={16}
            height={16}
            style={{ borderRadius: 4 }}
          />
          Blaze
        </span>

        <button
          type="button"
          className="no-drag"
          onClick={handleOpenFolder}
          title="Open Folder"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            background: 'transparent',
            border: '1px solid transparent',
            color: 'var(--blaze-text-muted)',
            fontSize: 12,
            padding: '3px 8px',
            borderRadius: 6,
            cursor: 'pointer',
          }}
        >
          <FolderOpen size={13} />
          <span>{folderName}</span>
        </button>

        <button
          type="button"
          className="no-drag"
          onClick={() => openBrowserTab()}
          title="Open Internal Browser"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            background: 'transparent',
            border: '1px solid transparent',
            color: 'var(--blaze-text-muted)',
            fontSize: 12,
            padding: '3px 8px',
            borderRadius: 6,
            cursor: 'pointer',
          }}
        >
          <Globe size={13} />
          <span>Browser</span>
        </button>

        <button
          type="button"
          className="no-drag"
          onClick={() => {
            if (isMac) {
              toggleBottomPanel('terminal');
              return;
            }
            if (!bottomPanelOpen) {
              useWorkbench.setState({ activeBottomTab: 'terminal' });
              toggleBottomPanel();
            } else if (activeBottomTab !== 'terminal') {
              useWorkbench.setState({ activeBottomTab: 'terminal' });
            } else {
              toggleBottomPanel();
            }
          }}
          title="Toggle Terminal (Ctrl+J)"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            background: isTerminalActive ? 'var(--blaze-selection)' : 'transparent',
            border: '1px solid transparent',
            color: isTerminalActive ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
            fontSize: 12,
            padding: '3px 8px',
            borderRadius: 6,
            cursor: 'pointer',
          }}
        >
          <TerminalIcon size={13} />
          <span>Terminal</span>
        </button>

        <HelpMenu isLightTheme={isLightTheme} />
      </div>

      <div style={{ fontSize: 12, color: 'var(--blaze-text-muted)' }}>
        {workspacePath}
      </div>

      {!isMac ? (
        <div className="no-drag" style={{ display: 'flex', height: '100%' }}>
          <button
            type="button"
            aria-label="Toggle Fullscreen"
            title="Toggle Fullscreen (F11)"
            onClick={() => window.blazeDesktop?.toggleFullscreen?.()}
            style={winBtnStyle}
          >
            <Maximize2 size={12} />
          </button>
          <button
            type="button"
            aria-label="Minimize"
            onClick={() => window.blazeDesktop?.minimize?.()}
            style={winBtnStyle}
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            aria-label="Maximize"
            onClick={() => window.blazeDesktop?.maximize?.()}
            style={winBtnStyle}
          >
            <Square size={12} />
          </button>
          <button
            type="button"
            aria-label="Close"
            onClick={() => window.blazeDesktop?.close?.()}
            style={winBtnStyle}
          >
            <X size={14} />
          </button>
        </div>
      ) : (
        <div style={{ width: 60 }} />
      )}
    </header>
  );
}

const winBtnStyle: React.CSSProperties = {
  width: 44,
  height: '100%',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'transparent',
  border: 'none',
  color: 'var(--blaze-text-muted)',
  cursor: 'pointer',
};
