'use client';

import React, { useState } from 'react';
import { Columns2, Globe, Pin, Settings, X } from 'lucide-react';
import { useWorkbench } from '../state/workbench';
import { FileIcon } from './FileIcon';

export function EditorTabs() {
  const {
    tabs,
    activeTabPath,
    splitTabPath,
    setActiveTab,
    closeTab,
    togglePinTab,
    reorderTabs,
    openInSplit,
    closeSplit,
  } = useWorkbench();
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  if (tabs.length === 0) return null;

  return (
    <div
      style={{
        height: 36,
        background: 'var(--blaze-tab-inactive)',
        borderBottom: '1px solid var(--blaze-border)',
        display: 'flex',
        alignItems: 'center',
        overflowX: 'auto',
        overflowY: 'hidden',
        flexShrink: 0,
      }}
    >
      {tabs.map((tab, idx) => {
        const active = tab.path === activeTabPath;

        return (
          <div
            key={tab.path}
            draggable
            onDragStart={() => setDragIndex(idx)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragIndex !== null && dragIndex !== idx) {
                reorderTabs(dragIndex, idx);
              }
              setDragIndex(null);
            }}
            onClick={() => setActiveTab(tab.path)}
            onAuxClick={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                closeTab(tab.path);
              }
            }}
            onDoubleClick={() => togglePinTab(tab.path)}
            title={tab.path}
            style={{
              height: '100%',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '0 12px',
              borderRadius: 0,
              background: active ? 'var(--blaze-tab-active)' : 'transparent',
              borderRight: '1px solid var(--blaze-border)',
              borderTop: active ? '2px solid var(--blaze-accent)' : '2px solid transparent',
              color: active ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
              fontSize: 12,
              cursor: 'pointer',
              flexShrink: 0,
              maxWidth: 200,
            }}
          >
            {tab.path === 'blaze://settings' ? (
              <Settings size={13} color="var(--blaze-text-muted)" />
            ) : tab.path === 'blaze://browser' ? (
              <Globe size={13} color="var(--blaze-text-muted)" />
            ) : (
              <FileIcon name={tab.name} />
            )}
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {tab.name}
            </span>
            {tab.pinned && <Pin size={11} color="var(--blaze-accent)" />}
            {tab.dirty ? (
              <span
                title="Unsaved changes"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.path);
                }}
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: 'var(--blaze-accent)',
                  display: 'inline-block',
                  marginLeft: 2,
                }}
              />
            ) : (
              <button
                type="button"
                aria-label={`Close ${tab.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.path);
                }}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--blaze-text-muted)',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: 2,
                }}
              >
                <X size={12} />
              </button>
            )}
          </div>
        );
      })}
      <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 2, paddingRight: 8, flexShrink: 0 }}>
        <button
          type="button"
          title="Split Editor Right (Ctrl+\)"
          onClick={() => void openInSplit()}
          style={{
            background: splitTabPath ? 'var(--blaze-selection)' : 'transparent',
            border: 'none',
            color: splitTabPath ? 'var(--blaze-accent)' : 'var(--blaze-text-muted)',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 24,
            height: 24,
            borderRadius: 5,
          }}
        >
          <Columns2 size={14} />
        </button>
        {splitTabPath && (
          <button
            type="button"
            title="Close Split Editor"
            onClick={() => closeSplit()}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--blaze-text-muted)',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 24,
              height: 24,
              borderRadius: 5,
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
