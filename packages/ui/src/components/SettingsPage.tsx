'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  Code2,
  GitBranch,
  Palette,
  Search,
  Terminal,
} from 'lucide-react';
import { rpc } from '../lib/rpc';

export interface ConfigSnapshot {
  appearance: {
    theme: string;
    accent: string;
    fontUI: string;
    fontMono: string;
    fontSize: number;
    translucentSidebar: boolean;
    blurIntensity: 'low' | 'medium' | 'high';
    minimap: boolean;
    minimapRenderCharacters: boolean;
    iconTheme: 'material' | 'minimal';
  };
  editor: {
    tabSize: number;
    insertSpaces: boolean;
    wordWrap: 'off' | 'on' | 'wordWrapColumn' | 'bounded';
    fontLigatures: boolean;
    lineNumbers: 'on' | 'off' | 'relative' | 'interval';
    cursorStyle: 'line' | 'block' | 'underline' | 'line-thin' | 'block-outline' | 'underline-thin';
    cursorBlinking: 'blink' | 'smooth' | 'phase' | 'expand' | 'solid';
    renderWhitespace: 'none' | 'boundary' | 'selection' | 'trailing' | 'all';
    bracketPairColorization: boolean;
    guidesIndentation: boolean;
    smoothScrolling: boolean;
    mouseWheelZoom: boolean;
    autoClosingBrackets: 'always' | 'languageDefined' | 'beforeWhitespace' | 'never';
    autoClosingQuotes: 'always' | 'languageDefined' | 'beforeWhitespace' | 'never';
    formatOnPaste: boolean;
    linkedEditing: boolean;
    folding: boolean;
    formatOnSave: boolean;
    stickyScroll: boolean;
    autosave: 'off' | 'afterDelay' | 'onFocusChange';
    autocomplete?: 'auto' | 'ctrl+space' | 'off';
    diagnosticsStyle: 'squiggles' | 'gutter' | 'none';
    breadcrumbs: boolean;
  };
  terminal: {
    fontSize: number;
    scrollback: number;
  };
  search: {
    respectGitignore: boolean;
    followSymlinks: boolean;
  };
  lsp: {
    autoInstall: 'prompt' | 'always' | 'never';
    enabledServers: string[];
  };
  git: {
    enabled: boolean;
    blame: boolean;
  };
}

type CategoryId = 'editor' | 'appearance' | 'terminal' | 'search' | 'git';

interface SettingField {
  category: CategoryId;
  keyPath: string[];
  label: string;
  description: string;
  type: 'boolean' | 'number' | 'string' | 'select' | 'color';
  options?: string[];
  getValue: (cfg: ConfigSnapshot) => unknown;
}

const NAV_GROUPS: {
  group: string;
  items: { id: CategoryId; label: string; icon: React.ReactNode }[];
}[] = [
  {
    group: 'GENERAL',
    items: [
      { id: 'editor', label: 'Editor', icon: <Code2 size={15} /> },
      { id: 'appearance', label: 'Appearance', icon: <Palette size={15} /> },
      { id: 'terminal', label: 'Terminal', icon: <Terminal size={15} /> },
    ],
  },
  {
    group: 'FEATURES',
    items: [
      { id: 'search', label: 'Search', icon: <Search size={15} /> },
      { id: 'git', label: 'Git', icon: <GitBranch size={15} /> },
    ],
  },
];

const CATEGORY_TITLES: Record<CategoryId, string> = {
  editor: 'Editor',
  appearance: 'Appearance',
  terminal: 'Terminal',
  search: 'Search',
  git: 'Git',
};

