'use client';

import React from 'react';
import { Files, GitBranch, Search, Settings } from 'lucide-react';
import { useWorkbench, type SidebarView } from '../state/workbench';

export function ActivityBar({ onOpenSettings }: { onOpenSettings?: () => void }) {
  const { sidebarOpen, activeSidebarView, toggleSidebar } = useWorkbench();

  const items: { id: SidebarView; label: string; icon: React.ReactNode }[] = [
    { id: 'explorer', label: 'Explorer (Ctrl+Shift+E)', icon: <Files size={19} /> },
    { id: 'search', label: 'Search (Ctrl+Shift+F)', icon: <Search size={19} /> },
    { id: 'git', label: 'Source Control', icon: <GitBranch size={19} /> },
  ];

  return (
    <aside
      style={{
        width: 48,
        background: 'var(--blaze-activitybar)',
        borderRight: '1px solid var(--blaze-border)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: 8,
        paddingBottom: 8,
        flexShrink: 0,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%', alignItems: 'center' }}>
        {items.map((item) => {
          const active = sidebarOpen && activeSidebarView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={item.label}
              onClick={() => toggleSidebar(item.id)}
              style={{
                width: 36,
                height: 36,
                borderRadius: 6,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: active ? 'var(--blaze-selection)' : 'transparent',
                border: active ? '1px solid var(--blaze-border)' : '1px solid transparent',
                color: active ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
                cursor: 'pointer',
              }}
            >
              {item.icon}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        title="Settings (Ctrl+,)"
        onClick={() => onOpenSettings?.()}
        style={{
          width: 36,
          height: 36,
          borderRadius: 6,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'transparent',
          border: '1px solid transparent',
          color: 'var(--blaze-text-muted)',
          cursor: 'pointer',
        }}
      >
        <Settings size={18} />
      </button>
    </aside>
  );
}
