'use client';

import React, { useEffect } from 'react';
import { dirName } from '../lib/languages';
import { useWorkbench } from '../state/workbench';
import { TerminalPane } from './TerminalPane';

export interface TermSplitPane {
  paneId: string;
  cwd: string;
  title: string;
}

export interface TermTab {
  tabId: string;
  direction: 'row' | 'column';
  panes: TermSplitPane[];
}

export function ShellIcon({ name }: { name: string }) {
  const lower = name.toLowerCase();
  if (lower.includes('powershell') || lower.includes('pwsh')) {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
        <rect x="1" y="2" width="14" height="12" rx="3" fill="#2563eb" fillOpacity="0.22" stroke="#3b82f6" strokeOpacity="0.7" />
        <path d="M4.5 5.5L7.5 8L4.5 10.5" stroke="#60a5fa" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M8.5 10.5H11.5" stroke="#60a5fa" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }
  if (lower.includes('cmd') || lower.includes('command')) {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
        <rect x="1" y="2" width="14" height="12" rx="3" fill="#52525b" fillOpacity="0.28" stroke="#a1a1aa" strokeOpacity="0.6" />
        <text x="8" y="10.2" textAnchor="middle" fill="#e4e4e7" fontSize="6" fontWeight="700" fontFamily="monospace">
          C:\
        </text>
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
      <rect x="1" y="2" width="14" height="12" rx="3" fill="#16a34a" fillOpacity="0.22" stroke="#22c55e" strokeOpacity="0.65" />
      <text x="8" y="10.5" textAnchor="middle" fill="#4ade80" fontSize="7" fontWeight="700" fontFamily="monospace">
        $_
      </text>
    </svg>
  );
}

interface TerminalPanelProps {
  tabs: TermTab[];
  activeTabId: string | null;
  focusedPaneId: string | null;
  fontSize?: number;
  isLightTheme?: boolean;
  onFocusPane: (paneId: string) => void;
  onUpdatePaneTitle: (tabId: string, paneId: string, title: string) => void;
  onSplitActive: (direction: 'row' | 'column') => void;
}

export function TerminalPanel({
  tabs,
  activeTabId,
  focusedPaneId,
  fontSize = 12,
  isLightTheme = false,
  onFocusPane,
  onUpdatePaneTitle,
  onSplitActive,
}: TerminalPanelProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.shiftKey && e.key === '\\') {
        e.preventDefault();
        onSplitActive('row');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTabId]);

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        minWidth: 0,
        minHeight: 0,
        padding: 4,
        background: isLightTheme ? '#f8fafc' : '#0c0c0f',
      }}
    >
      {tabs.map((tab) => {
        const isActive = tab.tabId === activeTabId;
        return (
          <div
            key={tab.tabId}
            style={{
              flex: 1,
              display: isActive ? 'flex' : 'none',
              flexDirection: tab.direction,
              minWidth: 0,
              minHeight: 0,
              gap: 4,
            }}
          >
            {tab.panes.map((pane) => (
              <TerminalPane
                key={pane.paneId}
                paneId={pane.paneId}
                cwd={pane.cwd}
                fontSize={fontSize}
                isLightTheme={isLightTheme}
                focused={isActive && focusedPaneId === pane.paneId}
                onFocus={() => onFocusPane(pane.paneId)}
                onTitleChange={(title) => onUpdatePaneTitle(tab.tabId, pane.paneId, title)}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function getDefaultTermCwd(activeTabPath: string | null, workspacePath: string): string {
  if (activeTabPath && !activeTabPath.startsWith('blaze://')) {
    return dirName(activeTabPath);
  }
  return workspacePath;
}