const FIELDS: SettingField[] = [
  { category: 'editor', keyPath: ['editor', 'wordWrap'], label: 'Word Wrap', description: 'Controls how lines should wrap in the editor', type: 'select', options: ['off', 'on', 'wordWrapColumn', 'bounded'], getValue: (c) => c.editor.wordWrap },
  { category: 'editor', keyPath: ['editor', 'fontLigatures'], label: 'Font Ligatures', description: 'Enable programming font ligatures (=>, !==, ===)', type: 'boolean', getValue: (c) => c.editor.fontLigatures },
  { category: 'editor', keyPath: ['editor', 'tabSize'], label: 'Tab Size', description: 'Number of spaces per indentation level', type: 'number', getValue: (c) => c.editor.tabSize },
  { category: 'editor', keyPath: ['editor', 'insertSpaces'], label: 'Insert Spaces', description: 'Insert spaces when pressing Tab', type: 'boolean', getValue: (c) => c.editor.insertSpaces },
  { category: 'editor', keyPath: ['editor', 'lineNumbers'], label: 'Line Numbers', description: 'Controls the display of line numbers', type: 'select', options: ['on', 'off', 'relative', 'interval'], getValue: (c) => c.editor.lineNumbers },
  { category: 'editor', keyPath: ['editor', 'cursorStyle'], label: 'Cursor Style', description: 'Controls the editor cursor shape', type: 'select', options: ['line', 'block', 'underline', 'line-thin', 'block-outline', 'underline-thin'], getValue: (c) => c.editor.cursorStyle },
  { category: 'editor', keyPath: ['editor', 'cursorBlinking'], label: 'Cursor Blinking', description: 'Control the cursor animation style', type: 'select', options: ['blink', 'smooth', 'phase', 'expand', 'solid'], getValue: (c) => c.editor.cursorBlinking },
  { category: 'editor', keyPath: ['editor', 'renderWhitespace'], label: 'Render Whitespace', description: 'Controls how whitespace characters are rendered', type: 'select', options: ['none', 'boundary', 'selection', 'trailing', 'all'], getValue: (c) => c.editor.renderWhitespace },
  { category: 'editor', keyPath: ['editor', 'bracketPairColorization'], label: 'Bracket Pair Colorization', description: 'Colorize matching brackets and parentheses', type: 'boolean', getValue: (c) => c.editor.bracketPairColorization },
  { category: 'editor', keyPath: ['editor', 'guidesIndentation'], label: 'Indentation Guides', description: 'Render vertical indentation guide lines', type: 'boolean', getValue: (c) => c.editor.guidesIndentation },
  { category: 'editor', keyPath: ['editor', 'smoothScrolling'], label: 'Smooth Scrolling', description: 'Animate scrolling in the editor', type: 'boolean', getValue: (c) => c.editor.smoothScrolling },
  { category: 'editor', keyPath: ['editor', 'mouseWheelZoom'], label: 'Mouse Wheel Zoom', description: 'Zoom editor font with Ctrl + Mouse Wheel', type: 'boolean', getValue: (c) => c.editor.mouseWheelZoom },
  { category: 'editor', keyPath: ['editor', 'autoClosingBrackets'], label: 'Auto Closing Brackets', description: 'Automatically close brackets after typing opening bracket', type: 'select', options: ['always', 'languageDefined', 'beforeWhitespace', 'never'], getValue: (c) => c.editor.autoClosingBrackets },
  { category: 'editor', keyPath: ['editor', 'autoClosingQuotes'], label: 'Auto Closing Quotes', description: 'Automatically close quotes after typing opening quote', type: 'select', options: ['always', 'languageDefined', 'beforeWhitespace', 'never'], getValue: (c) => c.editor.autoClosingQuotes },
  { category: 'editor', keyPath: ['editor', 'linkedEditing'], label: 'Linked Editing', description: 'Synchronize editing of matching HTML/JSX tags', type: 'boolean', getValue: (c) => c.editor.linkedEditing },
  { category: 'editor', keyPath: ['editor', 'folding'], label: 'Code Folding', description: 'Enable collapsible code folding regions', type: 'boolean', getValue: (c) => c.editor.folding },
  { category: 'editor', keyPath: ['editor', 'formatOnSave'], label: 'Format on Save', description: 'Format file automatically when saving', type: 'boolean', getValue: (c) => c.editor.formatOnSave },
  { category: 'editor', keyPath: ['editor', 'formatOnPaste'], label: 'Format on Paste', description: 'Automatically format pasted code', type: 'boolean', getValue: (c) => c.editor.formatOnPaste },
  { category: 'editor', keyPath: ['editor', 'stickyScroll'], label: 'Sticky Scroll', description: 'Pin nested scope headers at top of editor', type: 'boolean', getValue: (c) => c.editor.stickyScroll },
  { category: 'editor', keyPath: ['editor', 'breadcrumbs'], label: 'Breadcrumbs', description: 'Show file path breadcrumbs above editor', type: 'boolean', getValue: (c) => c.editor.breadcrumbs },
  { category: 'editor', keyPath: ['editor', 'diagnosticsStyle'], label: 'Diagnostics Style', description: 'How LSP diagnostics are displayed', type: 'select', options: ['squiggles', 'gutter', 'none'], getValue: (c) => c.editor.diagnosticsStyle },
  { category: 'editor', keyPath: ['editor', 'autosave'], label: 'Auto Save', description: 'Controls auto save of dirty editors', type: 'select', options: ['off', 'afterDelay', 'onFocusChange'], getValue: (c) => c.editor.autosave },
  { category: 'editor', keyPath: ['editor', 'autocomplete'], label: 'Autocomplete Suggestions', description: 'Show autocomplete automatically while typing, only on Ctrl+Space, or off', type: 'select', options: ['auto', 'ctrl+space', 'off'], getValue: (c) => c.editor.autocomplete ?? 'auto' },

  { category: 'appearance', keyPath: ['appearance', 'theme'], label: 'Color Theme', description: 'Active color theme', type: 'select', options: ['Blaze@dark', 'Blaze@light'], getValue: (c) => c.appearance.theme },
  { category: 'appearance', keyPath: ['appearance', 'accent'], label: 'Accent Color', description: 'Primary UI accent hex color', type: 'color', getValue: (c) => c.appearance.accent },
  { category: 'appearance', keyPath: ['appearance', 'fontSize'], label: 'Font Size', description: 'Editor and UI font size in pixels', type: 'number', getValue: (c) => c.appearance.fontSize },
  { category: 'appearance', keyPath: ['appearance', 'fontMono'], label: 'Monospace Font', description: 'Font family used in editor and terminal', type: 'string', getValue: (c) => c.appearance.fontMono },
  { category: 'appearance', keyPath: ['appearance', 'minimap'], label: 'Editor Minimap', description: 'Show code minimap in editor', type: 'boolean', getValue: (c) => c.appearance.minimap },
  { category: 'appearance', keyPath: ['appearance', 'minimapRenderCharacters'], label: 'Minimap Render Characters', description: 'Render actual characters vs blocks in minimap', type: 'boolean', getValue: (c) => c.appearance.minimapRenderCharacters },
  { category: 'appearance', keyPath: ['appearance', 'translucentSidebar'], label: 'Translucent Sidebar', description: 'Enable vibrancy/mica translucency where supported', type: 'boolean', getValue: (c) => c.appearance.translucentSidebar },
  { category: 'appearance', keyPath: ['appearance', 'iconTheme'], label: 'Icon Theme', description: 'Explorer file icon theme', type: 'select', options: ['material', 'minimal'], getValue: (c) => c.appearance.iconTheme },

  { category: 'terminal', keyPath: ['terminal', 'fontSize'], label: 'Terminal Font Size', description: 'Terminal font size in pixels', type: 'number', getValue: (c) => c.terminal.fontSize },
  { category: 'terminal', keyPath: ['terminal', 'scrollback'], label: 'Terminal Scrollback', description: 'Maximum scrollback lines', type: 'number', getValue: (c) => c.terminal.scrollback },

  { category: 'search', keyPath: ['search', 'respectGitignore'], label: 'Respect .gitignore', description: 'Exclude gitignored files in ripgrep search', type: 'boolean', getValue: (c) => c.search.respectGitignore },
  { category: 'search', keyPath: ['search', 'followSymlinks'], label: 'Follow Symlinks', description: 'Follow symbolic links while searching', type: 'boolean', getValue: (c) => c.search.followSymlinks },

  { category: 'git', keyPath: ['git', 'enabled'], label: 'Git Enabled', description: 'Enable built-in Git integration', type: 'boolean', getValue: (c) => c.git.enabled },
  { category: 'git', keyPath: ['git', 'blame'], label: 'Git Inline Blame', description: 'Show inline git blame annotations', type: 'boolean', getValue: (c) => c.git.blame },
];

