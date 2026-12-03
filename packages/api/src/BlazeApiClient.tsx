'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Braces,
  Check,
  ChevronDown,
  ChevronRight,
  Columns2,
  Cookie,
  Copy,
  Download,
  Eraser,
  FileCode,
  Files,
  FileText,
  Folder,
  FolderPlus,
  Link2,
  ListFilter,
  PanelRight,
  Paperclip,
  Plus,
  Rows2,
  Search,
  Send,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Trash2,
  Type,
  Upload,
  Variable,
  Wand2,
  WrapText,
  X,
} from 'lucide-react';
import {
  createEmptyApiDocument,
  createNewRequest,
  parseApiDocument,
  serializeApiDocument,
  type ApiCollection,
  type ApiFormFile,
  type ApiKeyValue,
  type ApiRequestItem,
  type BlazeApiDocument,
  type HttpMethod,
  type SavedApiResponse,
} from './schema';
import { FONT_CODE, FONT_UI, interpolateVars, VarInput } from './VarInput';

export interface FormPartPayload {
  key: string;
  fieldType: 'text' | 'file';
  value?: string;
  files?: Array<{ name: string; type: string; dataBase64: string }>;
}

export type HttpExecutor = (req: {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
  formParts?: FormPartPayload[];
}) => Promise<{
  ok: boolean;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  setCookies: string[];
  body: string;
  sizeBytes: number;
  durationMs: number;
  timestampz: string;
  error?: string;
}>;

export interface BlazeApiClientProps {
  value: string;
  onChange?: (nextJson: string) => void;
  onExecute: HttpExecutor;
  headerRightExtra?: React.ReactNode;
}

const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

const METHOD_COLORS: Record<HttpMethod, string> = {
  GET: '#22c55e',
  POST: '#f59e0b',
  PUT: '#3b82f6',
  PATCH: '#a855f7',
  DELETE: '#ef4444',
  HEAD: '#06b6d4',
  OPTIONS: '#ec4899',
};

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function tryPrettyJson(text: string): { formatted: string; isJson: boolean } {
  try {
    return { formatted: JSON.stringify(JSON.parse(text), null, 2), isJson: true };
  } catch {
    return { formatted: text, isJson: false };
  }
}

