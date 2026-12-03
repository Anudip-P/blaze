'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Home, Play, RotateCw, Search, Square } from 'lucide-react';
import { rpc } from '../lib/rpc';
import { useWorkbench } from '../state/workbench';

interface WebviewElement extends HTMLElement {
  src: string;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
}

interface WebviewNavigateEvent extends Event {
  url: string;
  isMainFrame?: boolean;
}

function normalizeInputToUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  if (/^[^\s]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return `https://duckduckgo.com/?q=${encodeURIComponent(trimmed)}`;
}

export function InternalBrowser() {
  const { browserUrl, setBrowserUrl } = useWorkbench();
  const [input, setInput] = useState(browserUrl);
  const [webviewSrc, setWebviewSrc] = useState(browserUrl);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const webviewRef = useRef<WebviewElement | null>(null);
  const lastNavUrlRef = useRef(browserUrl);

  useEffect(() => {
    setInput(browserUrl);
    if (browserUrl !== lastNavUrlRef.current) {
      setWebviewSrc(browserUrl);
    }
  }, [browserUrl]);

  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv) return;
    const handleNav = (ev: Event) => {
      const navEv = ev as WebviewNavigateEvent;
      if (!navEv.url) return;
      if (ev.type === 'did-navigate-in-page' && navEv.isMainFrame === false) return;
      lastNavUrlRef.current = navEv.url;
      setInput(navEv.url);
      setBrowserUrl(navEv.url);
    };
    wv.addEventListener('did-navigate', handleNav);
    wv.addEventListener('did-navigate-in-page', handleNav);
    wv.addEventListener('did-redirect-navigation', handleNav);
    return () => {
      wv.removeEventListener('did-navigate', handleNav);
      wv.removeEventListener('did-navigate-in-page', handleNav);
      wv.removeEventListener('did-redirect-navigation', handleNav);
    };
  }, [webviewSrc, setBrowserUrl]);

  useEffect(() => {
    void rpc
      .request<{ running: boolean; url: string | null }>('sys', 'previewStatus')
      .then((st) => {
        if (st.running && st.url) setPreviewUrl(st.url);
      })
      .catch(() => {});
  }, []);

  const navigate = (raw: string) => {
    const nextUrl = normalizeInputToUrl(raw);
    setWebviewSrc(nextUrl);
    setBrowserUrl(nextUrl);
    setInput(nextUrl);
  };

  const startLivePreview = async () => {
    const res = await rpc.request<{ port: number; url: string }>('sys', 'startPreview');
    setPreviewUrl(res.url);
    navigate(res.url);
  };

  const stopLivePreview = async () => {
    await rpc.request('sys', 'stopPreview');
    setPreviewUrl(null);
  };

  const isElectron = typeof window !== 'undefined' && Boolean(window.blazeDesktop);

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, background: 'var(--blaze-bg)' }}>
      {/* Chromeless Browser Toolbar */}
      <div
        style={{
          height: 40,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '0 10px',
          borderBottom: '1px solid var(--blaze-border)',
          background: 'var(--blaze-panel)',
          flexShrink: 0,
        }}
      >
        <button type="button" title="Back" onClick={() => webviewRef.current?.goBack()} style={navBtnStyle}>
          <ArrowLeft size={14} />
        </button>
        <button type="button" title="Forward" onClick={() => webviewRef.current?.goForward()} style={navBtnStyle}>
          <ArrowRight size={14} />
        </button>
        <button type="button" title="Reload" onClick={() => webviewRef.current?.reload()} style={navBtnStyle}>
          <RotateCw size={13} />
        </button>
        <button
          type="button"
          title="New Tab"
          onClick={() => {
            setWebviewSrc('');
            setBrowserUrl('');
            setInput('');
          }}
          style={navBtnStyle}
        >
          <Home size={14} />
        </button>

        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: 'var(--blaze-bg)',
            border: '1px solid var(--blaze-border)',
            borderRadius: 9999,
            padding: '4px 12px',
          }}
        >
          <Search size={13} color="var(--blaze-text-muted)" />
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') navigate(input);
            }}
            placeholder="Search web or enter URL (e.g. localhost:3000)..."
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              color: 'var(--blaze-text)',
              fontSize: 12.5,
            }}
          />
        </div>

        {previewUrl && (
          <button
            type="button"
            onClick={() => void stopLivePreview()}
            style={{ ...navBtnStyle, color: '#f87171' }}
            title="Stop Live Preview Server"
          >
            <Square size={12} />
          </button>
        )}
      </div>

      {/* Content: New Tab or WebView */}
      {!webviewSrc ? (
        <div
          className="subtle-ambient dot-grid"
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 18,
            padding: 24,
          }}
        >
          <div style={{ fontSize: 22, fontWeight: 600, color: 'var(--blaze-text)' }}>
            New Tab
          </div>
          <div
            style={{
              width: 480,
              maxWidth: '90%',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              background: 'var(--blaze-tab-active)',
              border: '1px solid var(--blaze-border)',
              borderRadius: 9999,
              padding: '10px 16px',
              boxShadow: '0 8px 28px rgba(0,0,0,0.16)',
            }}
          >
            <Search size={16} color="var(--blaze-text-muted)" />
            <input
              autoFocus
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') navigate(input);
              }}
              placeholder="Search the web or type a URL..."
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                color: 'var(--blaze-text)',
                fontSize: 14,
              }}
            />
          </div>

          <button
            type="button"
            onClick={() => void startLivePreview()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 14px',
              borderRadius: 8,
              border: '1px solid var(--blaze-border)',
              background: 'var(--blaze-tab-active)',
              color: 'var(--blaze-text)',
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            <Play size={13} color="var(--blaze-accent)" />
            <span>Start Workspace Live Preview (HTTP)</span>
          </button>
        </div>
      ) : isElectron ? (
        <webview
          ref={(el: WebviewElement | null) => {
            webviewRef.current = el;
          }}
          src={webviewSrc}
          style={{ flex: 1, width: '100%', height: '100%', border: 'none' }}
        />
      ) : (
        <iframe
          src={webviewSrc}
          title="Internal Browser"
          style={{ flex: 1, width: '100%', height: '100%', border: 'none', background: '#fff' }}
        />
      )}
    </div>
  );
}

const navBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  borderRadius: 6,
  color: 'var(--blaze-text-muted)',
  padding: 5,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
};

const previewPillStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  background: 'var(--blaze-selection)',
  border: '1px solid var(--blaze-border)',
  color: 'var(--blaze-text)',
  borderRadius: 6,
  padding: '4px 10px',
  fontSize: 12,
  cursor: 'pointer',
};