export function SettingsPage({
  config,
  onUpdated,
}: {
  config: ConfigSnapshot | null;
  onUpdated: (next: ConfigSnapshot) => void;
}) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'global' | 'workspace'>('global');
  const [category, setCategory] = useState<CategoryId>('editor');
  const [colorPickerOpen, setColorPickerOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = FIELDS.filter((f) => {
      if (!q && f.category !== category) return false;
      if (!q) return true;
      return (
        f.label.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.keyPath.join('.').toLowerCase().includes(q)
      );
    });
    return list.sort((a, b) => {
      const aPin = a.keyPath[0] === 'editor' && a.keyPath[1] === 'autosave';
      const bPin = b.keyPath[0] === 'editor' && b.keyPath[1] === 'autosave';
      if (aPin !== bPin) return aPin ? -1 : 1;
      return a.label.localeCompare(b.label);
    });
  }, [category, query]);

  if (!config) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--blaze-text-muted)' }}>
        Loading settings...
      </div>
    );
  }

  const updateField = async (keyPath: string[], value: unknown) => {
    const next = await rpc.request<ConfigSnapshot>('config', 'update', {
      scope,
      keyPath,
      value,
    });
    onUpdated(next);
  };

  return (
    <div style={{ flex: 1, display: 'flex', minHeight: 0, background: 'var(--blaze-bg)', overflow: 'hidden' }}>
      {/* Left Vertical Navigation */}
      <nav
        style={{
          width: 220,
          borderRight: '1px solid var(--blaze-border)',
          padding: '18px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
          flexShrink: 0,
          overflowY: 'auto',
        }}
      >
        {NAV_GROUPS.map((grp) => (
          <div key={grp.group} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div
              style={{
                fontSize: 10,
                fontWeight: 600,
                letterSpacing: '0.08em',
                color: 'var(--blaze-text-muted)',
                padding: '0 10px 4px',
              }}
            >
              {grp.group}
            </div>
            {grp.items.map((item) => {
              const active = !query.trim() && category === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setCategory(item.id);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '7px 10px',
                    borderRadius: 6,
                    border: 'none',
                    background: active ? 'var(--blaze-selection)' : 'transparent',
                    color: active ? 'var(--blaze-text)' : 'var(--blaze-sidebar-text)',
                    fontSize: 13,
                    fontWeight: active ? 500 : 400,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span style={{ color: active ? 'var(--blaze-accent)' : 'var(--blaze-text-muted)', display: 'inline-flex' }}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Right Content Area */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>
        <div
          style={{
            padding: '16px 32px',
            borderBottom: '1px solid var(--blaze-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 16, fontWeight: 600 }}>
            <span>Settings</span>
            <ChevronRight size={15} color="var(--blaze-text-muted)" />
            <span style={{ color: 'var(--blaze-text-muted)', fontWeight: 400 }}>
              {query.trim() ? 'Search Results' : CATEGORY_TITLES[category]}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search settings..."
              style={{
                width: 240,
                background: 'var(--blaze-tab-active)',
                color: 'var(--blaze-text)',
                border: '1px solid var(--blaze-border)',
                borderRadius: 6,
                padding: '6px 10px',
                fontSize: 12.5,
              }}
            />
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as 'global' | 'workspace')}
              style={dropdownStyle}
            >
              <option value="global">Global</option>
              <option value="workspace">Workspace</option>
            </select>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '8px 32px 40px' }}>
          <div style={{ maxWidth: 740 }}>
            {filtered.map((f) => {
              const val = f.getValue(config);
              return (
                <div key={f.keyPath.join('.')} style={rowStyle}>
                  <div style={{ paddingRight: 20 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--blaze-text)' }}>
                      {f.label}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--blaze-text-muted)', marginTop: 3 }}>
                      {f.description}
                    </div>
                  </div>

                  {f.type === 'boolean' && (
                    <select
                      value={val ? 'true' : 'false'}
                      onChange={(e) => void updateField(f.keyPath, e.target.value === 'true')}
                      style={dropdownStyle}
                    >
                      <option value="true">Enabled</option>
                      <option value="false">Disabled</option>
                    </select>
                  )}

                  {f.type === 'number' && (
                    <input
                      type="number"
                      value={Number(val)}
                      onChange={(e) => void updateField(f.keyPath, Number(e.target.value))}
                      style={dropdownStyle}
                    />
                  )}

                  {f.type === 'string' && (
                    <input
                      type="text"
                      value={String(val)}
                      onChange={(e) => void updateField(f.keyPath, e.target.value)}
                      style={dropdownStyle}
                    />
                  )}

                  {f.type === 'color' && (
                    <div style={{ position: 'relative' }}>
                      <button
                        type="button"
                        onClick={() => setColorPickerOpen((v) => !v)}
                        style={{
                          ...dropdownStyle,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <span
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: 4,
                            background: String(val),
                            border: '1px solid var(--blaze-border)',
                            display: 'inline-block',
                          }}
                        />
                        <span style={{ fontFamily: 'var(--blaze-font-mono)', fontSize: 12 }}>
                          {String(val)}
                        </span>
                      </button>

                      {colorPickerOpen && (
                        <div
                          className="glass-surface"
                          style={{
                            position: 'absolute',
                            right: 0,
                            top: 'calc(100% + 6px)',
                            padding: 12,
                            borderRadius: 6,
                            border: '1px solid var(--blaze-border)',
                            boxShadow: 'none',
                            zIndex: 50,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 10,
                            width: 220,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div
                              style={{
                                width: 28,
                                height: 28,
                                borderRadius: 6,
                                overflow: 'hidden',
                                border: '1px solid var(--blaze-border)',
                                flexShrink: 0,
                                position: 'relative',
                                background: /^#[0-9a-fA-F]{6}$/.test(String(val)) ? String(val) : '#e2f87b',
                              }}
                            >
                              <input
                                type="color"
                                value={/^#[0-9a-fA-F]{6}$/.test(String(val)) ? String(val) : '#e2f87b'}
                                onChange={(e) => void updateField(f.keyPath, e.target.value)}
                                style={{
                                  position: 'absolute',
                                  inset: -6,
                                  width: 40,
                                  height: 40,
                                  opacity: 0,
                                  cursor: 'pointer',
                                }}
                              />
                            </div>
                            <input
                              type="text"
                              value={String(val)}
                              onChange={(e) => void updateField(f.keyPath, e.target.value)}
                              style={{ ...dropdownStyle, minWidth: 0, flex: 1, fontFamily: 'var(--blaze-font-mono)' }}
                            />
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {['#e2f87b', '#ff7a45', '#3b82f6', '#22c55e', '#a855f7', '#ec4899', '#f4f4f5', '#18181b'].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => void updateField(f.keyPath, preset)}
                                style={{
                                  width: 22,
                                  height: 22,
                                  borderRadius: 5,
                                  background: preset,
                                  border: '1px solid var(--blaze-border)',
                                  cursor: 'pointer',
                                }}
                              />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {f.type === 'select' && (
                    <select
                      value={String(val)}
                      onChange={(e) => void updateField(f.keyPath, e.target.value)}
                      style={dropdownStyle}
                    >
                      {f.options?.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })}

          </div>
        </div>
      </div>
    </div>
  );
}

const rowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 20,
  padding: '16px 0',
  borderBottom: '1px solid var(--blaze-border)',
};

const actionBtnStyle: React.CSSProperties = {
  background: 'rgba(255,255,255,0.04)',
  color: 'var(--blaze-text)',
  border: '1px solid var(--blaze-border)',
  borderRadius: 6,
  padding: '6px 12px',
  fontSize: 12,
  cursor: 'pointer',
};

const dropdownStyle: React.CSSProperties = {
  background: 'var(--blaze-tab-active)',
  color: 'var(--blaze-text)',
  border: '1px solid var(--blaze-border)',
  borderRadius: 6,
  padding: '6px 10px',
  fontSize: 12.5,
  minWidth: 160,
  cursor: 'pointer',
};
