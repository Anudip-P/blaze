import type { OnMount } from '@monaco-editor/react';
import { rpc } from './rpc';

type MonacoApi = Parameters<OnMount>[1];
type MonacoModel = ReturnType<MonacoApi['editor']['createModel']>;
type MonacoPosition = { lineNumber: number; column: number };

interface OpenDocEntry {
  serverId: string;
  uri: string;
  version: number;
  languageId: string;
}

interface LspRange {
  start: { line: number; character: number };
  end: { line: number; character: number };
}

interface LspDiagnostic {
  range: LspRange;
  severity?: number;
  message: string;
  source?: string;
  code?: string | number;
}

interface LspCompletionItem {
  label: string;
  kind?: number;
  detail?: string;
  documentation?: string | { value: string };
  insertText?: string;
  insertTextFormat?: number;
  filterText?: string;
  sortText?: string;
  textEdit?: { range: LspRange; newText: string };
}

interface LspLocation {
  uri: string;
  range: LspRange;
}

interface LspLocationLink {
  targetUri: string;
  targetRange: LspRange;
  targetSelectionRange?: LspRange;
}

const SEMANTIC_LEGEND = {
  tokenTypes: [
    'namespace', 'type', 'class', 'enum', 'interface', 'struct', 'typeParameter',
    'parameter', 'variable', 'property', 'enumMember', 'event', 'function',
    'method', 'macro', 'keyword', 'modifier', 'comment', 'string', 'number',
    'regexp', 'operator', 'decorator',
  ],
  tokenModifiers: [
    'declaration', 'definition', 'readonly', 'static', 'deprecated',
    'abstract', 'async', 'modification', 'documentation', 'defaultLibrary',
  ],
};

const LSP_LANGUAGES = [
  'c',
  'cpp',
  'python',
  'rust',
  'go',
  'typescript',
  'javascript',
  'html',
  'css',
  'scss',
  'json',
  'dart',
  'yaml',
  'java',
  'lua',
  'csharp',
  'shell',
  'sql',
  'dockerfile',
  'markdown',
  'php',
  'svelte',
  'vue',
];

const openDocs = new Map<string, OpenDocEntry>();
const openingInFlight = new Set<string>();
const readyServerByLang = new Map<string, Promise<string | null>>();
let bridgeInitialized = false;
let monacoRef: MonacoApi | null = null;
let openTargetHandler: ((fsPath: string, line: number, col: number) => void) | null = null;
let pendingReveal: { fsPath: string; line: number; col: number } | null = null;
const changeTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function consumePendingLspReveal(filePath: string): { lineNumber: number; column: number } | null {
  if (!pendingReveal) return null;
  if (pendingReveal.fsPath.toLowerCase() === filePath.toLowerCase()) {
    const pos = { lineNumber: pendingReveal.line, column: pendingReveal.col };
    pendingReveal = null;
    return pos;
  }
  return null;
}

function normalizeFsPath(monaco: MonacoApi, uriStr: string): string {
  try {
    return monaco.Uri.parse(uriStr).fsPath.toLowerCase();
  } catch {
    return uriStr.toLowerCase();
  }
}

function mapSeverity(monaco: MonacoApi, sev?: number): number {
  if (sev === 1) return monaco.MarkerSeverity.Error;
  if (sev === 2) return monaco.MarkerSeverity.Warning;
  if (sev === 4) return monaco.MarkerSeverity.Hint;
  return monaco.MarkerSeverity.Info;
}

function mapCompletionKind(monaco: MonacoApi, kind?: number): number {
  switch (kind) {
    case 2:
      return monaco.languages.CompletionItemKind.Method;
    case 3:
      return monaco.languages.CompletionItemKind.Function;
    case 4:
      return monaco.languages.CompletionItemKind.Constructor;
    case 5:
      return monaco.languages.CompletionItemKind.Field;
    case 6:
      return monaco.languages.CompletionItemKind.Variable;
    case 7:
      return monaco.languages.CompletionItemKind.Class;
    case 8:
      return monaco.languages.CompletionItemKind.Interface;
    case 9:
      return monaco.languages.CompletionItemKind.Module;
    case 10:
      return monaco.languages.CompletionItemKind.Property;
    case 13:
      return monaco.languages.CompletionItemKind.Enum;
    case 14:
      return monaco.languages.CompletionItemKind.Keyword;
    case 15:
      return monaco.languages.CompletionItemKind.Snippet;
    case 20:
      return monaco.languages.CompletionItemKind.EnumMember;
    case 21:
      return monaco.languages.CompletionItemKind.Constant;
    case 22:
      return monaco.languages.CompletionItemKind.Struct;
    default:
      return monaco.languages.CompletionItemKind.Text;
  }
}

