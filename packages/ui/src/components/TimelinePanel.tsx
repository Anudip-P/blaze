'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { X } from 'lucide-react';
import { rpc } from '../lib/rpc';
import { useWorkbench } from '../state/workbench';

const DiffEditor = dynamic(
  () => import('@monaco-editor/react').then((m) => m.DiffEditor),
  { ssr: false }
);

interface CommitEntry {
  hash: string;
  author: string;
  date: string;
  message: string;
}

export function TimelinePanel() {
  const { activeTabPath, tabs } = useWorkbench();
  const activeTab = tabs.find((t) => t.path === activeTabPath);
  const [commits, setCommits] = useState<CommitEntry[]>([]);
  const [diffModal, setDiffModal] = useState<{
    title: string;
    original: string;
    modified: string;
  } | null>(null);

  useEffect(() => {
    if (!activeTabPath) {
      setCommits([]);
      return;
    }
    void rpc
      .request<CommitEntry[]>('git', 'history', { path: activeTabPath })
      .then(setCommits)
      .catch(() => setCommits([]));
  }, [activeTabPath]);

  const openCommitDiff = async (c: CommitEntry) => {
    if (!activeTabPath) return;
    const diff = await rpc.request<{ original: string; modified: string }>('git', 'diffCommit', {
      hash: c.hash,
      path: activeTabPath,
    });
    setDiffModal({
      title: `${c.hash.slice(0, 7)} - ${c.message}`,
      original: diff.original,
      modified: diff.modified,
    });
  };

  const openWorkingDiff = async () => {
    if (!activeTabPath) return;
    const diff = await rpc.request<{ original: string; modified: string }>('git', 'diffWorkingTree', {
      path: activeTabPath,
    });
    setDiffModal({
      title: `Working Tree vs HEAD - ${activeTab?.name ?? ''}`,
      original: diff.original,
      modified: diff.modified,
    });
  };

  if (!activeTabPath) {
    return (
      <div style={{ padding: 12, fontSize: 12, color: 'var(--blaze-text-muted)' }}>
        Open a file to view its Git Timeline.
      </div>
    );
  }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <span style={{ fontSize: 12, color: 'var(--blaze-text-muted)' }}>
          History for {activeTab?.name}
        </span>
        <button
          type="button"
          onClick={() => void openWorkingDiff()}
          style={{
            background: 'var(--blaze-bg)',
            border: '1px solid var(--blaze-border)',
            color: 'var(--blaze-text)',
            borderRadius: 4,
            padding: '3px 8px',
            fontSize: 11,
            cursor: 'pointer',
          }}
        >
          Diff Working Tree vs HEAD
        </button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', fontSize: 12 }}>
        {commits.length === 0 ? (
          <div style={{ color: 'var(--blaze-text-muted)' }}>No git commits found for this file.</div>
        ) : (
          commits.map((c) => (
            <div
              key={c.hash}
              onClick={() => void openCommitDiff(c)}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '4px 6px',
                cursor: 'pointer',
                borderBottom: '1px solid rgba(30,41,59,0.4)',
              }}
            >
              <span style={{ color: 'var(--blaze-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {c.message}
              </span>
              <span style={{ color: 'var(--blaze-text-muted)', fontSize: 11, flexShrink: 0, marginLeft: 12 }}>
                {c.author} · {c.date}
              </span>
            </div>
          ))
        )}
      </div>

      {diffModal && (
        <div
          onClick={() => setDiffModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'transparent',
            backdropFilter: 'blur(2px)',
            WebkitBackdropFilter: 'blur(2px)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 400,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '86vw',
              height: '80vh',
              background: 'var(--blaze-panel)',
              border: '1px solid var(--blaze-border)',
              borderRadius: 6,
              boxShadow: 'none',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '8px 12px',
                borderBottom: '1px solid var(--blaze-border)',
                fontSize: 12,
              }}
            >
              <span>{diffModal.title}</span>
              <button
                type="button"
                onClick={() => setDiffModal(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--blaze-text-muted)', cursor: 'pointer' }}
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ flex: 1 }}>
              <DiffEditor
                height="100%"
                original={diffModal.original}
                modified={diffModal.modified}
                language={activeTab?.language ?? 'plaintext'}
                theme="blaze-dark"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
