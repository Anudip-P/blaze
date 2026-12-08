'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { OnMount } from '@monaco-editor/react';
import { Check, ChevronDown, ChevronRight, ChevronUp, Code2, Columns2, Eye, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { BlazeCanvas, parseCanvasDocument } from '@blaze/canvas';
import { BlazeKanban, parseKanbanDocument } from '@blaze/kanban';
import { BlazeDocumentEditor, parseDocumentFile } from '@blaze/document';
import { BlazeErdEditor, parseErdDocument } from '@blaze/erd';
import { BlazeApiClient, parseApiDocument, type HttpExecutor } from '@blaze/api';
import { dirName } from '../lib/languages';
import { useWorkbench } from '../state/workbench';
import { rpc } from '../lib/rpc';
import {
  consumePendingLspReveal,
  initLspMonacoBridge,
  notifyLspDidChange,
  notifyLspDidClose,
  notifyLspDidOpen,
} from '../lib/lspClient';
import { SettingsPage, type ConfigSnapshot } from './SettingsPage';
import { MarkdownPreview } from './MarkdownPreview';
import { InternalBrowser } from './InternalBrowser';
import { PdfPreview } from './PdfPreview';
import { registerBlazeRunnerLanguage } from '../lib/runnerLanguage';

type MonacoEditorInstance = Parameters<OnMount>[0];
type MonacoApi = Parameters<OnMount>[1];
type MonacoTextModel = ReturnType<MonacoApi['editor']['createModel']>;
type MonacoViewState = ReturnType<MonacoEditorInstance['saveViewState']>;

export function MonacoEditorPane({
  config,
  onConfigUpdated,
  group = 1,
}: {
  config?: ConfigSnapshot | null;
  onConfigUpdated?: (next: ConfigSnapshot) => void;
  group?: 1 | 2;
}) {
  const {
    tabs,
    activeTabPath,
    splitTabPath,
    workspacePath,
    setTabDirty,
    updateTabContent,
    registerModelReader,
    saveTab,
    closeTab,
    openBinaryAnyway,
    setCursor,
    setActiveGroup,
  } = useWorkbench();

  const effectiveTabPath = group === 2 ? splitTabPath : activeTabPath;
  const activeTab = tabs.find((t) => t.path === effectiveTabPath);
  const isBlockedBinary = Boolean(activeTab?.isBinary && !activeTab.forceOpenText);
  const [canvasForceJson, setCanvasForceJson] = useState(false);
  const isCanvasFile = Boolean(activeTab?.name.toLowerCase().endsWith('.canvas'));
  const canvasValidation = useMemo(
    () => (isCanvasFile && activeTab ? parseCanvasDocument(activeTab.content) : null),
    [isCanvasFile, activeTab?.content]
  );
  const showCanvas = Boolean(isCanvasFile && canvasValidation?.ok && !canvasForceJson);

  const [kanbanForceJson, setKanbanForceJson] = useState(false);
  const isKanbanFile = Boolean(activeTab?.name.toLowerCase().endsWith('.kanban'));
  const kanbanValidation = useMemo(
    () => (isKanbanFile && activeTab ? parseKanbanDocument(activeTab.content) : null),
    [isKanbanFile, activeTab?.content]
  );
  const showKanban = Boolean(isKanbanFile && kanbanValidation?.ok && !kanbanForceJson);

  const [documentForceJson, setDocumentForceJson] = useState(false);
  const isDocumentFile = Boolean(activeTab?.name.toLowerCase().endsWith('.document'));
  const documentValidation = useMemo(
    () => (isDocumentFile && activeTab ? parseDocumentFile(activeTab.content) : null),
    [isDocumentFile, activeTab?.content]
  );
  const showDocument = Boolean(isDocumentFile && documentValidation?.ok && !documentForceJson);

  const [erdForceJson, setErdForceJson] = useState(false);
  const isErdFile = Boolean(activeTab?.name.toLowerCase().endsWith('.erd'));
  const erdValidation = useMemo(
    () => (isErdFile && activeTab ? parseErdDocument(activeTab.content) : null),
    [isErdFile, activeTab?.content]
  );
  const showErd = Boolean(isErdFile && erdValidation?.ok && !erdForceJson);

  const [apiForceJson, setApiForceJson] = useState(false);
  const isApiFile = Boolean(activeTab?.name.toLowerCase().endsWith('.api'));
  const apiValidation = useMemo(
    () => (isApiFile && activeTab ? parseApiDocument(activeTab.content) : null),
    [isApiFile, activeTab?.content]
  );
  const showApi = Boolean(isApiFile && apiValidation?.ok && !apiForceJson);

  useEffect(() => {
    setCanvasForceJson(false);
    setKanbanForceJson(false);
    setDocumentForceJson(false);
    setErdForceJson(false);
    setApiForceJson(false);
    setPdfZoom(1);
    setPdfPage(1);
  }, [activeTab?.path]);

  const showMonaco = Boolean(
    activeTab &&
      activeTab.path !== 'blaze://settings' &&
      activeTab.path !== 'blaze://browser' &&
      !activeTab.mediaType &&
      !isBlockedBinary &&
      !showCanvas &&
      !showKanban &&
      !showDocument &&
      !showErd &&
      !showApi
  );

  const hostRef = useRef<HTMLDivElement>(null);
  const monacoRef = useRef<MonacoApi | null>(null);
  const editorRef = useRef<MonacoEditorInstance | null>(null);
  const modelsRef = useRef<Map<string, MonacoTextModel>>(new Map());
  const viewStatesRef = useRef<Map<string, MonacoViewState>>(new Map());
  const prevPathRef = useRef<string | null>(null);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const customAutosaveRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const saveRef = useRef(saveTab);
  saveRef.current = saveTab;
  const autosaveModeRef = useRef<'off' | 'afterDelay' | 'onFocusChange'>('afterDelay');
  autosaveModeRef.current = config?.editor.autosave ?? 'afterDelay';
  const themeRef = useRef<'blaze-light' | 'blaze-dark'>('blaze-dark');
  themeRef.current = config?.appearance.theme === 'Blaze@light' ? 'blaze-light' : 'blaze-dark';

  const [minimapMenu, setMinimapMenu] = useState<{ x: number; y: number } | null>(null);
  const [mdMode, setMdMode] = useState<'source' | 'split' | 'preview'>('source');
  const [mdContent, setMdContent] = useState('');
  const [imgZoom, setImgZoom] = useState(1);
  const [pdfZoom, setPdfZoom] = useState(1);
  const [pdfPage, setPdfPage] = useState(1);
  const isMarkdown = activeTab?.language === 'markdown';

  const ed = config?.editor;
  const appCfg = config?.appearance;

  const monacoOptions = useMemo<Parameters<MonacoEditorInstance['updateOptions']>[0]>(
    () => ({
      fontFamily: '"Google Sans Code", ui-monospace, Consolas, monospace',
      fontLigatures: ed?.fontLigatures ?? true,
      fontSize: appCfg?.fontSize ?? 13,
      lineHeight: 20,
      tabSize: ed?.tabSize ?? 2,
      insertSpaces: ed?.insertSpaces ?? true,
      wordWrap: ed?.wordWrap ?? 'off',
      lineNumbers: ed?.lineNumbers ?? 'on',
      cursorStyle: ed?.cursorStyle ?? 'line',
      cursorBlinking: ed?.cursorBlinking ?? 'smooth',
      renderWhitespace: ed?.renderWhitespace ?? 'selection',
      bracketPairColorization: { enabled: ed?.bracketPairColorization ?? true },
      guides: { indentation: ed?.guidesIndentation ?? true },
      smoothScrolling: ed?.smoothScrolling ?? true,
      mouseWheelZoom: ed?.mouseWheelZoom ?? true,
      autoClosingBrackets: ed?.autoClosingBrackets ?? 'languageDefined',
      autoClosingQuotes: ed?.autoClosingQuotes ?? 'languageDefined',
      formatOnPaste: ed?.formatOnPaste ?? false,
      linkedEditing: ed?.linkedEditing ?? true,
      folding: ed?.folding ?? true,
      minimap: {
        enabled: appCfg?.minimap ?? true,
        renderCharacters: appCfg?.minimapRenderCharacters ?? true,
      },
      stickyScroll: { enabled: ed?.stickyScroll ?? true },
      'semanticHighlighting.enabled': true,
      fixedOverflowWidgets: true,
      hover: {
        enabled: 'on',
        delay: 250,
        sticky: true,
        above: false,
      },
      links: true,
      quickSuggestions:
        (ed?.autocomplete ?? 'auto') === 'auto'
          ? { other: 'on', comments: 'off', strings: 'on' }
          : { other: 'off', comments: 'off', strings: 'off' },
      quickSuggestionsDelay: 30,
      suggestOnTriggerCharacters: (ed?.autocomplete ?? 'auto') === 'auto',
      acceptSuggestionOnEnter: 'on',
      tabCompletion: 'on',
      wordBasedSuggestions: (ed?.autocomplete ?? 'auto') === 'off' ? 'off' : 'matchingDocuments',
      suggest: {
        preview: true,
        showWords: true,
      },
      automaticLayout: false,
      padding: { top: 10 },
    }),
    [
      appCfg?.fontSize,
      appCfg?.minimap,
      appCfg?.minimapRenderCharacters,
      ed?.autoClosingBrackets,
      ed?.autoClosingQuotes,
      ed?.autocomplete,
      ed?.bracketPairColorization,
      ed?.cursorBlinking,
      ed?.cursorStyle,
      ed?.folding,
      ed?.fontLigatures,
      ed?.formatOnPaste,
      ed?.guidesIndentation,
      ed?.insertSpaces,
      ed?.lineNumbers,
      ed?.linkedEditing,
      ed?.mouseWheelZoom,
      ed?.renderWhitespace,
      ed?.smoothScrolling,
      ed?.stickyScroll,
      ed?.tabSize,
      ed?.wordWrap,
    ]
  );

  const monacoOptionsRef = useRef(monacoOptions);
  monacoOptionsRef.current = monacoOptions;

  // Initialize Monaco ONCE on mount for instant file opening & tab switching
  useEffect(() => {
    let disposed = false;

    const init = async () => {
      const { loader } = await import('@monaco-editor/react');
      loader.config({ paths: { vs: '/monaco/vs' } });
      const monaco = (await loader.init()) as MonacoApi;
      if (disposed || !hostRef.current) return;

      monacoRef.current = monaco;

      monaco.editor.defineTheme('blaze-dark', {
        base: 'vs-dark',
        inherit: true,
        rules: [
          { token: 'comment', foreground: '71717a', fontStyle: 'italic' },
          { token: 'keyword', foreground: 'c084fc' },
          { token: 'keyword.control', foreground: 'c084fc' },
          { token: 'keyword.operator', foreground: 'c084fc' },
          { token: 'storage', foreground: 'c084fc' },
          { token: 'modifier', foreground: 'c084fc' },
          { token: 'namespace', foreground: '4ec9b0' },
          { token: 'type', foreground: '4ec9b0' },
          { token: 'type.identifier', foreground: '4ec9b0' },
          { token: 'class', foreground: '4ec9b0' },
          { token: 'struct', foreground: '4ec9b0' },
          { token: 'interface', foreground: '4ec9b0' },
          { token: 'enum', foreground: '4ec9b0' },
          { token: 'typeParameter', foreground: '4ec9b0' },
          { token: 'function', foreground: '60a5fa' },
          { token: 'method', foreground: '60a5fa' },
          { token: 'macro', foreground: '60a5fa' },
          { token: 'identifier', foreground: 'e4e4e7' },
          { token: 'variable', foreground: '93c5fd' },
          { token: 'parameter', foreground: '93c5fd' },
          { token: 'property', foreground: '93c5fd' },
          { token: 'enumMember', foreground: 'fb923c' },
          { token: 'string', foreground: 'bef264' },
          { token: 'string.escape', foreground: 'fbbf24' },
          { token: 'number', foreground: 'fb923c' },
          { token: 'regexp', foreground: 'f87171' },
          { token: 'operator', foreground: 'a1a1aa' },
          { token: 'tag', foreground: 'c084fc' },
          { token: 'attribute.name', foreground: '93c5fd' },
          { token: 'attribute.value', foreground: 'bef264' },
          { token: 'delimiter', foreground: 'a1a1aa' },
        ],
        colors: {
          'editor.background': '#09090b',
          'editor.lineHighlightBackground': '#111114',
          'editorCursor.foreground': '#e2f87b',
          'editor.selectionBackground': '#e2f87b28',
          'editorLineNumber.foreground': '#52525b',
          'editorLineNumber.activeForeground': '#f4f4f5',
          'menu.background': '#111114',
          'menu.foreground': '#f4f4f5',
          'menu.selectionBackground': '#27272a',
          'menu.selectionForeground': '#ffffff',
          'menu.border': '#27272a',
          'menu.separatorBackground': '#27272a',
          'editorWidget.background': '#111114',
          'editorWidget.border': '#27272a',
          'editorSuggestWidget.background': '#111114',
          'editorSuggestWidget.border': '#27272a',
          'editorSuggestWidget.selectedBackground': '#27272a',
        },
      });

      monaco.editor.defineTheme('blaze-light', {
        base: 'vs',
        inherit: true,
        rules: [
          { token: 'comment', foreground: '71717a', fontStyle: 'italic' },
          { token: 'keyword', foreground: '7c3aed' },
          { token: 'keyword.control', foreground: '7c3aed' },
          { token: 'keyword.operator', foreground: '7c3aed' },
          { token: 'storage', foreground: '7c3aed' },
          { token: 'modifier', foreground: '7c3aed' },
          { token: 'namespace', foreground: '0e7490' },
          { token: 'type', foreground: '0e7490' },
          { token: 'type.identifier', foreground: '0e7490' },
          { token: 'class', foreground: '0e7490' },
          { token: 'struct', foreground: '0e7490' },
          { token: 'interface', foreground: '0e7490' },
          { token: 'enum', foreground: '0e7490' },
          { token: 'typeParameter', foreground: '0e7490' },
          { token: 'function', foreground: '2563eb' },
          { token: 'method', foreground: '2563eb' },
          { token: 'macro', foreground: '2563eb' },
          { token: 'identifier', foreground: '18181b' },
          { token: 'variable', foreground: '1e40af' },
          { token: 'parameter', foreground: '1e40af' },
          { token: 'property', foreground: '1e40af' },
          { token: 'enumMember', foreground: 'c2410c' },
          { token: 'string', foreground: '15803d' },
          { token: 'number', foreground: 'c2410c' },
          { token: 'regexp', foreground: 'dc2626' },
          { token: 'operator', foreground: '52525b' },
          { token: 'tag', foreground: '7c3aed' },
          { token: 'attribute.name', foreground: '1e40af' },
          { token: 'attribute.value', foreground: '15803d' },
          { token: 'delimiter', foreground: '52525b' },
        ],
        colors: {
          'editor.background': '#fbfbfb',
          'editor.lineHighlightBackground': '#f3f4f6',
          'editorCursor.foreground': '#18181b',
          'editor.selectionBackground': '#18181b1a',
          'editorLineNumber.foreground': '#a1a1aa',
          'editorLineNumber.activeForeground': '#18181b',
          'menu.background': '#ffffff',
          'menu.foreground': '#111113',
          'menu.selectionBackground': '#e4e4e7',
          'menu.selectionForeground': '#111113',
          'menu.border': '#e4e4e7',
          'menu.separatorBackground': '#e4e4e7',
          'editorWidget.background': '#ffffff',
          'editorWidget.border': '#e4e4e7',
          'editorSuggestWidget.background': '#ffffff',
          'editorSuggestWidget.border': '#e4e4e7',
          'editorSuggestWidget.selectedBackground': '#e4e4e7',
        },
      });

      const editor = monaco.editor.create(hostRef.current, {
        ...monacoOptionsRef.current,
        model: null,
        theme: themeRef.current,
      });
      monaco.editor.setTheme(themeRef.current);
      registerBlazeRunnerLanguage(monaco);
      initLspMonacoBridge(monaco, (targetPath) => {
        void useWorkbench.getState().openFile(targetPath);
      });
      editorRef.current = editor;

      if (group === 1) {
        registerModelReader((p) => modelsRef.current.get(p)?.getValue());
      }

      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
        void saveRef.current(prevPathRef.current ?? undefined);
      });

      editor.addAction({
        id: 'blaze.suggestCycleTab',
        label: 'Select Next Suggestion on Tab',
        keybindings: [monaco.KeyCode.Tab],
        precondition: 'suggestWidgetVisible && suggestWidgetMultipleSuggestions',
        run: () => {
          editor.trigger('keyboard', 'selectNextSuggestion', undefined);
        },
      });

      editor.onDidChangeCursorPosition((e: { position: { lineNumber: number; column: number } }) => {
        setCursor(e.position.lineNumber, e.position.column);
      });

      editor.onDidBlurEditorWidget(() => {
        if (autosaveModeRef.current === 'onFocusChange') {
          const currentPath = prevPathRef.current;
          if (currentPath) void saveRef.current(currentPath);
        }
      });

      const onRevealLine = (ev: Event) => {
        const line = (ev as CustomEvent<{ line: number }>).detail?.line;
        if (!line) return;
        const { activeGroup, splitTabPath: stp } = useWorkbench.getState();
        const targetGroup = stp ? activeGroup : 1;
        if (group !== targetGroup) return;
        editor.revealLineInCenter(line);
        editor.setPosition({ lineNumber: line, column: 1 });
        editor.focus();
      };
      const onFocusEditor = () => {
        const { activeGroup, splitTabPath: stp } = useWorkbench.getState();
        const targetGroup = stp ? activeGroup : 1;
        if (group !== targetGroup) return;
        requestAnimationFrame(() => editor.focus());
      };
      window.addEventListener('blaze:revealLine', onRevealLine);
      window.addEventListener('blaze:focusEditor', onFocusEditor);
      return () => {
        window.removeEventListener('blaze:revealLine', onRevealLine);
        window.removeEventListener('blaze:focusEditor', onFocusEditor);
      };
    };

    let cleanupReveal: (() => void) | undefined;
    void init().then((fn) => {
      cleanupReveal = fn;
    });

    return () => {
      disposed = true;
      cleanupReveal?.();
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      if (group === 1) {
        for (const m of modelsRef.current.values()) m.dispose();
      }
      modelsRef.current.clear();
      editorRef.current?.dispose();
      editorRef.current = null;
    };
  }, []);

  // Update options & theme without recreating editor
  useEffect(() => {
    editorRef.current?.updateOptions(monacoOptions);
  }, [monacoOptions]);

  useEffect(() => {
    const monaco = monacoRef.current;
    if (!monaco) return;
    monaco.editor.setTheme(appCfg?.theme === 'Blaze@light' ? 'blaze-light' : 'blaze-dark');
  }, [appCfg?.theme]);

  // Fast ResizeObserver (single rAF per resize tick, prevents minimap flicker)
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    let rafId = 0;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === 0 || el.clientHeight === 0) return;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        editorRef.current?.layout();
      });
    });
    ro.observe(el);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  // Switch ITextModel in < 0.5ms when activeTab changes
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;

    const prevPath = prevPathRef.current;
    if (prevPath && prevPath !== effectiveTabPath) {
      viewStatesRef.current.set(prevPath, editor.saveViewState());
      if (autosaveModeRef.current === 'onFocusChange') {
        void saveRef.current(prevPath);
      }
    }

    if (
      !activeTab ||
      activeTab.path === 'blaze://settings' ||
      activeTab.path === 'blaze://browser' ||
      activeTab.mediaType ||
      isBlockedBinary ||
      showCanvas ||
      showKanban ||
      showDocument ||
      showErd ||
      showApi
    ) {
      if (activeTab && (showCanvas || showKanban || showDocument || showErd || showApi)) {
        const staleModel = modelsRef.current.get(activeTab.path);
        if (staleModel && !staleModel.isDisposed()) {
          staleModel.dispose();
        }
        modelsRef.current.delete(activeTab.path);
      }
      prevPathRef.current = null;
      return;
    }

    let model = modelsRef.current.get(activeTab.path);
    if (!model || model.isDisposed()) {
      const uri = monaco.Uri.file(activeTab.path);
      model = monaco.editor.getModel(uri) ?? monaco.editor.createModel(activeTab.content, activeTab.language, uri);
      model.onDidChangeContent(() => {
        setTabDirty(activeTab.path, true);
        notifyLspDidChange(activeTab.path, model!.getValue());
        if (activeTab.language === 'markdown') {
          setMdContent(model!.getValue());
        }
        if (autosaveModeRef.current === 'afterDelay') {
          if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
          autosaveTimerRef.current = setTimeout(() => {
            void saveRef.current(activeTab.path);
          }, 250);
        }
      });
      modelsRef.current.set(activeTab.path, model);
    }

    void notifyLspDidOpen(activeTab.path, activeTab.language, model.getValue());

    if (activeTab.language === 'markdown') {
      setMdContent(model.getValue());
    }

    if (editor.getModel() !== model) {
      editor.setModel(model);
      const savedView = viewStatesRef.current.get(activeTab.path);
      if (savedView) editor.restoreViewState(savedView);
    }

    prevPathRef.current = activeTab.path;
    setImgZoom(1);
    const pendingPos = consumePendingLspReveal(activeTab.path);
    const preserveFocus = useWorkbench.getState().consumePreserveEditorFocus(activeTab.path);
    requestAnimationFrame(() => {
      editor.layout();
      if (pendingPos) {
        editor.setPosition(pendingPos);
        editor.revealPositionInCenter(pendingPos);
      }
      if (!preserveFocus || pendingPos) {
        editor.focus();
      }
    });
  }, [activeTab?.path, isBlockedBinary, showCanvas, showKanban, showDocument, showErd, showApi]);

  // Dispose closed models
  useEffect(() => {
    if (group !== 1) return;
    const openSet = new Set(tabs.map((t) => t.path));
    for (const [p, m] of modelsRef.current.entries()) {
      if (!openSet.has(p)) {
        notifyLspDidClose(p);
        m.dispose();
        modelsRef.current.delete(p);
        viewStatesRef.current.delete(p);
      }
    }
  }, [group, tabs]);

  // Re-notify LSP when enabledServers changes in Settings while a file is already open
  useEffect(() => {
    if (!activeTab || activeTab.path.startsWith('blaze://')) return;
    const model = modelsRef.current.get(activeTab.path);
    if (model && !model.isDisposed()) {
      void notifyLspDidOpen(activeTab.path, activeTab.language, model.getValue());
    }
  }, [activeTab?.path, config?.lsp?.enabledServers]);

  const toggleSetting = async (keyPath: string[], value: boolean) => {
    const next = await rpc.request<ConfigSnapshot>('config', 'update', {
      scope: 'global',
      keyPath,
      value,
    });
    onConfigUpdated?.(next);
    setMinimapMenu(null);
  };

  const relParts =
    activeTab && workspacePath && activeTab.path.startsWith(workspacePath)
      ? activeTab.path.slice(workspacePath.length + 1).split(/[/\\]/)
      : activeTab
      ? [activeTab.name]
      : [];

  return (
    <div
      style={{ flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}
      onMouseDown={() => setActiveGroup(group)}
      onClick={() => minimapMenu && setMinimapMenu(null)}
    >
      {!activeTab && (
        <div
          className="subtle-ambient dot-grid"
          onDragStart={(e) => e.preventDefault()}
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 16,
            color: 'var(--blaze-text-muted)',
            userSelect: 'none',
            WebkitUserSelect: 'none',
          }}
        >
          <img
            src={appCfg?.theme === 'Blaze@light' ? '/applogoblaze_light.png' : '/applogoblaze_dark.png'}
            alt="Blaze"
            width={56}
            height={56}
            draggable={false}
            style={{
              borderRadius: 6,
              boxShadow: '0 12px 36px rgba(0, 0, 0, 0.25)',
              border: '1px solid var(--blaze-border)',
              pointerEvents: 'none',
            }}
          />
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--blaze-text)' }}>
              Blaze
            </div>
            <div style={{ fontSize: 13, marginTop: 4 }}>
              From the first idea to the final release, a smarter way to build, create, and ship software.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 16, marginTop: 6, fontSize: 12, color: 'var(--blaze-text-muted)' }}>
            <span>
              <kbd style={kbdStyle}>Ctrl+P</kbd> Quick Open
            </span>
            <span>
              <kbd style={kbdStyle}>Ctrl+Shift+P</kbd> Commands
            </span>
            <span>
              <kbd style={kbdStyle}>Ctrl+`</kbd> Terminal
            </span>
          </div>
        </div>
      )}

      {activeTab?.path === 'blaze://settings' && (
        <SettingsPage config={config ?? null} onUpdated={(next) => onConfigUpdated?.(next)} />
      )}

      {activeTab?.path === 'blaze://browser' && <InternalBrowser />}

      {activeTab && showCanvas && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
          <BlazeCanvas
            key={activeTab.path}
            value={activeTab.content}
            isLightTheme={appCfg?.theme === 'Blaze@light'}
            onChange={(nextJson) => {
              updateTabContent(activeTab.path, nextJson);
              if (customAutosaveRef.current) clearTimeout(customAutosaveRef.current);
              customAutosaveRef.current = setTimeout(() => {
                void saveRef.current(activeTab.path);
              }, 250);
            }}
          />
          <button
            type="button"
            title="View / Edit Raw JSON"
            onClick={() => setCanvasForceJson(true)}
            className="glass-surface"
            style={{
              position: 'absolute',
              top: 14,
              right: 14,
              zIndex: 35,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '5px 10px',
              borderRadius: 6,
              border: '1px solid var(--blaze-border)',
              color: 'var(--blaze-text-muted)',
              fontSize: 11.5,
              cursor: 'pointer',
            }}
          >
            <Code2 size={13} />
            <span>JSON</span>
          </button>
        </div>
      )}

      {activeTab && isCanvasFile && canvasForceJson && canvasValidation?.ok && (
        <div
          style={{
            minHeight: 44,
            padding: '8px 18px',
            borderBottom: '1px solid var(--blaze-border)',
            background: 'var(--blaze-panel)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: 12, color: 'var(--blaze-text-muted)' }}>{activeTab.name} - Raw JSON</span>
          <button
            type="button"
            title="Return to Canvas View"
            onClick={() => setCanvasForceJson(false)}
            style={{
              height: 28,
              padding: '0 10px',
              borderRadius: 6,
              border: '1px solid var(--blaze-border)',
              background: 'transparent',
              color: 'var(--blaze-accent)',
              fontSize: 12,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              cursor: 'pointer',
            }}
          >
            <Eye size={13} />
            <span>Canvas</span>
          </button>
        </div>
      )}

      {activeTab && showKanban && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
          <BlazeKanban
            key={activeTab.path}
            value={activeTab.content}
            defaultTitle={activeTab.name.replace(/\.kanban$/i, '')}
            isLightTheme={appCfg?.theme === 'Blaze@light'}
            onChange={(nextJson) => {
              updateTabContent(activeTab.path, nextJson);
              if (customAutosaveRef.current) clearTimeout(customAutosaveRef.current);
              customAutosaveRef.current = setTimeout(() => {
                void saveRef.current(activeTab.path);
              }, 250);
            }}
            headerRightExtra={
              <button
                type="button"
                title="View / Edit Raw JSON"
                onClick={() => setKanbanForceJson(true)}
                style={{
                  height: 30,
                  padding: '0 10px',
                  borderRadius: 5,
                  border: '1px solid var(--blaze-border)',
                  background: 'transparent',
                  color: 'var(--blaze-text-muted)',
                  fontSize: 12,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                }}
              >
                <Code2 size={13} />
                <span>JSON</span>
              </button>
            }
          />
        </div>
      )}

      {activeTab && isKanbanFile && kanbanForceJson && kanbanValidation?.ok && (
        <div
          style={{
            minHeight: 44,
            padding: '8px 18px',
            borderBottom: '1px solid var(--blaze-border)',
            background: 'var(--blaze-panel)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: 12, color: 'var(--blaze-text-muted)' }}>{activeTab.name} - Raw JSON</span>
          <button
            type="button"
            title="Return to Kanban Board"
            onClick={() => setKanbanForceJson(false)}
            style={{
              height: 30,
              padding: '0 10px',
              borderRadius: 5,
              border: '1px solid var(--blaze-border)',
              background: 'transparent',
              color: 'var(--blaze-accent)',
              fontSize: 12,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              cursor: 'pointer',
            }}
          >
            <Eye size={13} />
            <span>Kanban</span>
          </button>
        </div>
      )}

      {activeTab && showDocument && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
          <BlazeDocumentEditor
            key={activeTab.path}
            value={activeTab.content}
            isLightTheme={appCfg?.theme === 'Blaze@light'}
            onChange={(nextJson) => {
              updateTabContent(activeTab.path, nextJson);
              if (customAutosaveRef.current) clearTimeout(customAutosaveRef.current);
              customAutosaveRef.current = setTimeout(() => {
                void saveRef.current(activeTab.path);
              }, 250);
            }}
            onExportMarkdown={async (md, assets) => {
              const parentDir = dirName(activeTab.path);
              const docBase = activeTab.name.replace(/\.document$/i, '').trim() || 'document';
              const sep = activeTab.path.includes('\\') ? '\\' : '/';
              const outDir = `${parentDir}${sep}${docBase}`;
              await rpc.request('fs', 'createDir', { path: outDir });
              await rpc.request('fs', 'writeFile', {
                path: `${outDir}${sep}${docBase}.md`,
                content: md,
                eol: activeTab.eol,
              });
              if (assets.length > 0) {
                const assetsDir = `${outDir}${sep}assets`;
                await rpc.request('fs', 'createDir', { path: assetsDir });
                for (const asset of assets) {
                  await rpc.request('fs', 'writeBinaryFile', {
                    path: `${assetsDir}${sep}${asset.filename}`,
                    base64: asset.base64,
                  });
                }
              }
              await useWorkbench.getState().loadDir(parentDir);
            }}
            headerRightExtra={
              <button
                type="button"
                title="View / Edit Raw JSON"
                onClick={() => setDocumentForceJson(true)}
                style={{
                  height: 28,
                  padding: '0 10px',
                  borderRadius: 7,
                  border: '1px solid var(--blaze-border)',
                  background: 'transparent',
                  color: 'var(--blaze-text-muted)',
                  fontSize: 12,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                }}
              >
                <Code2 size={13} />
                <span>JSON</span>
              </button>
            }
          />
        </div>
      )}

      {activeTab && isDocumentFile && documentForceJson && documentValidation?.ok && (
        <div
          style={{
            minHeight: 46,
            padding: '10px 18px',
            borderBottom: '1px solid var(--blaze-border)',
            background: 'var(--blaze-panel)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: 12, color: 'var(--blaze-text-muted)' }}>{activeTab.name} - Raw JSON</span>
          <button
            type="button"
            title="Return to Document Editor"
            onClick={() => setDocumentForceJson(false)}
            style={{
              height: 28,
              padding: '0 10px',
              borderRadius: 7,
              border: '1px solid var(--blaze-border)',
              background: 'transparent',
              color: 'var(--blaze-accent)',
              fontSize: 12,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              cursor: 'pointer',
            }}
          >
            <Eye size={13} />
            <span>Document</span>
          </button>
        </div>
      )}

      {activeTab && showErd && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
          <BlazeErdEditor
            key={activeTab.path}
            value={activeTab.content}
            defaultTitle={activeTab.name.replace(/\.erd$/i, '')}
            isLightTheme={appCfg?.theme === 'Blaze@light'}
            onChange={(nextJson) => {
              updateTabContent(activeTab.path, nextJson);
              if (customAutosaveRef.current) clearTimeout(customAutosaveRef.current);
              customAutosaveRef.current = setTimeout(() => {
                void saveRef.current(activeTab.path);
              }, 250);
            }}
            headerRightExtra={
              <button
                type="button"
                title="View / Edit Raw JSON"
                onClick={() => setErdForceJson(true)}
                style={{
                  height: 28,
                  padding: '0 10px',
                  borderRadius: 5,
                  border: '1px solid var(--blaze-border)',
                  background: 'transparent',
                  color: 'var(--blaze-text-muted)',
                  fontSize: 12,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                }}
              >
                <Code2 size={13} />
                <span>JSON</span>
              </button>
            }
          />
        </div>
      )}

      {activeTab && isErdFile && erdForceJson && erdValidation?.ok && (
        <div
          style={{
            minHeight: 46,
            padding: '10px 18px',
            borderBottom: '1px solid var(--blaze-border)',
            background: 'var(--blaze-panel)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: 12, color: 'var(--blaze-text-muted)' }}>{activeTab.name} - Raw JSON</span>
          <button
            type="button"
            title="Return to ERD Studio"
            onClick={() => setErdForceJson(false)}
            style={{
              height: 28,
              padding: '0 10px',
              borderRadius: 5,
              border: '1px solid var(--blaze-border)',
              background: 'transparent',
              color: 'var(--blaze-accent)',
              fontSize: 12,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              cursor: 'pointer',
            }}
          >
            <Eye size={13} />
            <span>ERD</span>
          </button>
        </div>
      )}

      {activeTab && showApi && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
          <BlazeApiClient
            key={activeTab.path}
            value={activeTab.content}
            onChange={(nextJson) => {
              updateTabContent(activeTab.path, nextJson);
              if (customAutosaveRef.current) clearTimeout(customAutosaveRef.current);
              customAutosaveRef.current = setTimeout(() => {
                void saveRef.current(activeTab.path);
              }, 250);
            }}
            onExecute={((req) => rpc.request('sys', 'httpRequest', req)) as HttpExecutor}
            headerRightExtra={
              <button
                type="button"
                title="View / Edit Raw JSON"
                onClick={() => setApiForceJson(true)}
                style={{
                  height: 28,
                  padding: '0 10px',
                  borderRadius: 5,
                  border: '1px solid var(--blaze-border)',
                  background: 'transparent',
                  color: 'var(--blaze-text-muted)',
                  fontSize: 12,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                }}
              >
                <Code2 size={13} />
                <span>JSON</span>
              </button>
            }
          />
        </div>
      )}

      {activeTab && isApiFile && apiForceJson && apiValidation?.ok && (
        <div
          style={{
            minHeight: 46,
            padding: '10px 18px',
            borderBottom: '1px solid var(--blaze-border)',
            background: 'var(--blaze-panel)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: 12, color: 'var(--blaze-text-muted)' }}>{activeTab.name} - Raw JSON</span>
          <button
            type="button"
            title="Return to API Studio"
            onClick={() => setApiForceJson(false)}
            style={{
              height: 28,
              padding: '0 10px',
              borderRadius: 5,
              border: '1px solid var(--blaze-border)',
              background: 'transparent',
              color: 'var(--blaze-accent)',
              fontSize: 12,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              cursor: 'pointer',
            }}
          >
            <Eye size={13} />
            <span>API</span>
          </button>
        </div>
      )}

      {activeTab && isBlockedBinary && (
        <div
          className="dot-grid"
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 14,
            background: 'var(--blaze-bg)',
            color: 'var(--blaze-text)',
            padding: 24,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 600 }}>
            &ldquo;{activeTab.name}&rdquo; is not in an editable text format
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--blaze-text-muted)', maxWidth: 420 }}>
            This file appears to be binary or contain non-text data. Editing it directly could corrupt the file.
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button
              type="button"
              onClick={() => closeTab(activeTab.path)}
              style={{
                background: 'var(--blaze-selection)',
                color: 'var(--blaze-text)',
                border: '1px solid var(--blaze-border)',
                borderRadius: 6,
                padding: '6px 14px',
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              Discard
            </button>
            <button
              type="button"
              onClick={() => void openBinaryAnyway(activeTab.path)}
              style={{
                background: 'transparent',
                color: 'var(--blaze-text-muted)',
                border: '1px solid var(--blaze-border)',
                borderRadius: 6,
                padding: '6px 14px',
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              Show Anyway
            </button>
          </div>
        </div>
      )}

      {activeTab?.mediaType && activeTab.mediaUrl && (
        <div
          className="dot-grid"
          style={{
            flex: 1,
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: activeTab.mediaType === 'pdf' ? 0 : 24,
            overflow: 'auto',
            background: 'var(--blaze-bg)',
          }}
        >
          {activeTab.mediaType === 'image' && (
            <>
              <img
                src={activeTab.mediaUrl}
                alt={activeTab.name}
                style={{
                  maxWidth: '88%',
                  maxHeight: '85%',
                  objectFit: 'contain',
                  borderRadius: 6,
                  border: '1px solid var(--blaze-border)',
                  boxShadow: '0 12px 36px rgba(0,0,0,0.22)',
                  transform: `scale(${imgZoom})`,
                  transformOrigin: 'center center',
                  transition: 'transform 0.12s ease',
                }}
              />
              <div
                className="glass-surface"
                style={{
                  position: 'absolute',
                  bottom: 16,
                  right: 16,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 2,
                  padding: 3,
                  borderRadius: 8,
                  border: '1px solid var(--blaze-border)',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
                }}
              >
                <button
                  type="button"
                  title="Zoom Out"
                  onClick={() => setImgZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
                  style={zoomBtnStyle}
                >
                  <ZoomOut size={14} />
                </button>
                <span style={{ fontSize: 11.5, padding: '0 6px', color: 'var(--blaze-text-muted)', minWidth: 42, textAlign: 'center' }}>
                  {Math.round(imgZoom * 100)}%
                </span>
                <button
                  type="button"
                  title="Zoom In"
                  onClick={() => setImgZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
                  style={zoomBtnStyle}
                >
                  <ZoomIn size={14} />
                </button>
                <button
                  type="button"
                  title="Reset Zoom"
                  onClick={() => setImgZoom(1)}
                  style={zoomBtnStyle}
                >
                  <RotateCcw size={13} />
                </button>
              </div>
            </>
          )}
          {activeTab.mediaType === 'video' && (
            <video
              src={activeTab.mediaUrl}
              controls
              style={{ maxWidth: '90%', maxHeight: '85%', borderRadius: 6 }}
            />
          )}
          {activeTab.mediaType === 'audio' && (
            <audio src={activeTab.mediaUrl} controls style={{ width: 380 }} />
          )}
          {activeTab.mediaType === 'pdf' && (
            <PdfPreview url={activeTab.mediaUrl} fileName={activeTab.name} />
          )}
        </div>
      )}

      {showMonaco && (ed?.breadcrumbs !== false || isMarkdown) && (
        <div
          style={{
            height: 34,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '0 12px',
            fontSize: 11.5,
            color: 'var(--blaze-text-muted)',
            background: 'var(--blaze-bg)',
            borderBottom: '1px solid var(--blaze-border)',
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, overflow: 'hidden' }}>
            {ed?.breadcrumbs !== false &&
              relParts.map((part, i) => (
                <React.Fragment key={`${part}-${i}`}>
                  {i > 0 && <ChevronRight size={12} opacity={0.5} />}
                  <span style={{ color: i === relParts.length - 1 ? 'var(--blaze-text)' : 'var(--blaze-text-muted)' }}>
                    {part}
                  </span>
                </React.Fragment>
              ))}
          </div>

          {isMarkdown && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                background: 'var(--blaze-tab-inactive)',
                border: '1px solid var(--blaze-border)',
                borderRadius: 6,
                padding: 2,
                gap: 2,
                flexShrink: 0,
              }}
            >
              {(
                [
                  { id: 'source', label: 'Source', icon: <Code2 size={12} /> },
                  { id: 'split', label: 'Split', icon: <Columns2 size={12} /> },
                  { id: 'preview', label: 'Preview', icon: <Eye size={12} /> },
                ] as const
              ).map((m) => {
                const active = mdMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      if (activeTab) {
                        const latest = modelsRef.current.get(activeTab.path)?.getValue() ?? activeTab.content;
                        setMdContent(latest);
                      }
                      setMdMode(m.id);
                      requestAnimationFrame(() => editorRef.current?.layout());
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      background: active ? 'var(--blaze-tab-active)' : 'transparent',
                      color: active ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
                      border: 'none',
                      borderRadius: 4,
                      padding: '3px 9px',
                      fontSize: 11.5,
                      fontWeight: active ? 500 : 400,
                      boxShadow: active ? '0 1px 2px rgba(0,0,0,0.18)' : 'none',
                      cursor: 'pointer',
                    }}
                  >
                    {m.icon}
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Persistent Monaco host + optional live Markdown Preview */}
      <div style={{ flex: 1, minHeight: 0, display: showMonaco ? 'flex' : 'none', overflow: 'hidden' }}>
        <div
          ref={hostRef}
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            display: isMarkdown && mdMode === 'preview' ? 'none' : 'block',
          }}
          onContextMenu={(e) => {
            const target = e.target as HTMLElement | null;
            if (target?.closest('.minimap')) {
              e.preventDefault();
              e.stopPropagation();
              setMinimapMenu({ x: e.clientX, y: e.clientY });
            }
          }}
        />
        {isMarkdown && (mdMode === 'split' || mdMode === 'preview') && (
          <div
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              display: 'flex',
              borderLeft: mdMode === 'split' ? '1px solid var(--blaze-border)' : 'none',
            }}
          >
            <MarkdownPreview content={mdContent} basePath={activeTab?.path} />
          </div>
        )}
      </div>

      {minimapMenu && (
        <div
          style={{
            position: 'fixed',
            top: minimapMenu.y,
            left: minimapMenu.x,
            background: 'var(--blaze-panel)',
            border: '1px solid var(--blaze-border)',
            borderRadius: 6,
            padding: 4,
            minWidth: 190,
            zIndex: 300,
            boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
          }}
        >
          <button
            type="button"
            style={menuItemStyle}
            onClick={() => void toggleSetting(['appearance', 'minimap'], !(appCfg?.minimap ?? true))}
          >
            <span style={{ width: 16, display: 'inline-flex' }}>
              {(appCfg?.minimap ?? true) && <Check size={12} />}
            </span>
            Minimap
          </button>
          <button
            type="button"
            style={menuItemStyle}
            onClick={() =>
              void toggleSetting(
                ['appearance', 'minimapRenderCharacters'],
                !(appCfg?.minimapRenderCharacters ?? true)
              )
            }
          >
            <span style={{ width: 16, display: 'inline-flex' }}>
              {(appCfg?.minimapRenderCharacters ?? true) && <Check size={12} />}
            </span>
            Render Characters
          </button>
        </div>
      )}
    </div>
  );
}

const kbdStyle: React.CSSProperties = {
  background: 'var(--blaze-tab-active)',
  border: '1px solid var(--blaze-border)',
  borderRadius: 4,
  padding: '2px 6px',
  fontSize: 11,
  fontFamily: 'var(--blaze-font-mono)',
  color: 'var(--blaze-text)',
  marginRight: 4,
};

const menuItemStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  width: '100%',
  textAlign: 'left',
  background: 'transparent',
  border: 'none',
  borderRadius: 4,
  color: 'var(--blaze-text)',
  padding: '6px 10px',
  fontSize: 12,
  cursor: 'pointer',
};

const zoomBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  borderRadius: 5,
  color: 'var(--blaze-text)',
  padding: '4px 6px',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};