async function ensureServerForLanguageSilent(languageId: string): Promise<string | null> {
  const cached = readyServerByLang.get(languageId);
  if (cached) return cached;

  const p = (async () => {
    try {
      window.dispatchEvent(new CustomEvent('blaze:lspStatus', { detail: { languageId, status: 'starting' } }));
      const res = await rpc.request<{ id: string; name: string; ready: boolean } | null>(
        'lsp',
        'ensureReady',
        { languageId }
      );
      if (!res?.ready) {
        readyServerByLang.delete(languageId);
        window.dispatchEvent(new CustomEvent('blaze:lspStatus', { detail: null }));
        return null;
      }
      window.dispatchEvent(
        new CustomEvent('blaze:lspStatus', { detail: { languageId, serverId: res.id, status: 'ready' } })
      );
      return res.id;
    } catch {
      readyServerByLang.delete(languageId);
      window.dispatchEvent(new CustomEvent('blaze:lspStatus', { detail: null }));
      return null;
    }
  })();

  readyServerByLang.set(languageId, p);
  return p;
}

export function initLspMonacoBridge(
  monaco: MonacoApi,
  onOpenTarget?: (fsPath: string, line: number, col: number) => void
): void {
  monacoRef = monaco;
  if (onOpenTarget) openTargetHandler = onOpenTarget;
  if (bridgeInitialized) return;
  bridgeInitialized = true;

  // Handle cross-file Ctrl+Click / Go-to-Definition navigation
  monaco.editor.registerEditorOpener({
    openCodeEditor(
      source: {
        getModel: () => MonacoModel | null;
        setPosition: (pos: MonacoPosition) => void;
        revealPositionInCenter: (pos: MonacoPosition) => void;
        focus: () => void;
      },
      resource: { fsPath?: string },
      selectionOrPosition?:
        | { startLineNumber: number; startColumn: number }
        | { lineNumber: number; column: number }
    ) {
      const targetPath = resource.fsPath;
      if (!targetPath) return false;

      let line = 1;
      let col = 1;
      if (selectionOrPosition) {
        if ('startLineNumber' in selectionOrPosition) {
          line = selectionOrPosition.startLineNumber;
          col = selectionOrPosition.startColumn;
        } else if ('lineNumber' in selectionOrPosition) {
          line = selectionOrPosition.lineNumber;
          col = selectionOrPosition.column;
        }
      }

      const currentModel = source.getModel();
      if (currentModel && currentModel.uri.fsPath.toLowerCase() === targetPath.toLowerCase()) {
        source.setPosition({ lineNumber: line, column: col });
        source.revealPositionInCenter({ lineNumber: line, column: col });
        source.focus();
        return true;
      }

      if (openTargetHandler) {
        pendingReveal = { fsPath: targetPath, line, col };
        openTargetHandler(targetPath, line, col);
        return true;
      }
      return false;
    },
  });

  // Listen for publishDiagnostics from core LspManager
  rpc.onEvent((ev) => {
    if (ev.channel !== 'lsp' || ev.event !== 'diagnostics' || !monacoRef) return;
    const payload = ev.data as { uri?: string; diagnostics?: LspDiagnostic[] };
    if (!payload?.uri) return;

    const targetFs = normalizeFsPath(monacoRef, payload.uri);
    const model = monacoRef.editor
      .getModels()
      .find((m: MonacoModel) => m.uri.fsPath.toLowerCase() === targetFs);
    if (!model || model.isDisposed()) return;

    const markers = (payload.diagnostics ?? []).map((d) => ({
      severity: mapSeverity(monacoRef!, d.severity),
      message: d.message,
      source: d.source || 'lsp',
      code: d.code !== undefined ? String(d.code) : undefined,
      startLineNumber: Math.max(1, d.range.start.line + 1),
      startColumn: Math.max(1, d.range.start.character + 1),
      endLineNumber: Math.max(1, d.range.end.line + 1),
      endColumn: Math.max(1, d.range.end.character + 1),
    }));

    monacoRef.editor.setModelMarkers(model, 'blaze-lsp', markers);
  });

  // Register completion, hover, and definition providers for all supported languages
  for (const lang of LSP_LANGUAGES) {
    monaco.languages.registerCompletionItemProvider(lang, {
      triggerCharacters: ['.', ':', '>', '/', '"', '<', '@'],
      provideCompletionItems: async (model: MonacoModel, position: MonacoPosition) => {
        const entry = openDocs.get(model.uri.fsPath.toLowerCase());
        if (!entry) return { suggestions: [] };

        try {
          const result = await rpc.request<
            LspCompletionItem[] | { items?: LspCompletionItem[] } | null
          >('lsp', 'request', {
            id: entry.serverId,
            method: 'textDocument/completion',
            params: {
              textDocument: { uri: entry.uri },
              position: { line: position.lineNumber - 1, character: position.column - 1 },
            },
          });

          const rawItems = Array.isArray(result) ? result : result?.items ?? [];
          const word = model.getWordUntilPosition(position);
          const defaultRange = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn,
          };

          const suggestions = rawItems.slice(0, 120).map((item) => {
            const range = item.textEdit?.range
              ? {
                  startLineNumber: item.textEdit.range.start.line + 1,
                  startColumn: item.textEdit.range.start.character + 1,
                  endLineNumber: item.textEdit.range.end.line + 1,
                  endColumn: item.textEdit.range.end.character + 1,
                }
              : defaultRange;
            return {
              label: item.label,
              kind: mapCompletionKind(monaco, item.kind),
              detail: item.detail,
              documentation:
                typeof item.documentation === 'string'
                  ? item.documentation
                  : item.documentation?.value,
              insertText: item.textEdit?.newText ?? item.insertText ?? item.label,
              insertTextRules:
                item.insertTextFormat === 2
                  ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
                  : undefined,
              filterText: item.filterText,
              sortText: item.sortText,
              range,
            };
          });

          return { suggestions };
        } catch {
          return { suggestions: [] };
        }
      },
    });

    monaco.languages.registerHoverProvider(lang, {
      provideHover: async (model: MonacoModel, position: MonacoPosition) => {
        const entry = openDocs.get(model.uri.fsPath.toLowerCase());
        if (!entry) return null;

        try {
          const res = await Promise.race([
            rpc.request<{
              contents?: string | { value: string; language?: string } | Array<string | { value: string; language?: string }>;
              range?: LspRange;
            } | null>('lsp', 'request', {
              id: entry.serverId,
              method: 'textDocument/hover',
              params: {
                textDocument: { uri: entry.uri },
                position: { line: position.lineNumber - 1, character: position.column - 1 },
              },
            }),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
          ]);
          if (!res?.contents) return null;
          const parts = Array.isArray(res.contents) ? res.contents : [res.contents];
          const markdown = parts
            .map((c) => {
              if (typeof c === 'string') return { value: c };
              if (c.language) return { value: `\`\`\`${c.language}\n${c.value}\n\`\`\`` };
              return { value: c.value };
            })
            .filter((c) => c.value);
          if (markdown.length === 0) return null;
          return {
            contents: markdown,
            range: res.range
              ? {
                  startLineNumber: res.range.start.line + 1,
                  startColumn: res.range.start.character + 1,
                  endLineNumber: res.range.end.line + 1,
                  endColumn: res.range.end.character + 1,
                }
              : undefined,
          };
        } catch {
          return null;
        }
      },
    });

    monaco.languages.registerDefinitionProvider(lang, {
      provideDefinition: async (model: MonacoModel, position: MonacoPosition) => {
        const entry = openDocs.get(model.uri.fsPath.toLowerCase());
        if (!entry) return null;

        try {
          const result = await rpc.request<
            LspLocation | LspLocation[] | LspLocationLink[] | null
          >('lsp', 'request', {
            id: entry.serverId,
            method: 'textDocument/definition',
            params: {
              textDocument: { uri: entry.uri },
              position: { line: position.lineNumber - 1, character: position.column - 1 },
            },
          });
          if (!result) return null;

          const items = Array.isArray(result) ? result : [result];
          return items
            .map((loc) => {
              const targetUri = 'targetUri' in loc ? loc.targetUri : loc.uri;
              const r =
                'targetSelectionRange' in loc && loc.targetSelectionRange
                  ? loc.targetSelectionRange
                  : 'targetRange' in loc
                  ? loc.targetRange
                  : loc.range;
              if (!targetUri || !r) return null;
              return {
                uri: monaco.Uri.parse(targetUri),
                range: {
                  startLineNumber: Math.max(1, r.start.line + 1),
                  startColumn: Math.max(1, r.start.character + 1),
                  endLineNumber: Math.max(1, r.end.line + 1),
                  endColumn: Math.max(1, r.end.character + 1),
                },
              };
            })
            .filter(
              (
                x
              ): x is {
                uri: ReturnType<MonacoApi['Uri']['parse']>;
                range: { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number };
              } => Boolean(x)
            );
        } catch {
          return null;
        }
      },
    });

    monaco.languages.registerDocumentSemanticTokensProvider(lang, {
      getLegend: () => SEMANTIC_LEGEND,
      provideDocumentSemanticTokens: async (model: MonacoModel) => {
        const entry = openDocs.get(model.uri.fsPath.toLowerCase());
        if (!entry) return null;
        try {
          const result = await rpc.request<{ data?: number[] } | null>('lsp', 'request', {
            id: entry.serverId,
            method: 'textDocument/semanticTokens/full',
            params: {
              textDocument: { uri: entry.uri },
            },
          });
          if (!result || !Array.isArray(result.data) || result.data.length === 0) return null;
          return {
            data: new Uint32Array(result.data),
          };
        } catch {
          return null;
        }
      },
      releaseDocumentSemanticTokens: () => {},
    });
  }
}

