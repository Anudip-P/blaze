'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useWorkbench } from '../state/workbench';
import { commandRegistry } from '../lib/commands';
import { rpc } from '../lib/rpc';
import { Titlebar } from './Titlebar';
import { ActivityBar } from './ActivityBar';
import { Explorer } from './Explorer';
import { EditorTabs } from './EditorTabs';
import { MonacoEditorPane } from './MonacoEditorPane';
import { BottomPanel } from './BottomPanel';
import { BlazeRunnerOverlay } from './BlazeRunnerOverlay';
import { StatusBar } from './StatusBar';
import { CommandPalette } from './CommandPalette';
import { SearchPanel } from './SearchPanel';
import { type ConfigSnapshot } from './SettingsPage';
import { LspModal } from './LspModal';
import { GitPanel } from './GitPanel';

function getHexLuminance(hex: string): number | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const raw = m[1]!;
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function Workbench() {
  const {
    sidebarOpen,
    sidebarWidth,
    activeSidebarView,
    errorToast,
    connect,
    setSidebarWidth,
    setBottomPanelHeight,
    toggleSidebar,
    toggleBottomPanel,
    saveTab,
    closeTab,
    reopenClosedTab,
    activeTabPath,
    splitTabPath,
    openInSplit,
    closeSplit,
    openFile,
    clearToast,
  } = useWorkbench();

  const draggingSidebar = useRef(false);
  const draggingBottom = useRef(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [lspOpen, setLspOpen] = useState(false);
  const [config, setConfig] = useState<ConfigSnapshot | null>(null);
  const [dropZone, setDropZone] = useState<'main' | 'split' | null>(null);

  const applyThemeAndConfig = async (cfg: ConfigSnapshot) => {
    setConfig(cfg);
    const root = document.documentElement;
    root.style.setProperty('--blaze-font-ui', cfg.appearance.fontUI);
    root.style.setProperty('--blaze-font-mono', cfg.appearance.fontMono);
    root.style.setProperty('--blaze-font-size', `${cfg.appearance.fontSize}px`);
    const isLight = cfg.appearance.theme === 'Blaze@light';
    const translucent = Boolean(cfg.appearance.translucentSidebar);
    window.blazeDesktop?.setTranslucency?.(translucent, isLight);
    document.documentElement.style.background = translucent ? 'transparent' : '';
    document.body.style.background = translucent ? 'transparent' : '';
    try {
      const theme = await rpc.request<{
        colors: Record<string, string>;
      }>('config', 'getTheme', { id: cfg.appearance.theme });
      if (theme?.colors) {
        root.style.setProperty('--blaze-bg', theme.colors.bg ?? '#09090b');
        root.style.setProperty(
          '--blaze-sidebar',
          translucent
            ? isLight
              ? 'rgba(255, 255, 255, 0.82)'
              : 'rgba(15, 15, 18, 0.72)'
            : theme.colors.sidebar ?? '#0f0f12'
        );
        root.style.setProperty(
          '--blaze-activitybar',
          translucent
            ? isLight
              ? 'rgba(248, 250, 252, 0.80)'
              : 'rgba(9, 9, 11, 0.65)'
            : theme.colors.activitybar ?? theme.colors.bg ?? '#09090b'
        );
        root.style.setProperty(
          '--blaze-titlebar',
          translucent
            ? isLight
              ? 'rgba(248, 250, 252, 0.82)'
              : 'rgba(9, 9, 11, 0.65)'
            : theme.colors.titlebar ?? theme.colors.bg ?? '#09090b'
        );
        root.style.setProperty('--blaze-panel', theme.colors.panel ?? theme.colors.bg ?? '#0c0c0f');
        const resolvedAccent = (() => {
          const raw = cfg.appearance.accent || theme.colors.accent || '#e2f87b';
          const lum = getHexLuminance(raw);
          if (lum === null) return raw;
          if (isLight && lum > 0.45) return theme.colors.accent || '#18181b';
          if (!isLight && lum < 0.18) return theme.colors.accent || '#e2f87b';
          return raw;
        })();
        const accentLum = getHexLuminance(resolvedAccent);
        root.style.setProperty('--blaze-accent', resolvedAccent);
        root.style.setProperty('--blaze-accent-fg', accentLum !== null && accentLum < 0.45 ? '#ffffff' : '#09090b');
        root.style.setProperty('--blaze-tab-active', theme.colors['tab.active'] ?? '#111114');
        root.style.setProperty('--blaze-tab-inactive', theme.colors['tab.inactive'] ?? theme.colors.sidebar ?? '#0c0c0f');
        root.style.setProperty('--blaze-statusbar', theme.colors.statusbar ?? '#09090b');
        if (theme.colors.text) root.style.setProperty('--blaze-text', theme.colors.text);
        if (theme.colors.textMuted) root.style.setProperty('--blaze-text-muted', theme.colors.textMuted);
        if (theme.colors.sidebarText) root.style.setProperty('--blaze-sidebar-text', theme.colors.sidebarText);
        if (theme.colors.border) root.style.setProperty('--blaze-border', theme.colors.border);
        if (theme.colors.hover) root.style.setProperty('--blaze-hover', theme.colors.hover);
        if (theme.colors.selection) root.style.setProperty('--blaze-selection', theme.colors.selection);
        root.style.setProperty(
          '--blaze-glass-bg',
          cfg.appearance.theme === 'Blaze@light'
            ? 'rgba(255, 255, 255, 0.84)'
            : 'rgba(18, 18, 22, 0.80)'
        );
      }
    } catch {
      // Ignore if core not yet connected
    }
  };

  useEffect(() => {
    return rpc.onEvent((ev) => {
      if (ev.channel === 'config' && ev.event === 'updated') {
        void applyThemeAndConfig(ev.data as ConfigSnapshot);
      } else if (ev.channel === 'config' && ev.event === 'themesUpdated') {
        void rpc.request<ConfigSnapshot>('config', 'get').then(applyThemeAndConfig).catch(() => {});
      } else if (ev.channel === 'config' && ev.event === 'themeError') {
        const errData = ev.data as { file: string; error: string };
        useWorkbench.setState({ errorToast: `Invalid theme (${errData.file}): ${errData.error}` });
      }
    });
  }, []);

  useEffect(() => {
    commandRegistry.registerMany([
      {
        id: 'workbench.action.files.openFolder',
        title: 'Open Folder',
        category: 'File',
        keybinding: 'Mod+O',
        run: async () => {
          const dir = await window.blazeDesktop?.openFolderDialog?.();
          if (dir) await useWorkbench.getState().setWorkspace(dir);
        },
      },
      {
        id: 'workbench.action.files.save',
        title: 'Save',
        category: 'File',
        keybinding: 'Mod+S',
        run: () => useWorkbench.getState().saveTab(),
      },
      {
        id: 'workbench.action.closeActiveEditor',
        title: 'Close Editor',
        category: 'View',
        keybinding: 'Mod+W',
        run: () => {
          const p = useWorkbench.getState().activeTabPath;
          if (p) useWorkbench.getState().closeTab(p);
        },
      },
      {
        id: 'workbench.action.reopenClosedEditor',
        title: 'Reopen Closed Editor',
        category: 'View',
        keybinding: 'Mod+Shift+T',
        run: () => useWorkbench.getState().reopenClosedTab(),
      },
      {
        id: 'workbench.action.toggleSidebarVisibility',
        title: 'Toggle Primary Side Bar',
        category: 'View',
        keybinding: 'Mod+B',
        run: () => useWorkbench.getState().toggleSidebar(),
      },
      {
        id: 'workbench.action.togglePanel',
        title: 'Toggle Bottom Panel',
        category: 'View',
        keybinding: 'Mod+J',
        run: () => useWorkbench.getState().toggleBottomPanel(),
      },
      {
        id: 'workbench.action.terminal.toggleTerminal',
        title: 'Toggle Terminal',
        category: 'Terminal',
        keybinding: 'Mod+`',
        run: () => useWorkbench.getState().toggleBottomPanel('terminal'),
      },
      {
        id: 'workbench.action.findInFiles',
        title: 'Find in Files',
        category: 'Search',
        keybinding: 'Mod+Shift+F',
        run: () => useWorkbench.getState().toggleSidebar('search'),
      },
      {
        id: 'workbench.action.quickOpen',
        title: 'Quick Open File',
        category: 'Go',
        keybinding: 'Mod+P',
        run: () => {
          setPaletteQuery('');
          setPaletteOpen(true);
        },
      },
      {
        id: 'workbench.action.showCommands',
        title: 'Show All Commands',
        category: 'View',
        keybinding: 'Mod+Shift+P',
        run: () => {
          setPaletteQuery('>');
          setPaletteOpen(true);
        },
      },
      {
        id: 'workbench.action.keybindingsCheatSheet',
        title: 'Cheat Sheet',
        category: 'Keybindings',
        run: () => {
          const html = commandRegistry.generateCheatSheetHtml(useWorkbench.getState().platform);
          const blob = new Blob([html], { type: 'text/html' });
          window.open(URL.createObjectURL(blob), '_blank');
        },
      },
      {
        id: 'lsp.installServer',
        title: 'Install / Manage Language Servers',
        category: 'LSP',
        run: () => setLspOpen(true),
      },
      {
        id: 'editor.action.formatDocument',
        title: 'Format Document',
        category: 'Editor',
        keybinding: 'Shift+Alt+F',
        run: async () => {
          const st = useWorkbench.getState();
          const tab = st.tabs.find((t) => t.path === st.activeTabPath);
          if (!tab) return;
          const res = await rpc.request<{ content: string }>('lsp', 'format', {
            path: tab.path,
            content: tab.content,
            languageId: tab.language,
          });
          if (typeof res.content === 'string' && res.content !== tab.content) {
            st.updateTabContent(tab.path, res.content);
          }
        },
      },
      {
        id: 'editor.action.toggleWordWrap',
        title: 'Toggle Word Wrap',
        category: 'View',
        keybinding: 'Alt+Z',
        run: async () => {
          const current = config?.editor.wordWrap ?? 'off';
          const nextWrap = current === 'off' ? 'on' : 'off';
          const updated = await rpc.request<ConfigSnapshot>('config', 'update', {
            scope: 'global',
            keyPath: ['editor', 'wordWrap'],
            value: nextWrap,
          });
          await applyThemeAndConfig(updated);
        },
      },
      {
        id: 'workbench.action.openSettings',
        title: 'Open Settings',
        category: 'Preferences',
        keybinding: 'Mod+,',
        run: () => useWorkbench.getState().openSettingsTab(),
      },
      {
        id: 'workbench.action.openBrowser',
        title: 'Open Internal Browser',
        category: 'View',
        run: () => useWorkbench.getState().openBrowserTab(),
      },
      {
        id: 'workbench.action.livePreview',
        title: 'Start Live Preview (HTTP)',
        category: 'Live Preview',
        run: async () => {
          const res = await rpc.request<{ url: string }>('sys', 'startPreview');
          useWorkbench.getState().openBrowserTab(res.url);
        },
      },
      {
        id: 'workbench.action.reloadWindow',
        title: 'Reload Window',
        category: 'Developer',
        run: () => window.location.reload(),
      },
      {
        id: 'editor.action.gotoLine',
        title: 'Go to Line...',
        category: 'Go',
        keybinding: 'Mod+G',
        run: () => {
          setPaletteQuery(':');
          setPaletteOpen(true);
        },
      },
      {
        id: 'workbench.action.splitEditor',
        title: 'View: Split Editor Right',
        category: 'View',
        keybinding: 'Mod+\\',
        run: () => void useWorkbench.getState().openInSplit(),
      },
      {
        id: 'workbench.action.closeSplit',
        title: 'View: Close Split Editor',
        category: 'View',
        run: () => useWorkbench.getState().closeSplit(),
      },
    ]);
  }, []);

  useEffect(() => {
    void connect().then(async () => {
      const initialFile = new URL(window.location.href).searchParams.get('file');
      if (initialFile) await useWorkbench.getState().openFile(initialFile).catch(() => {});
      try {
        const cfg = await rpc.request<ConfigSnapshot>('config', 'get');
        await applyThemeAndConfig(cfg);
      } catch {
        // Ignore
      }
    });
  }, [connect]);

  // Persist session tabs & layout
  useEffect(() => {
    const unsub = useWorkbench.subscribe((s) => {
      if (!s.workspacePath) return;
      try {
        localStorage.setItem(
          `blaze:session:${s.workspacePath}`,
          JSON.stringify({
            openPaths: s.tabs.map((t) => t.path),
            activeTabPath: s.activeTabPath,
            sidebarOpen: s.sidebarOpen,
            sidebarWidth: s.sidebarWidth,
            bottomPanelOpen: s.bottomPanelOpen,
            bottomPanelHeight: s.bottomPanelHeight,
          })
        );
      } catch {
        // Ignore storage quota errors
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'z' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        void commandRegistry.execute('editor.action.toggleWordWrap');
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;

      if (e.key === ',') {
        e.preventDefault();
        useWorkbench.getState().openSettingsTab();
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPaletteQuery(e.shiftKey ? '>' : '');
        setPaletteOpen(true);
      } else if (e.key.toLowerCase() === 'f' && e.shiftKey) {
        e.preventDefault();
        toggleSidebar('search');
      } else if (e.key.toLowerCase() === 'j') {
        e.preventDefault();
        toggleBottomPanel();
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveTab();
      } else if (e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
      } else if (e.key === '`') {
        e.preventDefault();
        toggleBottomPanel();
      } else if (e.key.toLowerCase() === 'w' && !e.shiftKey) {
        if (activeTabPath) {
          e.preventDefault();
          closeTab(activeTabPath);
        }
      } else if (e.key.toLowerCase() === 't' && e.shiftKey) {
        e.preventDefault();
        void reopenClosedTab();
      } else if (e.key.toLowerCase() === 'g' && !e.shiftKey) {
        e.preventDefault();
        setPaletteQuery(':');
        setPaletteOpen(true);
      } else if (e.key === '\\' && !e.shiftKey) {
        e.preventDefault();
        void openInSplit();
      }
    };

    const onGotoLine = () => {
      setPaletteQuery(':');
      setPaletteOpen(true);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blaze:gotoLine', onGotoLine);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blaze:gotoLine', onGotoLine);
    };
  }, [activeTabPath, closeTab, openInSplit, reopenClosedTab, saveTab, toggleBottomPanel, toggleSidebar]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (draggingSidebar.current) {
        setSidebarWidth(e.clientX - 46);
      }
      if (draggingBottom.current) {
        const h = window.innerHeight - 24 - e.clientY;
        setBottomPanelHeight(h);
      }
    };
    const onUp = () => {
      draggingSidebar.current = false;
      draggingBottom.current = false;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [setBottomPanelHeight, setSidebarWidth]);

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        background: config?.appearance.translucentSidebar ? 'transparent' : 'var(--blaze-bg)',
        overflow: 'hidden',
      }}
    >
      <Titlebar isLightTheme={config?.appearance.theme === 'Blaze@light'} />

      <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
        <ActivityBar onOpenSettings={() => useWorkbench.getState().openSettingsTab()} />

        {sidebarOpen && (
          <>
            <aside
              style={{
                width: sidebarWidth,
                background: 'var(--blaze-sidebar)',
                backdropFilter: config?.appearance.translucentSidebar ? 'saturate(180%) blur(20px)' : 'none',
                WebkitBackdropFilter: config?.appearance.translucentSidebar ? 'saturate(180%) blur(20px)' : 'none',
                borderRight: '1px solid var(--blaze-border)',
                display: 'flex',
                flexDirection: 'column',
                flexShrink: 0,
                overflow: 'hidden',
              }}
            >
              {activeSidebarView === 'explorer' && <Explorer />}
              {activeSidebarView === 'search' && <SearchPanel />}
              {activeSidebarView === 'git' && <GitPanel />}
            </aside>
            <div
              onMouseDown={() => {
                draggingSidebar.current = true;
              }}
              style={{
                width: 4,
                marginLeft: -2,
                marginRight: -2,
                zIndex: 10,
                cursor: 'col-resize',
                background: 'transparent',
                flexShrink: 0,
              }}
            />
          </>
        )}

        <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, background: 'var(--blaze-bg)' }}>
          <EditorTabs />
          {config && (
            <div
              style={{ flex: 1, minHeight: 0, display: 'flex', position: 'relative' }}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes('text/plain')) return;
                e.preventDefault();
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = (e.clientX - rect.left) / Math.max(1, rect.width);
                setDropZone(ratio > 0.7 ? 'split' : 'main');
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDropZone(null);
                }
              }}
              onDrop={(e) => {
                const filePath = e.dataTransfer.getData('text/plain');
                const zone = dropZone;
                setDropZone(null);
                if (!filePath) return;
                e.preventDefault();
                if (zone === 'split') {
                  void openInSplit(filePath);
                } else {
                  void openFile(filePath, 1);
                }
              }}
            >
              <MonacoEditorPane group={1} config={config} onConfigUpdated={(next) => void applyThemeAndConfig(next)} />
              {splitTabPath && (
                <>
                  <div style={{ width: 1, background: 'var(--blaze-border)', flexShrink: 0 }} />
                  <MonacoEditorPane group={2} config={config} onConfigUpdated={(next) => void applyThemeAndConfig(next)} />
                </>
              )}
              {dropZone && (
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    right: 0,
                    left: dropZone === 'split' ? '70%' : 0,
                    background: 'color-mix(in srgb, var(--blaze-accent) 14%, transparent)',
                    border: '2px dashed var(--blaze-accent)',
                    pointerEvents: 'none',
                    zIndex: 25,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--blaze-text)',
                  }}
                >
                  {dropZone === 'split' ? 'Drop to Split Right' : 'Drop to Open'}
                </div>
              )}
            </div>
          )}

          <div
            onMouseDown={() => {
              draggingBottom.current = true;
            }}
            style={{
              height: 4,
              marginTop: -2,
              marginBottom: -2,
              zIndex: 10,
              cursor: 'row-resize',
              background: 'transparent',
              flexShrink: 0,
            }}
          />

          {config && (
            <BottomPanel
              terminalFontSize={config.terminal.fontSize}
              isLightTheme={config.appearance.theme === 'Blaze@light'}
            />
          )}
        </main>
      </div>

      <StatusBar />

      <BlazeRunnerOverlay />

      <CommandPalette
        open={paletteOpen}
        initialQuery={paletteQuery}
        onClose={() => setPaletteOpen(false)}
        onGotoLine={(line) => window.dispatchEvent(new CustomEvent('blaze:revealLine', { detail: { line } }))}
      />

      <LspModal open={lspOpen} onClose={() => setLspOpen(false)} />

      {errorToast && (
        <div
          onClick={clearToast}
          style={{
            position: 'fixed',
            bottom: 36,
            right: 16,
            background: 'var(--blaze-panel)',
            border: '1px solid var(--blaze-border)',
            color: 'var(--blaze-text)',
            padding: '8px 12px',
            borderRadius: 6,
            fontSize: 12,
            zIndex: 200,
            cursor: 'pointer',
            maxWidth: 380,
          }}
        >
          {errorToast}
        </div>
      )}
    </div>
  );
}
