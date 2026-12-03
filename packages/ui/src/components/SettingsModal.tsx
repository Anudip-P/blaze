'use client';

import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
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
  };
  git: {
    enabled: boolean;
    blame: boolean;
  };
}

interface SettingField {
  category: 'editor' | 'appearance' | 'terminal' | 'search' | 'lsp' | 'git';
  keyPath: string[];
  label: string;
  description: string;
  type: 'boolean' | 'number' | 'string' | 'select';
  options?: string[];
  getValue: (cfg: ConfigSnapshot) => unknown;
}

const FIELDS: SettingField[] = [
  // Editor
  { category: 'editor', keyPath: ['editor', 'wordWrap'], label: 'Word Wrap', description: 'Controls how lines should wrap', type: 'select', options: ['off', 'on', 'wordWrapColumn', 'bounded'], getValue: (c) => c.editor.wordWrap },
  { category: 'editor', keyPath: ['editor', 'fontLigatures'], label: 'Font Ligatures', description: 'Enable programming font ligatures (e.g. =>, !==, ===)', type: 'boolean', getValue: (c) => c.editor.fontLigatures },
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
  { category: 'editor', keyPath: ['editor', 'autocomplete'], label: 'Autocomplete Suggestions', description: 'Auto while typing, Ctrl+Space only, or off', type: 'select', options: ['auto', 'ctrl+space', 'off'], getValue: (c) => c.editor.autocomplete ?? 'auto' },
  { category: 'editor', keyPath: ['editor', 'breadcrumbs'], label: 'Breadcrumbs', description: 'Show file path breadcrumbs above editor', type: 'boolean', getValue: (c) => c.editor.breadcrumbs },
  { category: 'editor', keyPath: ['editor', 'diagnosticsStyle'], label: 'Diagnostics Style', description: 'How LSP diagnostics are displayed', type: 'select', options: ['squiggles', 'gutter', 'none'], getValue: (c) => c.editor.diagnosticsStyle },
  { category: 'editor', keyPath: ['editor', 'autosave'], label: 'Auto Save', description: 'Controls auto save of dirty editors', type: 'select', options: ['off', 'afterDelay', 'onFocusChange'], getValue: (c) => c.editor.autosave },

  // Appearance
  { category: 'appearance', keyPath: ['appearance', 'theme'], label: 'Color Theme', description: 'Active JSON theme ID (blaze-dark, blaze-light, midnight)', type: 'string', getValue: (c) => c.appearance.theme },
  { category: 'appearance', keyPath: ['appearance', 'accent'], label: 'Accent Color', description: 'Primary UI accent hex color', type: 'string', getValue: (c) => c.appearance.accent },
  { category: 'appearance', keyPath: ['appearance', 'fontSize'], label: 'Font Size', description: 'Editor and UI font size in pixels', type: 'number', getValue: (c) => c.appearance.fontSize },
  { category: 'appearance', keyPath: ['appearance', 'fontMono'], label: 'Monospace Font', description: 'Font family used in editor and terminal', type: 'string', getValue: (c) => c.appearance.fontMono },
  { category: 'appearance', keyPath: ['appearance', 'minimap'], label: 'Editor Minimap', description: 'Show code minimap in Monaco', type: 'boolean', getValue: (c) => c.appearance.minimap },
  { category: 'appearance', keyPath: ['appearance', 'translucentSidebar'], label: 'Translucent Sidebar', description: 'Enable vibrancy/mica translucency where supported', type: 'boolean', getValue: (c) => c.appearance.translucentSidebar },
  { category: 'appearance', keyPath: ['appearance', 'iconTheme'], label: 'Icon Theme', description: 'Explorer file icon theme', type: 'select', options: ['material', 'minimal'], getValue: (c) => c.appearance.iconTheme },

  // Terminal
  { category: 'terminal', keyPath: ['terminal', 'fontSize'], label: 'Terminal Font Size', description: 'Terminal font size in pixels', type: 'number', getValue: (c) => c.terminal.fontSize },
  { category: 'terminal', keyPath: ['terminal', 'scrollback'], label: 'Terminal Scrollback', description: 'Maximum scrollback lines', type: 'number', getValue: (c) => c.terminal.scrollback },

  // Search
  { category: 'search', keyPath: ['search', 'respectGitignore'], label: 'Respect .gitignore', description: 'Exclude gitignored files in ripgrep search', type: 'boolean', getValue: (c) => c.search.respectGitignore },
  { category: 'search', keyPath: ['search', 'followSymlinks'], label: 'Follow Symlinks', description: 'Follow symbolic links while searching', type: 'boolean', getValue: (c) => c.search.followSymlinks },

  // LSP
  { category: 'lsp', keyPath: ['lsp', 'autoInstall'], label: 'LSP Auto Install', description: 'Behavior when opening a file without an LSP server', type: 'select', options: ['prompt', 'always', 'never'], getValue: (c) => c.lsp.autoInstall },

  // Git
  { category: 'git', keyPath: ['git', 'enabled'], label: 'Git Enabled', description: 'Enable built-in Git integration', type: 'boolean', getValue: (c) => c.git.enabled },
  { category: 'git', keyPath: ['git', 'blame'], label: 'Git Inline Blame', description: 'Show inline git blame annotations', type: 'boolean', getValue: (c) => c.git.blame },
];