export async function notifyLspDidOpen(
  filePath: string,
  languageId: string,
  text: string
): Promise<void> {
  if (!monacoRef || !filePath || filePath.startsWith('blaze://')) return;
  const key = monacoRef.Uri.file(filePath).fsPath.toLowerCase();
  if (openDocs.has(key) || openingInFlight.has(key)) return;

  openingInFlight.add(key);
  try {
    const serverId = await ensureServerForLanguageSilent(languageId);
    if (!serverId || !monacoRef) return;

    const currentModel = monacoRef.editor
      .getModels()
      .find((m: MonacoModel) => m.uri.fsPath.toLowerCase() === key);
    if (currentModel && currentModel.isDisposed()) return;

    const latestText = currentModel ? currentModel.getValue() : text;
    const uri = monacoRef.Uri.file(filePath).toString();
    openDocs.set(key, { serverId, uri, version: 1, languageId });

    await rpc.request('lsp', 'notify', {
      id: serverId,
      method: 'textDocument/didOpen',
      params: {
        textDocument: {
          uri,
          languageId,
          version: 1,
          text: latestText,
        },
      },
    });
  } catch {
    openDocs.delete(key);
  } finally {
    openingInFlight.delete(key);
  }
}

export function notifyLspDidChange(filePath: string, text: string): void {
  if (!monacoRef || !filePath) return;
  const key = monacoRef.Uri.file(filePath).fsPath.toLowerCase();
  const entry = openDocs.get(key);
  if (!entry) return;

  const prevTimer = changeTimers.get(key);
  if (prevTimer) clearTimeout(prevTimer);

  changeTimers.set(
    key,
    setTimeout(() => {
      changeTimers.delete(key);
      entry.version += 1;
      void rpc
        .request('lsp', 'notify', {
          id: entry.serverId,
          method: 'textDocument/didChange',
          params: {
            textDocument: { uri: entry.uri, version: entry.version },
            contentChanges: [{ text }],
          },
        })
        .catch(() => {});
    }, 100)
  );
}

export function notifyLspDidClose(filePath: string): void {
  if (!monacoRef || !filePath) return;
  const key = monacoRef.Uri.file(filePath).fsPath.toLowerCase();
  const entry = openDocs.get(key);
  if (!entry) return;

  const prevTimer = changeTimers.get(key);
  if (prevTimer) {
    clearTimeout(prevTimer);
    changeTimers.delete(key);
  }
  openDocs.delete(key);

  void rpc
    .request('lsp', 'notify', {
      id: entry.serverId,
      method: 'textDocument/didClose',
      params: {
        textDocument: { uri: entry.uri },
      },
    })
    .catch(() => {});
}
