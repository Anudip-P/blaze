'use client';

import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Minus, Plus, RefreshCw } from 'lucide-react';
import { rpc } from '../lib/rpc';
import { useWorkbench } from '../state/workbench';

interface GitEntry {
  path: string;
  relPath: string;
  code: string;
  staged: boolean;
}

interface GitStatus {
  isRepo: boolean;
  branch: string;
  dirtyCount: number;
  entries: GitEntry[];
}

export function GitPanel() {
  const { workspacePath, openFile } = useWorkbench();
  const [status, setStatus] = useState<GitStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    if (!workspacePath) {
      setLoading(false);
      return;
    }
    try {
      const res = await rpc.request<GitStatus>('git', 'status');
      setStatus(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    void refresh();
  }, [workspacePath]);

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 12 }}>
        <div style={{ height: 14, width: '48%', borderRadius: 4, background: 'var(--blaze-selection)' }} />
        <div style={{ height: 54, width: '100%', borderRadius: 6, background: 'var(--blaze-selection)', opacity: 0.7 }} />
        <div style={{ height: 12, width: '72%', borderRadius: 4, background: 'var(--blaze-selection)', opacity: 0.5 }} />
        <div style={{ height: 12, width: '60%', borderRadius: 4, background: 'var(--blaze-selection)', opacity: 0.4 }} />
      </div>
    );
  }

  if (!status?.isRepo) {
    return (
      <div style={{ padding: 12, fontSize: 12, color: 'var(--blaze-text-muted)' }}>
        Not a git repository.
      </div>
    );
  }

  const staged = status.entries.filter((e) => e.staged);
  const unstaged = status.entries.filter((e) => !e.staged);

  const handleCommit = async () => {
    if (!message.trim()) return;
    setBusy(true);
    try {
      await rpc.request('git', 'commit', { message });
      setMessage('');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div
        style={{
          height: 34,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 10px',
          fontSize: 11,
          fontWeight: 600,
          textTransform: 'uppercase',
          borderBottom: '1px solid var(--blaze-border)',
          color: 'var(--blaze-text-muted)',
        }}
      >
        <span>Git ({status.branch})</span>
        <div style={{ display: 'flex', gap: 4 }}>
          <button type="button" title="Pull" onClick={() => void rpc.request('git', 'pull').then(refresh)} style={iconBtn}>
            <ArrowDown size={13} />
          </button>
          <button type="button" title="Push" onClick={() => void rpc.request('git', 'push').then(refresh)} style={iconBtn}>
            <ArrowUp size={13} />
          </button>
          <button type="button" title="Refresh" onClick={() => void refresh()} style={iconBtn}>
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      <div style={{ padding: 8, borderBottom: '1px solid var(--blaze-border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Commit message..."
          rows={2}
          style={{
            width: '100%',
            background: 'var(--blaze-bg)',
            color: 'var(--blaze-text)',
            border: '1px solid var(--blaze-border)',
            borderRadius: 4,
            padding: 6,
            fontSize: 12,
            resize: 'none',
            outline: 'none',
          }}
        />
        <button
          type="button"
          disabled={busy || !message.trim() || staged.length === 0}
          onClick={() => void handleCommit()}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            background: 'var(--blaze-accent)',
            color: 'var(--blaze-accent-fg, #09090b)',
            fontWeight: 600,
            border: 'none',
            borderRadius: 4,
            padding: '5px 10px',
            fontSize: 12,
            cursor: 'pointer',
            opacity: busy || !message.trim() || staged.length === 0 ? 0.5 : 1,
          }}
        >
          <Check size={13} />
          Commit ({staged.length})
        </button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 8, fontSize: 12 }}>
        <div style={{ fontSize: 11, color: 'var(--blaze-text-muted)', marginBottom: 4 }}>
          Staged Changes ({staged.length})
        </div>
        {staged.map((e) => (
          <div key={`s:${e.path}`} style={rowStyle}>
            <span onClick={() => void openFile(e.path)} style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer' }}>
              {e.relPath}
            </span>
            <button type="button" title="Unstage" onClick={() => void rpc.request('git', 'unstage', { path: e.path }).then(refresh)} style={iconBtn}>
              <Minus size={12} />
            </button>
          </div>
        ))}

        <div style={{ fontSize: 11, color: 'var(--blaze-text-muted)', marginTop: 10, marginBottom: 4 }}>
          Changes ({unstaged.length})
        </div>
        {unstaged.map((e) => (
          <div key={`u:${e.path}`} style={rowStyle}>
            <span onClick={() => void openFile(e.path)} style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer' }}>
              {e.relPath}
            </span>
            <span style={{ fontSize: 10, color: 'var(--blaze-accent)', marginRight: 4 }}>{e.code}</span>
            <button type="button" title="Stage" onClick={() => void rpc.request('git', 'stage', { path: e.path }).then(refresh)} style={iconBtn}>
              <Plus size={12} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

const iconBtn: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  color: 'var(--blaze-text-muted)',
  cursor: 'pointer',
  padding: 2,
  display: 'inline-flex',
  alignItems: 'center',
};

const rowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '3px 4px',
  whiteSpace: 'nowrap',
};
