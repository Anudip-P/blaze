'use client';

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { rpc } from '../lib/rpc';

interface LspServerInfo {
  id: string;
  name: string;
  languages: string[];
  version: string;
  installed: boolean;
  installedLocally?: boolean;
  running: boolean;
}

export function LspModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [servers, setServers] = useState<LspServerInfo[]>([]);
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const refresh = async () => {
    const list = await rpc.request<LspServerInfo[]>('lsp', 'list');
    setServers(list);
  };

  useEffect(() => {
    if (open) {
      setStatusMsg(null);
      void refresh();
    }
  }, [open]);

  useEffect(() => {
    if (!statusMsg || busyId) return;
    const t = setTimeout(() => setStatusMsg(null), 2000);
    return () => clearTimeout(t);
  }, [statusMsg, busyId]);

  if (!open) return null;

  const filtered = servers
    .filter(
      (s) =>
        s.name.toLowerCase().includes(query.toLowerCase()) ||
        s.id.toLowerCase().includes(query.toLowerCase()) ||
        s.languages.some((l) => l.includes(query.toLowerCase()))
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  const handleInstall = async (id: string) => {
    setBusyId(id);
    setStatusMsg(`Installing ${id}...`);
    try {
      await rpc.request('lsp', 'install', { id });
      setStatusMsg(`Installed ${id}`);
      await refresh();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleRestart = async (id: string) => {
    setBusyId(id);
    setStatusMsg(`Restarting ${id}...`);
    try {
      const res = await rpc.request<{ started: boolean }>('lsp', 'restart', { id });
      setStatusMsg(res.started ? `Running ${id}` : `Could not start ${id}`);
      await refresh();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (id: string) => {
    setBusyId(id);
    setStatusMsg(`Removing ${id}...`);
    try {
      await rpc.request('lsp', 'remove', { id });
      setStatusMsg(`Removed ${id}`);
      await refresh();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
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
          width: 640,
          maxWidth: '92vw',
          height: '74vh',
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
          <span style={{ fontWeight: 600, fontSize: 14 }}>Language Servers</span>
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

        <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--blaze-border)' }}>
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter language servers (ts, dart, clangd, python, rust, go...)"
            style={{
              width: '100%',
              background: 'var(--blaze-bg)',
              color: 'var(--blaze-text)',
              border: '1px solid var(--blaze-border)',
              borderRadius: 6,
              padding: '7px 10px',
              fontSize: 13,
            }}
          />
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {filtered.map((s) => (
            <div
              key={s.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 12px',
                border: '1px solid var(--blaze-border)',
                borderRadius: 6,
                background: 'var(--blaze-tab-active)',
              }}
            >
              <div>
                <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--blaze-text)' }}>
                  {s.name}{' '}
                  <span style={{ fontSize: 11, color: 'var(--blaze-text-muted)' }}>v{s.version}</span>
                  {s.running && (
                    <span
                      style={{
                        marginLeft: 8,
                        fontSize: 10,
                        padding: '1px 6px',
                        borderRadius: 9999,
                        background: 'rgba(34, 197, 94, 0.16)',
                        color: '#4ade80',
                      }}
                    >
                      Running
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--blaze-text-muted)', marginTop: 2 }}>
                  Languages: {s.languages.join(', ')}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                {s.installed ? (
                  <>
                    <button
                      type="button"
                      disabled={busyId === s.id}
                      onClick={() => void handleRestart(s.id)}
                      style={btnStyle}
                    >
                      {busyId === s.id ? '...' : s.running ? 'Restart' : 'Start'}
                    </button>
                    {s.installedLocally ? (
                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={() => void handleRemove(s.id)}
                        style={{ ...btnStyle, color: '#f87171' }}
                      >
                        Remove
                      </button>
                    ) : (
                      <span
                        style={{
                          fontSize: 11,
                          color: 'var(--blaze-text-muted)',
                          padding: '4px 8px',
                        }}
                      >
                        System PATH
                      </span>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === s.id}
                    onClick={() => void handleInstall(s.id)}
                    style={{ ...btnStyle, borderColor: 'var(--blaze-accent)', color: 'var(--blaze-accent)' }}
                  >
                    {busyId === s.id ? 'Installing...' : 'Install'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {statusMsg && (
          <div
            style={{
              padding: '8px 16px',
              borderTop: '1px solid var(--blaze-border)',
              fontSize: 12,
              color: 'var(--blaze-accent)',
              background: 'var(--blaze-bg)',
            }}
          >
            {statusMsg}
          </div>
        )}
      </div>
    </div>
  );
}

const btnStyle: React.CSSProperties = {
  background: 'rgba(255, 255, 255, 0.04)',
  border: '1px solid var(--blaze-border)',
  color: 'var(--blaze-text)',
  borderRadius: 6,
  padding: '4px 10px',
  fontSize: 12,
  cursor: 'pointer',
};