const CATEGORIES = ['all', 'editor', 'appearance', 'terminal', 'search', 'lsp', 'git'] as const;

export function SettingsModal({
  open,
  config,
  onClose,
  onUpdated,
}: {
  open: boolean;
  config: ConfigSnapshot | null;
  onClose: () => void;
  onUpdated: (next: ConfigSnapshot) => void;
}) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'global' | 'workspace'>('global');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FIELDS.filter((f) => {
      if (category !== 'all' && f.category !== category) return false;
      if (!q) return true;
      return (
        f.label.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.keyPath.join('.').toLowerCase().includes(q)
      );
    });
  }, [category, query]);

  if (!open || !config) return null;

  const updateField = async (keyPath: string[], value: unknown) => {
    const next = await rpc.request<ConfigSnapshot>('config', 'update', {
      scope,
      keyPath,
      value,
    });
    onUpdated(next);
  };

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
        alignItems: 'center',
        zIndex: 350,
      }}
    >
      <div
        className="glass-surface"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 760,
          maxWidth: '94vw',
          height: '82vh',
          border: '1px solid var(--blaze-border)',
          borderRadius: 6,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: 'none',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderBottom: '1px solid var(--blaze-border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontWeight: 600, fontSize: 15 }}>Settings</span>
            <button type="button" onClick={() => setScope('global')} style={scopeBtn(scope === 'global')}>
              User (Global)
            </button>
            <button type="button" onClick={() => setScope('workspace')} style={scopeBtn(scope === 'workspace')}>
              Workspace
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              borderRadius: 6,
              padding: 4,
              color: 'var(--blaze-text-muted)',
              cursor: 'pointer',
              display: 'inline-flex',
            }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--blaze-border)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search settings (word wrap, ligatures, cursor, minimap, tab size...)"
            style={{
              width: '100%',
              background: '#09090b',
              color: 'var(--blaze-text)',
              border: '1px solid var(--blaze-border)',
              borderRadius: 6,
              padding: '7px 10px',
              fontSize: 13,
              outline: 'none',
            }}
          />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                style={{
                  ...scopeBtn(category === cat),
                  textTransform: 'capitalize',
                }}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {filtered.map((f) => {
            const val = f.getValue(config);
            return (
              <div
                key={f.keyPath.join('.')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 16,
                  padding: '10px 12px',
                  borderRadius: 6,
                  background: 'rgba(255,255,255,0.025)',
                  border: '1px solid var(--blaze-border)',
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 500 }}>{f.label}</div>
                  <div style={{ fontSize: 11, color: 'var(--blaze-text-muted)', marginTop: 2 }}>
                    <code>{f.keyPath.join('.')}</code> - {f.description}
                  </div>
                </div>

                {f.type === 'boolean' && (
                  <input
                    type="checkbox"
                    checked={Boolean(val)}
                    onChange={(e) => void updateField(f.keyPath, e.target.checked)}
                    style={{ width: 16, height: 16, accentColor: 'var(--blaze-accent)', cursor: 'pointer' }}
                  />
                )}

                {f.type === 'number' && (
                  <input
                    type="number"
                    value={Number(val)}
                    onChange={(e) => void updateField(f.keyPath, Number(e.target.value))}
                    style={controlInput}
                  />
                )}

                {f.type === 'string' && (
                  <input
                    type="text"
                    value={String(val)}
                    onChange={(e) => void updateField(f.keyPath, e.target.value)}
                    style={controlInput}
                  />
                )}

                {f.type === 'select' && (
                  <select
                    value={String(val)}
                    onChange={(e) => void updateField(f.keyPath, e.target.value)}
                    style={controlInput}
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
  );
}

const scopeBtn = (active: boolean): React.CSSProperties => ({
  background: active ? 'var(--blaze-selection)' : 'transparent',
  color: active ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
  border: active ? '1px solid var(--blaze-border)' : '1px solid transparent',
  borderRadius: 6,
  padding: '4px 10px',
  fontSize: 12,
  cursor: 'pointer',
});

const controlInput: React.CSSProperties = {
  background: '#09090b',
  color: 'var(--blaze-text)',
  border: '1px solid var(--blaze-border)',
  borderRadius: 6,
  padding: '5px 8px',
  fontSize: 12,
  width: 165,
};