function readFileAsApiFormFile(file: File): Promise<ApiFormFile> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      const dataBase64 = comma >= 0 ? result.slice(comma + 1) : result;
      resolve({
        name: file.name,
        type: file.type || 'application/octet-stream',
        size: file.size,
        dataBase64,
      });
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function BlazeApiClient({ value, onChange, onExecute, headerRightExtra }: BlazeApiClientProps) {
  const initialDoc = useMemo(() => {
    const res = parseApiDocument(value);
    return res.ok ? res.doc : createEmptyApiDocument();
  }, []);

  const [doc, setDoc] = useState<BlazeApiDocument>(initialDoc);
  const [search, setSearch] = useState('');
  const [reqTab, setReqTab] = useState<'params' | 'auth' | 'headers' | 'body' | 'cookies' | 'vars'>('params');
  const [resTab, setResTab] = useState<'pretty' | 'raw' | 'headers' | 'cookies'>('pretty');
  const [layoutMode, setLayoutMode] = useState<'stack' | 'split' | 'response'>('stack');
  const [sending, setSending] = useState(false);
  const [dragReqId, setDragReqId] = useState<string | null>(null);
  const [copiedRes, setCopiedRes] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [wrapRes, setWrapRes] = useState(true);
  const [resSearch, setResSearch] = useState('');
  const [newColName, setNewColName] = useState('');
  const [addingCol, setAddingCol] = useState(false);

  const lastEmittedRef = useRef(value);
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (value === lastEmittedRef.current) return;
    const res = parseApiDocument(value);
    if (res.ok) {
      setDoc(res.doc);
      lastEmittedRef.current = value;
    }
  }, [value]);

  const emitDoc = useCallback(
    (next: BlazeApiDocument) => {
      const stamped = { ...next, updatedAt: new Date().toISOString() };
      setDoc(stamped);
      const json = serializeApiDocument(stamped);
      lastEmittedRef.current = json;
      onChange?.(json);
    },
    [onChange]
  );

  useEffect(() => {
    if (value.trim() === '') {
      const json = serializeApiDocument(doc);
      lastEmittedRef.current = json;
      onChange?.(json);
    }
  }, []);

  const activeReq = useMemo(
    () => doc.requests.find((r) => r.id === doc.activeRequestId) ?? doc.requests[0]!,
    [doc.activeRequestId, doc.requests]
  );

  const updateActiveReq = (patch: Partial<ApiRequestItem>) => {
    const now = new Date().toISOString();
    emitDoc({
      ...doc,
      requests: doc.requests.map((r) =>
        r.id === activeReq.id ? { ...r, ...patch, updatedAt: now } : r
      ),
    });
  };

  const addRequest = (collectionId: string | null = null) => {
    const req = createNewRequest(`Request ${doc.requests.length + 1}`, collectionId);
    emitDoc({
      ...doc,
      requests: [...doc.requests, req],
      activeRequestId: req.id,
    });
  };

  const deleteRequest = (id: string) => {
    if (doc.requests.length <= 1) return;
    const nextReqs = doc.requests.filter((r) => r.id !== id);
    emitDoc({
      ...doc,
      requests: nextReqs,
      activeRequestId: doc.activeRequestId === id ? nextReqs[0]!.id : doc.activeRequestId,
    });
  };

  const duplicateRequest = (id: string) => {
    const orig = doc.requests.find((r) => r.id === id);
    if (!orig) return;
    const copy: ApiRequestItem = {
      ...JSON.parse(JSON.stringify(orig)),
      id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${orig.name} (Copy)`,
      lastResponse: null,
      updatedAt: new Date().toISOString(),
    };
    const idx = doc.requests.findIndex((r) => r.id === id);
    const nextReqs = [...doc.requests];
    nextReqs.splice(idx + 1, 0, copy);
    emitDoc({
      ...doc,
      requests: nextReqs,
      activeRequestId: copy.id,
    });
  };

  const createCollection = () => {
    const name = newColName.trim();
    if (!name) return;
    const col: ApiCollection = {
      id: `col_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      collapsed: false,
    };
    emitDoc({ ...doc, collections: [...doc.collections, col] });
    setNewColName('');
    setAddingCol(false);
  };

  const deleteCollection = (colId: string) => {
    emitDoc({
      ...doc,
      collections: doc.collections.filter((c) => c.id !== colId),
      requests: doc.requests.map((r) => (r.collectionId === colId ? { ...r, collectionId: null } : r)),
    });
  };

  const moveRequestToCollection = (reqId: string, collectionId: string | null) => {
    emitDoc({
      ...doc,
      requests: doc.requests.map((r) => (r.id === reqId ? { ...r, collectionId } : r)),
    });
    setDragReqId(null);
  };

  const handleSend = async () => {
    if (sending) return;
    setSending(true);
    try {
      const vars = doc.variables;
      let finalUrl = interpolateVars(activeReq.url.trim(), vars);
      if (finalUrl && !/^https?:\/\//i.test(finalUrl)) {
        finalUrl = `https://${finalUrl}`;
      }

      const urlObj = new URL(finalUrl);
      for (const p of activeReq.params) {
        if (p.enabled && p.key.trim()) {
          urlObj.searchParams.set(
            interpolateVars(p.key.trim(), vars),
            interpolateVars(p.value, vars)
          );
        }
      }

      const headers: Record<string, string> = {};
      for (const h of activeReq.headers) {
        if (h.enabled && h.key.trim()) {
          headers[interpolateVars(h.key.trim(), vars)] = interpolateVars(h.value, vars);
        }
      }

      const auth = activeReq.auth;
      if (auth.type === 'bearer' && auth.bearerToken) {
        headers['Authorization'] = `Bearer ${interpolateVars(auth.bearerToken, vars)}`;
      } else if (auth.type === 'basic') {
        const user = interpolateVars(auth.basicUser ?? '', vars);
        const pass = interpolateVars(auth.basicPass ?? '', vars);
        headers['Authorization'] = `Basic ${btoa(`${user}:${pass}`)}`;
      } else if (auth.type === 'apikey' && auth.apiKeyName) {
        const k = interpolateVars(auth.apiKeyName, vars);
        const v = interpolateVars(auth.apiKeyValue ?? '', vars);
        if (auth.apiKeyIn === 'query') {
          urlObj.searchParams.set(k, v);
        } else {
          headers[k] = v;
        }
      }

      const cookiePairs: string[] = [];
      for (const c of [...doc.sessionCookies, ...activeReq.cookies]) {
        if (c.enabled && c.key.trim()) {
          cookiePairs.push(`${interpolateVars(c.key.trim(), vars)}=${interpolateVars(c.value, vars)}`);
        }
      }
      if (cookiePairs.length > 0 && !headers['Cookie']) {
        headers['Cookie'] = cookiePairs.join('; ');
      }

      let bodyStr: string | undefined;
      let formParts: FormPartPayload[] | undefined;

      if (activeReq.bodyType === 'json') {
        bodyStr = interpolateVars(activeReq.bodyText, vars);
        if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
      } else if (activeReq.bodyType === 'raw') {
        bodyStr = interpolateVars(activeReq.bodyText, vars);
      } else if (activeReq.bodyType === 'urlencoded') {
        const sp = new URLSearchParams();
        for (const f of activeReq.formFields) {
          if (f.enabled && f.key.trim()) {
            sp.append(interpolateVars(f.key.trim(), vars), interpolateVars(f.value, vars));
          }
        }
        bodyStr = sp.toString();
        if (!headers['Content-Type']) {
          headers['Content-Type'] = 'application/x-www-form-urlencoded';
        }
      } else if (activeReq.bodyType === 'form') {
        formParts = [];
        for (const f of activeReq.formFields) {
          if (!f.enabled || !f.key.trim()) continue;
          const k = interpolateVars(f.key.trim(), vars);
          if (f.fieldType === 'file') {
            formParts.push({
              key: k,
              fieldType: 'file',
              files: (f.files ?? []).map((file) => ({
                name: file.name,
                type: file.type,
                dataBase64: file.dataBase64,
              })),
            });
          } else {
            formParts.push({
              key: k,
              fieldType: 'text',
              value: interpolateVars(f.value, vars),
            });
          }
        }
      }

      const res = await onExecute({
        method: activeReq.method,
        url: urlObj.toString(),
        headers,
        body: bodyStr,
        formParts,
      });

      const saved: SavedApiResponse = {
        status: res.status,
        statusText: res.statusText,
        headers: res.headers,
        setCookies: res.setCookies,
        body: res.body,
        sizeBytes: res.sizeBytes,
        durationMs: res.durationMs,
        timestampz: res.timestampz,
        error: res.error,
      };

      let nextSessionCookies = [...doc.sessionCookies];
      for (const rawCookie of res.setCookies ?? []) {
        const firstPart = rawCookie.split(';')[0] ?? '';
        const eq = firstPart.indexOf('=');
        if (eq > 0) {
          const ck = firstPart.slice(0, eq).trim();
          const cv = firstPart.slice(eq + 1).trim();
          const existingIdx = nextSessionCookies.findIndex((x) => x.key === ck);
          if (existingIdx >= 0) {
            nextSessionCookies[existingIdx] = { ...nextSessionCookies[existingIdx]!, value: cv, enabled: true };
          } else {
            nextSessionCookies.push({
              id: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              key: ck,
              value: cv,
              enabled: true,
            });
          }
        }
      }

      const now = new Date().toISOString();
      emitDoc({
        ...doc,
        sessionCookies: nextSessionCookies,
        requests: doc.requests.map((r) =>
          r.id === activeReq.id ? { ...r, lastResponse: saved, updatedAt: now } : r
        ),
      });
    } catch (err) {
      const saved: SavedApiResponse = {
        status: 0,
        statusText: 'Error',
        headers: {},
        setCookies: [],
        body: '',
        sizeBytes: 0,
        durationMs: 0,
        timestampz: new Date().toISOString(),
        error: err instanceof Error ? err.message : String(err),
      };
      updateActiveReq({ lastResponse: saved });
    } finally {
      setSending(false);
    }
  };

  const insertVarIntoBody = (varKey: string) => {
    const clean = varKey.trim().replace(/^@/, '');
    if (!clean) return;
    const token = `@${clean}`;
    const el = bodyTextareaRef.current;
    if (!el) {
      updateActiveReq({ bodyText: `${activeReq.bodyText}${token}` });
      return;
    }
    const start = el.selectionStart ?? activeReq.bodyText.length;
    const end = el.selectionEnd ?? start;
    const next = `${activeReq.bodyText.slice(0, start)}${token}${activeReq.bodyText.slice(end)}`;
    updateActiveReq({ bodyText: next });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return doc.requests;
    return doc.requests.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.url.toLowerCase().includes(q) ||
        r.method.toLowerCase().includes(q)
    );
  }, [doc.requests, search]);

  const ungrouped = filteredRequests.filter((r) => !r.collectionId);
  const resp = activeReq.lastResponse;
  const enabledVars = doc.variables.filter((v) => v.enabled && v.key.trim());

  const prettyResult = useMemo(() => (resp ? tryPrettyJson(resp.body) : { formatted: '', isJson: false }), [resp?.body]);

  const resolvedUrlPreview = useMemo(() => {
    const vars = doc.variables;
    const base = interpolateVars(activeReq.url.trim(), vars);
    if (!base) return '';
    try {
      const normalized = /^https?:\/\//i.test(base) ? base : `https://${base}`;
      const u = new URL(normalized);
      for (const p of activeReq.params) {
        if (p.enabled && p.key.trim()) {
          u.searchParams.set(interpolateVars(p.key.trim(), vars), interpolateVars(p.value, vars));
        }
      }
      return u.toString();
    } catch {
      return base;
    }
  }, [activeReq.url, activeReq.params, doc.variables]);

  const jsonBodyStatus = useMemo(() => {
    if (activeReq.bodyType !== 'json' || !activeReq.bodyText.trim()) return null;
    try {
      JSON.parse(interpolateVars(activeReq.bodyText, doc.variables));
      return 'valid' as const;
    } catch {
      return 'invalid' as const;
    }
  }, [activeReq.bodyType, activeReq.bodyText, doc.variables]);

  const copyAsCurl = () => {
    const vars = doc.variables;
    const parts: string[] = [`curl -X ${activeReq.method}`];
    parts.push(`"${resolvedUrlPreview || activeReq.url}"`);
    for (const h of activeReq.headers) {
      if (h.enabled && h.key.trim()) {
        parts.push(`-H "${interpolateVars(h.key.trim(), vars)}: ${interpolateVars(h.value, vars)}"`);
      }
    }
    if (activeReq.auth.type === 'bearer' && activeReq.auth.bearerToken) {
      parts.push(`-H "Authorization: Bearer ${interpolateVars(activeReq.auth.bearerToken, vars)}"`);
    }
    if ((activeReq.bodyType === 'json' || activeReq.bodyType === 'raw') && activeReq.bodyText.trim()) {
      const body = interpolateVars(activeReq.bodyText, vars).replace(/"/g, '\\"');
      parts.push(`-d "${body}"`);
    }
    void navigator.clipboard.writeText(parts.join(' \\\n  '));
    setCopiedCurl(true);
    setTimeout(() => setCopiedCurl(false), 1500);
  };

  return (
    <div
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          void handleSend();
        }
      }}
      style={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        background: 'var(--blaze-bg)',
        color: 'var(--blaze-text)',
        fontFamily: FONT_UI,
      }}
    >
      {/* Left Collections & Grouping Sidebar */}
      <aside
        style={{
          width: 244,
          borderRight: '1px solid var(--blaze-border)',
          background: 'var(--blaze-panel)',
          display: 'flex',
          flexDirection: 'column',
          flexShrink: 0,
        }}
      >
        <div
          style={{
            padding: '10px',
            borderBottom: '1px solid var(--blaze-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--blaze-text-muted)', letterSpacing: '0.05em' }}>
              COLLECTIONS
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                title="New Collection"
                onClick={() => setAddingCol((v) => !v)}
                style={smallIconBtn}
              >
                <FolderPlus size={14} />
              </button>
              <button
                type="button"
                title="New Request"
                onClick={() => addRequest(null)}
                style={smallIconBtn}
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          {addingCol && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createCollection();
              }}
              style={{ display: 'flex', gap: 4 }}
            >
              <input
                autoFocus
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                placeholder="Collection name..."
                style={{ ...inputBoxStyle, flex: 1, minWidth: 0, height: 26, fontSize: 11.5 }}
              />
              <button type="submit" style={accentMiniBtn}>
                Add
              </button>
            </form>
          )}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              padding: '5px 9px',
              borderRadius: 6,
              border: '1px solid var(--blaze-border)',
              background: 'var(--blaze-bg)',
            }}
          >
            <Search size={13} color="var(--blaze-text-muted)" style={{ flexShrink: 0 }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search requests..."
              style={{
                flex: 1,
                minWidth: 0,
                width: '100%',
                border: 'none',
                background: 'transparent',
                color: 'var(--blaze-text)',
                fontFamily: FONT_UI,
                fontSize: 12,
                outline: 'none',
              }}
            />
            {search && (
              <button
                type="button"
                title="Clear Search"
                onClick={() => setSearch('')}
                style={{ ...smallIconBtn, padding: 1 }}
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Collections & Drag-and-Drop Request Tree */}
        <div
          style={{ flex: 1, overflowY: 'auto', padding: 6, display: 'flex', flexDirection: 'column', gap: 4 }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (dragReqId) moveRequestToCollection(dragReqId, null);
          }}
        >
          {doc.collections.map((col) => {
            const items = filteredRequests.filter((r) => r.collectionId === col.id);
            return (
              <div
                key={col.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (dragReqId) moveRequestToCollection(dragReqId, col.id);
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: 2 }}
              >
                <div
                  onClick={() =>
                    emitDoc({
                      ...doc,
                      collections: doc.collections.map((c) =>
                        c.id === col.id ? { ...c, collapsed: !c.collapsed } : c
                      ),
                    })
                  }
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '5px 6px',
                    borderRadius: 5,
                    cursor: 'pointer',
                    background: 'var(--blaze-hover)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                    {col.collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                    <Folder size={13} color="var(--blaze-accent)" />
                    <span style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {col.name}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <button
                      type="button"
                      title="Add Request to Collection"
                      onClick={(e) => {
                        e.stopPropagation();
                        addRequest(col.id);
                      }}
                      style={smallIconBtn}
                    >
                      <Plus size={11} />
                    </button>
                    <button
                      type="button"
                      title="Delete Collection"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteCollection(col.id);
                      }}
                      style={smallIconBtn}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>

                {!col.collapsed &&
                  items.map((r) => (
                    <RequestRow
                      key={r.id}
                      req={r}
                      active={r.id === activeReq.id}
                      indented
                      onSelect={() => emitDoc({ ...doc, activeRequestId: r.id })}
                      onDuplicate={() => duplicateRequest(r.id)}
                      onDelete={() => deleteRequest(r.id)}
                      onDragStart={() => setDragReqId(r.id)}
                      canDelete={doc.requests.length > 1}
                    />
                  ))}
              </div>
            );
          })}

          {ungrouped.map((r) => (
            <RequestRow
              key={r.id}
              req={r}
              active={r.id === activeReq.id}
              onSelect={() => emitDoc({ ...doc, activeRequestId: r.id })}
              onDuplicate={() => duplicateRequest(r.id)}
              onDelete={() => deleteRequest(r.id)}
              onDragStart={() => setDragReqId(r.id)}
              canDelete={doc.requests.length > 1}
            />
          ))}
        </div>
      </aside>

      {/* Main Request & Response Area */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {/* Request Title + Layout Toggle + URL Bar */}
        <div
          style={{
            padding: '10px 14px',
            borderBottom: '1px solid var(--blaze-border)',
            background: 'var(--blaze-panel)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <input
              value={activeReq.name}
              onChange={(e) => updateActiveReq({ name: e.target.value })}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--blaze-text)',
                fontFamily: FONT_UI,
                fontSize: 13.5,
                fontWeight: 600,
                outline: 'none',
                flex: 1,
                minWidth: 0,
              }}
            />

            {/* Markdown-style View Mode Segmented Toggle */}
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                background: 'var(--blaze-bg)',
                border: '1px solid var(--blaze-border)',
                borderRadius: 6,
                padding: 2,
                gap: 2,
                flexShrink: 0,
              }}
            >
              {(
                [
                  { id: 'stack', label: 'Stack', icon: <Rows2 size={12} /> },
                  { id: 'split', label: 'Split', icon: <Columns2 size={12} /> },
                  { id: 'response', label: 'Response', icon: <PanelRight size={12} /> },
                ] as const
              ).map((m) => {
                const active = layoutMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setLayoutMode(m.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      background: active ? 'var(--blaze-tab-active)' : 'transparent',
                      color: active ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
                      border: 'none',
                      borderRadius: 4,
                      padding: '3px 9px',
                      fontFamily: FONT_UI,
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

            {headerRightExtra}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <select
              value={activeReq.method}
              onChange={(e) => updateActiveReq({ method: e.target.value as HttpMethod })}
              style={{
                ...inputBoxStyle,
                height: 34,
                fontFamily: FONT_UI,
                fontWeight: 700,
                color: METHOD_COLORS[activeReq.method],
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              {HTTP_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>

            <VarInput
              value={activeReq.url}
              onChange={(url) => updateActiveReq({ url })}
              vars={doc.variables}
              placeholder="https://api.example.com/v1/users or @baseUrl/todos/1"
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSend();
              }}
              containerStyle={{ flex: 1, height: 34 }}
              style={{ fontSize: 12.5 }}
            />

            <button
              type="button"
              title="Copy as cURL"
              onClick={copyAsCurl}
              style={{
                height: 34,
                padding: '0 10px',
                borderRadius: 6,
                border: '1px solid var(--blaze-border)',
                background: 'var(--blaze-bg)',
                color: copiedCurl ? 'var(--blaze-accent)' : 'var(--blaze-text-muted)',
                fontFamily: FONT_UI,
                fontSize: 11.5,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <Terminal size={13} />
              <span>{copiedCurl ? 'Copied' : 'cURL'}</span>
            </button>

            <button
              type="button"
              title="Send Request (Ctrl+Enter)"
              onClick={() => void handleSend()}
              disabled={sending}
              style={{
                height: 34,
                padding: '0 16px',
                borderRadius: 6,
                border: 'none',
                background: 'var(--blaze-accent)',
                color: 'var(--blaze-accent-fg, #09090b)',
                fontFamily: FONT_UI,
                fontWeight: 700,
                fontSize: 12.5,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: sending ? 'wait' : 'pointer',
                opacity: sending ? 0.7 : 1,
                flexShrink: 0,
              }}
            >
              <Send size={13} />
              <span>{sending ? 'Sending...' : 'Send'}</span>
            </button>
          </div>

          {resolvedUrlPreview && (activeReq.url.includes('@') || activeReq.params.some((p) => p.enabled && p.key.trim())) && (
            <div
              style={{
                fontSize: 11,
                color: 'var(--blaze-text-muted)',
                fontFamily: FONT_UI,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={resolvedUrlPreview}
            >
              Resolved: <span style={{ color: 'var(--blaze-text)' }}>{resolvedUrlPreview}</span>
            </div>
          )}
        </div>

        {/* Request + Response Panes */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: layoutMode === 'split' ? 'row' : 'column',
          }}
        >
          {/* Request Config Pane */}
          {layoutMode !== 'response' && (
            <div
              style={{
                flex: layoutMode === 'split' ? 1 : '0 0 46%',
                minHeight: 0,
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                borderBottom: layoutMode === 'stack' ? '1px solid var(--blaze-border)' : 'none',
                borderRight: layoutMode === 'split' ? '1px solid var(--blaze-border)' : 'none',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '6px 14px',
                  borderBottom: '1px solid var(--blaze-border)',
                  background: 'var(--blaze-panel)',
                  overflowX: 'auto',
                }}
              >
                {(
                  [
                    { id: 'params', label: `Params (${activeReq.params.length})`, icon: <SlidersHorizontal size={12} /> },
                    { id: 'auth', label: 'Authorization', icon: <Shield size={12} /> },
                    { id: 'headers', label: `Headers (${activeReq.headers.length})`, icon: <ListFilter size={12} /> },
                    { id: 'body', label: 'Body', icon: <Braces size={12} /> },
                    { id: 'cookies', label: `Cookies (${doc.sessionCookies.length + activeReq.cookies.length})`, icon: <Cookie size={12} /> },
                    { id: 'vars', label: `Vars @key (${doc.variables.length})`, icon: <Variable size={12} /> },
                  ] as const
                ).map((t) => {
                  const active = reqTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setReqTab(t.id)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '4px 10px',
                        borderRadius: 5,
                        border: 'none',
                        background: active ? 'var(--blaze-selection)' : 'transparent',
                        color: active ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
                        fontFamily: FONT_UI,
                        fontSize: 12,
                        fontWeight: active ? 600 : 400,
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      {t.icon}
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <div style={{ flex: 1, overflowY: 'auto', padding: 12 }}>
                {reqTab === 'params' && (
                  <KeyValueEditor
                    items={activeReq.params}
                    vars={doc.variables}
                    keyPlaceholder="Query key"
                    valuePlaceholder="Value or @key"
                    onChange={(params) => updateActiveReq({ params })}
                  />
                )}

                {reqTab === 'headers' && (
                  <KeyValueEditor
                    items={activeReq.headers}
                    vars={doc.variables}
                    keyPlaceholder="Header name"
                    valuePlaceholder="Header value or @key"
                    onChange={(headers) => updateActiveReq({ headers })}
                  />
                )}

                {reqTab === 'auth' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 540 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 12, color: 'var(--blaze-text-muted)', width: 90 }}>Auth Type</span>
                      <select
                        value={activeReq.auth.type}
                        onChange={(e) =>
                          updateActiveReq({
                            auth: { ...activeReq.auth, type: e.target.value as ApiRequestItem['auth']['type'] },
                          })
                        }
                        style={inputBoxStyle}
                      >
                        <option value="none">No Auth</option>
                        <option value="bearer">Bearer Token</option>
                        <option value="basic">Basic Auth</option>
                        <option value="apikey">API Key</option>
                      </select>
                    </div>

                    {activeReq.auth.type === 'bearer' && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: 12, color: 'var(--blaze-text-muted)', width: 90 }}>Token</span>
                        <VarInput
                          value={activeReq.auth.bearerToken ?? ''}
                          onChange={(bearerToken) => updateActiveReq({ auth: { ...activeReq.auth, bearerToken } })}
                          vars={doc.variables}
                          placeholder="Bearer token or @token"
                          containerStyle={{ flex: 1 }}
                        />
                      </div>
                    )}

                    {activeReq.auth.type === 'basic' && (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ fontSize: 12, color: 'var(--blaze-text-muted)', width: 90 }}>Username</span>
                          <VarInput
                            value={activeReq.auth.basicUser ?? ''}
                            onChange={(basicUser) => updateActiveReq({ auth: { ...activeReq.auth, basicUser } })}
                            vars={doc.variables}
                            placeholder="Username or @user"
                            containerStyle={{ flex: 1 }}
                          />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ fontSize: 12, color: 'var(--blaze-text-muted)', width: 90 }}>Password</span>
                          <VarInput
                            type="password"
                            value={activeReq.auth.basicPass ?? ''}
                            onChange={(basicPass) => updateActiveReq({ auth: { ...activeReq.auth, basicPass } })}
                            vars={doc.variables}
                            placeholder="Password or @pass"
                            containerStyle={{ flex: 1 }}
                          />
                        </div>
                      </>
                    )}

                    {activeReq.auth.type === 'apikey' && (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ fontSize: 12, color: 'var(--blaze-text-muted)', width: 90 }}>Key Name</span>
                          <VarInput
                            value={activeReq.auth.apiKeyName ?? ''}
                            onChange={(apiKeyName) => updateActiveReq({ auth: { ...activeReq.auth, apiKeyName } })}
                            vars={doc.variables}
                            placeholder="X-API-Key"
                            containerStyle={{ flex: 1 }}
                          />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ fontSize: 12, color: 'var(--blaze-text-muted)', width: 90 }}>Value</span>
                          <VarInput
                            value={activeReq.auth.apiKeyValue ?? ''}
                            onChange={(apiKeyValue) => updateActiveReq({ auth: { ...activeReq.auth, apiKeyValue } })}
                            vars={doc.variables}
                            placeholder="API key or @apiKey"
                            containerStyle={{ flex: 1 }}
                          />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ fontSize: 12, color: 'var(--blaze-text-muted)', width: 90 }}>Add to</span>
                          <select
                            value={activeReq.auth.apiKeyIn ?? 'header'}
                            onChange={(e) =>
                              updateActiveReq({
                                auth: { ...activeReq.auth, apiKeyIn: e.target.value as 'header' | 'query' },
                              })
                            }
                            style={inputBoxStyle}
                          >
                            <option value="header">Header</option>
                            <option value="query">Query Params</option>
                          </select>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {reqTab === 'body' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        alignSelf: 'flex-start',
                        background: 'var(--blaze-panel)',
                        border: '1px solid var(--blaze-border)',
                        borderRadius: 6,
                        padding: 2,
                        gap: 2,
                      }}
                    >
                      {(
                        [
                          { id: 'none', label: 'None', icon: <Ban size={12} /> },
                          { id: 'json', label: 'JSON', icon: <Braces size={12} /> },
                          { id: 'raw', label: 'Raw', icon: <FileText size={12} /> },
                          { id: 'urlencoded', label: 'Urlencoded', icon: <Link2 size={12} /> },
                          { id: 'form', label: 'Form Data', icon: <Files size={12} /> },
                        ] as const
                      ).map((bt) => {
                        const active = activeReq.bodyType === bt.id;
                        return (
                          <button
                            key={bt.id}
                            type="button"
                            onClick={() => updateActiveReq({ bodyType: bt.id })}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              padding: '4px 10px',
                              borderRadius: 4,
                              border: 'none',
                              background: active ? 'var(--blaze-tab-active)' : 'transparent',
                              color: active ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
                              fontFamily: FONT_UI,
                              fontSize: 11.5,
                              fontWeight: active ? 600 : 400,
                              boxShadow: active ? '0 1px 2px rgba(0,0,0,0.18)' : 'none',
                              cursor: 'pointer',
                            }}
                          >
                            {bt.icon}
                            <span>{bt.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {(activeReq.bodyType === 'json' || activeReq.bodyType === 'raw') && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minHeight: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                            {enabledVars.length > 0 && (
                              <>
                                <span style={{ fontSize: 11, color: 'var(--blaze-text-muted)' }}>Insert @var:</span>
                                {enabledVars.map((v) => {
                                  const k = v.key.trim().replace(/^@/, '');
                                  return (
                                    <button
                                      key={v.id}
                                      type="button"
                                      onClick={() => insertVarIntoBody(k)}
                                      style={{
                                        padding: '2px 7px',
                                        borderRadius: 4,
                                        border: '1px solid rgba(245, 158, 11, 0.35)',
                                        background: 'rgba(245, 158, 11, 0.12)',
                                        color: '#f59e0b',
                                        fontFamily: FONT_CODE,
                                        fontSize: 11,
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      @{k}
                                    </button>
                                  );
                                })}
                              </>
                            )}
                          </div>
                          {activeReq.bodyType === 'json' && (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                              {jsonBodyStatus && (
                                <span
                                  style={{
                                    fontSize: 11,
                                    fontWeight: 600,
                                    color: jsonBodyStatus === 'valid' ? '#22c55e' : '#ef4444',
                                  }}
                                >
                                  {jsonBodyStatus === 'valid' ? 'Valid JSON' : 'Invalid JSON'}
                                </span>
                              )}
                              <button
                                type="button"
                                title="Beautify JSON"
                                onClick={() => {
                                  try {
                                    const formatted = JSON.stringify(JSON.parse(activeReq.bodyText), null, 2);
                                    updateActiveReq({ bodyText: formatted });
                                  } catch {
                                    // ignore invalid JSON
                                  }
                                }}
                                style={{
                                  padding: '3px 8px',
                                  borderRadius: 5,
                                  border: '1px solid var(--blaze-border)',
                                  background: 'var(--blaze-panel)',
                                  color: 'var(--blaze-text)',
                                  fontFamily: FONT_UI,
                                  fontSize: 11,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  cursor: 'pointer',
                                }}
                              >
                                <Wand2 size={11} />
                                <span>Format</span>
                              </button>
                            </div>
                          )}
                        </div>
                        <textarea
                          ref={bodyTextareaRef}
                          value={activeReq.bodyText}
                          onChange={(e) => updateActiveReq({ bodyText: e.target.value })}
                          placeholder={activeReq.bodyType === 'json' ? '{\n  "token": "@token"\n}' : 'Raw body...'}
                          spellCheck={false}
                          style={{
                            ...inputBoxStyle,
                            flex: 1,
                            minHeight: 96,
                            fontFamily: FONT_CODE,
                            lineHeight: 1.5,
                            resize: 'none',
                          }}
                        />
                      </div>
                    )}

                    {(activeReq.bodyType === 'urlencoded' || activeReq.bodyType === 'form') && (
                      <KeyValueEditor
                        items={activeReq.formFields}
                        vars={doc.variables}
                        allowFieldType={activeReq.bodyType === 'form'}
                        keyPlaceholder="Field key"
                        valuePlaceholder="Field value or @key"
                        onChange={(formFields) => updateActiveReq({ formFields })}
                      />
                    )}
                  </div>
                )}

                {reqTab === 'cookies' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div>
                      <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--blaze-text-muted)', marginBottom: 6 }}>
                        Session Cookies (Auto-captured &amp; Persistent)
                      </div>
                      <KeyValueEditor
                        items={doc.sessionCookies}
                        vars={doc.variables}
                        keyPlaceholder="Cookie name"
                        valuePlaceholder="Cookie value or @key"
                        onChange={(sessionCookies) => emitDoc({ ...doc, sessionCookies })}
                      />
                    </div>
                    <div>
                      <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--blaze-text-muted)', marginBottom: 6 }}>
                        Request Cookies
                      </div>
                      <KeyValueEditor
                        items={activeReq.cookies}
                        vars={doc.variables}
                        keyPlaceholder="Cookie name"
                        valuePlaceholder="Cookie value or @key"
                        onChange={(cookies) => updateActiveReq({ cookies })}
                      />
                    </div>
                  </div>
                )}

                {reqTab === 'vars' && (
                  <KeyValueEditor
                    items={doc.variables}
                    vars={doc.variables}
                    keyPlaceholder="key (used as @key)"
                    valuePlaceholder="Value"
                    disableVarHighlightOnKey
                    onChange={(variables) => emitDoc({ ...doc, variables })}
                  />
                )}
              </div>
            </div>
          )}

          {/* Saved Response Viewer */}
          <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '6px 14px',
                borderBottom: '1px solid var(--blaze-border)',
                background: 'var(--blaze-panel)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {(
                  [
                    { id: 'pretty', label: 'Pretty', icon: <Sparkles size={12} /> },
                    { id: 'raw', label: 'Raw', icon: <FileCode size={12} /> },
                    { id: 'headers', label: 'Headers', icon: <ListFilter size={12} /> },
                    { id: 'cookies', label: 'Cookies', icon: <Cookie size={12} /> },
                  ] as const
                ).map((t) => {
                  const active = resTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setResTab(t.id)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '4px 9px',
                        borderRadius: 5,
                        border: 'none',
                        background: active ? 'var(--blaze-selection)' : 'transparent',
                        color: active ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
                        fontFamily: FONT_UI,
                        fontSize: 11.5,
                        fontWeight: active ? 600 : 400,
                        cursor: 'pointer',
                      }}
                    >
                      {t.icon}
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {resp && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11.5 }}>
                  <span
                    style={{
                      fontWeight: 700,
                      color: resp.status >= 200 && resp.status < 300 ? '#22c55e' : '#ef4444',
                    }}
                  >
                    {resp.status || 'ERR'} {resp.statusText}
                  </span>
                  <span style={{ color: 'var(--blaze-text-muted)' }}>{resp.durationMs} ms</span>
                  <span style={{ color: 'var(--blaze-text-muted)' }}>{formatBytes(resp.sizeBytes)}</span>
                  {(resTab === 'pretty' || resTab === 'raw') && (
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '2px 6px',
                        borderRadius: 5,
                        border: '1px solid var(--blaze-border)',
                        background: 'var(--blaze-bg)',
                      }}
                    >
                      <Search size={11} color="var(--blaze-text-muted)" />
                      <input
                        value={resSearch}
                        onChange={(e) => setResSearch(e.target.value)}
                        placeholder="Find..."
                        style={{
                          width: 82,
                          border: 'none',
                          background: 'transparent',
                          color: 'var(--blaze-text)',
                          fontFamily: FONT_UI,
                          fontSize: 11,
                          outline: 'none',
                        }}
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    title={wrapRes ? 'Disable Word Wrap' : 'Enable Word Wrap'}
                    onClick={() => setWrapRes((v) => !v)}
                    style={{
                      ...smallIconBtn,
                      color: wrapRes ? 'var(--blaze-accent)' : 'var(--blaze-text-muted)',
                    }}
                  >
                    <WrapText size={13} />
                  </button>
                  <button
                    type="button"
                    title="Download Response"
                    onClick={() => {
                      const content = resTab === 'pretty' ? prettyResult.formatted : resp.body;
                      const ext = prettyResult.isJson ? 'json' : 'txt';
                      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${activeReq.name.replace(/\s+/g, '_') || 'response'}.${ext}`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    style={smallIconBtn}
                  >
                    <Download size={12} />
                  </button>
                  <button
                    type="button"
                    title="Copy Response"
                    onClick={() => {
                      void navigator.clipboard.writeText(resTab === 'pretty' ? prettyResult.formatted : resp.body);
                      setCopiedRes(true);
                      setTimeout(() => setCopiedRes(false), 1500);
                    }}
                    style={smallIconBtn}
                  >
                    <Copy size={12} />
                  </button>
                  {copiedRes && <span style={{ fontSize: 10.5, color: 'var(--blaze-accent)' }}>Copied</span>}
                  <button
                    type="button"
                    title="Clear Saved Response"
                    onClick={() => updateActiveReq({ lastResponse: null })}
                    style={smallIconBtn}
                  >
                    <Eraser size={12} />
                  </button>
                </div>
              )}
            </div>

            <div style={{ flex: 1, overflow: 'auto', userSelect: 'text' }}>
              {!resp ? (
                <div style={{ padding: 14, color: 'var(--blaze-text-muted)', fontSize: 12.5 }}>
                  Send a request to see and auto-save the response here.
                </div>
              ) : resp.error ? (
                <pre
                  style={{
                    color: '#ef4444',
                    fontFamily: FONT_CODE,
                    fontSize: 12,
                    margin: 0,
                    padding: 14,
                    userSelect: 'text',
                  }}
                >
                  {resp.error}
                </pre>
              ) : resTab === 'pretty' ? (
                <LineNumberedCode text={prettyResult.formatted} wrap={wrapRes} filterQuery={resSearch} />
              ) : resTab === 'raw' ? (
                <LineNumberedCode text={resp.body} wrap={wrapRes} filterQuery={resSearch} />
              ) : resTab === 'headers' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, padding: 12, userSelect: 'text' }}>
                  {Object.entries(resp.headers).map(([k, v]) => (
                    <div key={k} style={{ display: 'flex', gap: 10, borderBottom: '1px solid var(--blaze-border)', padding: '4px 0' }}>
                      <span style={{ width: 200, fontWeight: 600, color: 'var(--blaze-text)' }}>{k}</span>
                      <span style={{ flex: 1, fontFamily: FONT_CODE, color: 'var(--blaze-text-muted)', wordBreak: 'break-all' }}>
                        {v}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, padding: 12, userSelect: 'text' }}>
                  {resp.setCookies.length === 0 ? (
                    <div style={{ color: 'var(--blaze-text-muted)' }}>No Set-Cookie headers returned.</div>
                  ) : (
                    resp.setCookies.map((c, i) => (
                      <div key={i} style={{ fontFamily: FONT_CODE, padding: '4px 0', borderBottom: '1px solid var(--blaze-border)' }}>
                        {c}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function LineNumberedCode({ text, wrap = true, filterQuery = '' }: { text: string; wrap?: boolean; filterQuery?: string }) {
  const allLines = useMemo(() => text.split('\n'), [text]);
  const q = filterQuery.trim().toLowerCase();
  const visibleEntries = useMemo(() => {
    if (!q) return allLines.map((line, i) => ({ line, num: i + 1 }));
    return allLines
      .map((line, i) => ({ line, num: i + 1 }))
      .filter((entry) => entry.line.toLowerCase().includes(q));
  }, [allLines, q]);

  return (
    <div
      style={{
        display: 'flex',
        minHeight: '100%',
        fontFamily: FONT_CODE,
        fontSize: 12,
        lineHeight: '20px',
      }}
    >
      <div
        aria-hidden="true"
        style={{
          userSelect: 'none',
          padding: '10px 10px 10px 12px',
          textAlign: 'right',
          color: 'var(--blaze-text-muted)',
          opacity: 0.6,
          borderRight: '1px solid var(--blaze-border)',
          background: 'var(--blaze-panel)',
          flexShrink: 0,
        }}
      >
        {visibleEntries.map((entry) => (
          <div key={entry.num}>{entry.num}</div>
        ))}
      </div>
      <pre
        style={{
          margin: 0,
          padding: '10px 14px',
          flex: 1,
          minWidth: 0,
          fontFamily: FONT_CODE,
          fontSize: 12,
          lineHeight: '20px',
          whiteSpace: wrap ? 'pre-wrap' : 'pre',
          wordBreak: wrap ? 'break-word' : 'normal',
          userSelect: 'text',
          color: 'var(--blaze-text)',
        }}
      >
        {visibleEntries.map((e) => e.line).join('\n')}
      </pre>
    </div>
  );
}

function IconToggle({ checked, onChange }: { checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      title={checked ? 'Enabled' : 'Disabled'}
      onClick={() => onChange(!checked)}
      style={{
        width: 18,
        height: 18,
        borderRadius: 5,
        border: `1.5px solid ${checked ? 'var(--blaze-accent)' : 'var(--blaze-border)'}`,
        background: checked ? 'var(--blaze-accent)' : 'transparent',
        color: checked ? 'var(--blaze-accent-fg, #09090b)' : 'transparent',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        flexShrink: 0,
        padding: 0,
        transition: 'all 0.12s ease',
      }}
    >
      <Check size={12} strokeWidth={3} />
    </button>
  );
}

function RequestRow({
  req,
  active,
  indented,
  onSelect,
  onDuplicate,
  onDelete,
  onDragStart,
  canDelete,
}: {
  req: ApiRequestItem;
  active: boolean;
  indented?: boolean;
  onSelect: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onDragStart: () => void;
  canDelete: boolean;
}) {
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onClick={onSelect}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
        padding: `5px 8px 5px ${indented ? 18 : 8}px`,
        borderRadius: 5,
        background: active ? 'var(--blaze-selection)' : 'transparent',
        cursor: 'pointer',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        <span style={{ fontFamily: FONT_UI, fontSize: 9.5, fontWeight: 700, color: METHOD_COLORS[req.method], width: 38, flexShrink: 0 }}>
          {req.method}
        </span>
        <span style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {req.name}
        </span>
      </div>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
        <button
          type="button"
          title="Duplicate Request"
          onClick={(e) => {
            e.stopPropagation();
            onDuplicate();
          }}
          style={smallIconBtn}
        >
          <Copy size={11} />
        </button>
        {canDelete && (
          <button
            type="button"
            title="Delete Request"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            style={smallIconBtn}
          >
            <Trash2 size={11} />
          </button>
        )}
      </div>
    </div>
  );
}

function KeyValueEditor({
  items,
  vars,
  keyPlaceholder,
  valuePlaceholder,
  allowFieldType = false,
  disableVarHighlightOnKey = false,
  onChange,
}: {
  items: ApiKeyValue[];
  vars: ApiKeyValue[];
  keyPlaceholder: string;
  valuePlaceholder: string;
  allowFieldType?: boolean;
  disableVarHighlightOnKey?: boolean;
  onChange: (next: ApiKeyValue[]) => void;
}) {
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const addRow = () => {
    onChange([
      ...items,
      {
        id: `kv_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        key: '',
        value: '',
        enabled: true,
        ...(allowFieldType ? { fieldType: 'text' as const, fileMode: 'single' as const, files: [] } : {}),
      },
    ]);
  };

  const handleFilePick = async (itemId: string, fileList: FileList | null, mode: 'single' | 'multiple') => {
    if (!fileList || fileList.length === 0) return;
    const picked = await Promise.all(Array.from(fileList).map(readFileAsApiFormFile));
    onChange(
      items.map((x) =>
        x.id === itemId
          ? { ...x, files: mode === 'single' ? picked.slice(0, 1) : [...(x.files ?? []), ...picked] }
          : x
      )
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      {items.map((item) => {
        const isFile = allowFieldType && item.fieldType === 'file';
        const fileMode: 'single' | 'multiple' = item.fileMode === 'multiple' ? 'multiple' : 'single';
        return (
          <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <IconToggle
              checked={item.enabled}
              onChange={(enabled) => onChange(items.map((x) => (x.id === item.id ? { ...x, enabled } : x)))}
            />

            {disableVarHighlightOnKey ? (
              <input
                value={item.key}
                onChange={(e) => onChange(items.map((x) => (x.id === item.id ? { ...x, key: e.target.value } : x)))}
                placeholder={keyPlaceholder}
                style={{ ...inputBoxStyle, flex: 1, minWidth: 0, fontFamily: FONT_UI }}
              />
            ) : (
              <VarInput
                value={item.key}
                onChange={(key) => onChange(items.map((x) => (x.id === item.id ? { ...x, key } : x)))}
                vars={vars}
                placeholder={keyPlaceholder}
                containerStyle={{ flex: 1 }}
              />
            )}

            {allowFieldType && (
              <button
                type="button"
                title={isFile ? 'Switch to Text field' : 'Switch to File field'}
                onClick={() =>
                  onChange(
                    items.map((x) =>
                      x.id === item.id ? { ...x, fieldType: isFile ? 'text' : 'file' } : x
                    )
                  )
                }
                style={{
                  height: 32,
                  padding: '0 9px',
                  borderRadius: 6,
                  border: '1px solid var(--blaze-border)',
                  background: 'var(--blaze-panel)',
                  color: isFile ? 'var(--blaze-accent)' : 'var(--blaze-text-muted)',
                  fontFamily: FONT_UI,
                  fontSize: 11.5,
                  fontWeight: 500,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                {isFile ? <Paperclip size={12} /> : <Type size={12} />}
                <span>{isFile ? 'File' : 'Text'}</span>
              </button>
            )}

            {isFile ? (
              <div
                style={{
                  flex: 1.5,
                  minWidth: 0,
                  minHeight: 32,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  flexWrap: 'wrap',
                  padding: '4px 8px',
                  borderRadius: 6,
                  border: '1px solid var(--blaze-border)',
                  background: 'var(--blaze-tab-active)',
                }}
              >
                <input
                  ref={(el) => {
                    fileInputRefs.current[item.id] = el;
                  }}
                  type="file"
                  multiple={fileMode === 'multiple'}
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    void handleFilePick(item.id, e.target.files, fileMode);
                    e.target.value = '';
                  }}
                />
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    background: 'var(--blaze-panel)',
                    border: '1px solid var(--blaze-border)',
                    borderRadius: 5,
                    padding: 1.5,
                    gap: 1,
                    flexShrink: 0,
                  }}
                >
                  {(['single', 'multiple'] as const).map((m) => {
                    const activeMode = fileMode === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        title={m === 'single' ? 'Solo file (single upload)' : 'Multiple files'}
                        onClick={() =>
                          onChange(
                            items.map((x) =>
                              x.id === item.id
                                ? {
                                    ...x,
                                    fileMode: m,
                                    files: m === 'single' ? (x.files ?? []).slice(0, 1) : x.files,
                                  }
                                : x
                            )
                          )
                        }
                        style={{
                          padding: '2px 6px',
                          borderRadius: 4,
                          border: 'none',
                          background: activeMode ? 'var(--blaze-selection)' : 'transparent',
                          color: activeMode ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
                          fontFamily: FONT_UI,
                          fontSize: 10.5,
                          fontWeight: activeMode ? 600 : 400,
                          cursor: 'pointer',
                        }}
                      >
                        {m === 'single' ? 'Solo' : 'Multi'}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRefs.current[item.id]?.click()}
                  style={{
                    height: 22,
                    padding: '0 8px',
                    borderRadius: 4,
                    border: '1px solid var(--blaze-border)',
                    background: 'var(--blaze-panel)',
                    color: 'var(--blaze-text)',
                    fontFamily: FONT_UI,
                    fontSize: 11,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <Upload size={11} />
                  <span>
                    {fileMode === 'single'
                      ? (item.files?.length ?? 0) > 0
                        ? 'Replace File'
                        : 'Choose File'
                      : 'Add Files'}
                  </span>
                </button>
                {(item.files ?? []).map((f, fIdx) => (
                  <span
                    key={`${f.name}_${fIdx}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '2px 6px',
                      borderRadius: 4,
                      background: 'var(--blaze-selection)',
                      color: 'var(--blaze-text)',
                      fontFamily: FONT_CODE,
                      fontSize: 11,
                    }}
                  >
                    <span>
                      {f.name} ({formatBytes(f.size)})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onChange(
                          items.map((x) =>
                            x.id === item.id
                              ? { ...x, files: (x.files ?? []).filter((_, idx) => idx !== fIdx) }
                              : x
                          )
                        )
                      }
                      style={{ ...smallIconBtn, padding: 0 }}
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <VarInput
                value={item.value}
                onChange={(value) => onChange(items.map((x) => (x.id === item.id ? { ...x, value } : x)))}
                vars={vars}
                placeholder={valuePlaceholder}
                containerStyle={{ flex: 1.5 }}
              />
            )}

            <button
              type="button"
              title="Remove Row"
              onClick={() => onChange(items.filter((x) => x.id !== item.id))}
              style={smallIconBtn}
            >
              <Trash2 size={13} />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        onClick={addRow}
        style={{
          alignSelf: 'flex-start',
          padding: '5px 11px',
          borderRadius: 6,
          border: '1px solid var(--blaze-border)',
          background: 'transparent',
          color: 'var(--blaze-text-muted)',
          fontFamily: FONT_UI,
          fontSize: 11.5,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          cursor: 'pointer',
        }}
      >
        <Plus size={12} />
        <span>Add Row</span>
      </button>
    </div>
  );
}

const inputBoxStyle: React.CSSProperties = {
  background: 'var(--blaze-tab-active)',
  color: 'var(--blaze-text)',
  border: '1px solid var(--blaze-border)',
  borderRadius: 6,
  padding: '5px 9px',
  fontFamily: FONT_UI,
  fontSize: 12,
  outline: 'none',
};

const smallIconBtn: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  color: 'var(--blaze-text-muted)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 3,
  borderRadius: 4,
  cursor: 'pointer',
};

const accentMiniBtn: React.CSSProperties = {
  height: 26,
  padding: '0 8px',
  borderRadius: 5,
  border: 'none',
  background: 'var(--blaze-accent)',
  color: 'var(--blaze-accent-fg, #09090b)',
  fontFamily: FONT_UI,
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
};
