'use client';

import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Bug,
  Command,
  ExternalLink,
  HelpCircle,
  Info,
  Keyboard,
  Lightbulb,
  X,
} from 'lucide-react';
import { commandRegistry } from '../lib/commands';

const SHORTCUTS = [
  ['Ctrl + P', 'Quick Open File'],
  ['Ctrl + Shift + P', 'Show All Commands'],
  ['Ctrl + G', 'Go to Line'],
  ['Ctrl + \\', 'Split Editor Right'],
  ['Ctrl + B', 'Toggle Primary Side Bar'],
  ['Ctrl + J / Ctrl + `', 'Toggle Bottom Panel / Terminal'],
  ['Ctrl + S', 'Save Active File'],
  ['Ctrl + W', 'Close Active Tab'],
  ['Ctrl + Shift + T', 'Reopen Closed Tab'],
  ['Alt + Z', 'Toggle Word Wrap'],
];

export function HelpMenu({ isLightTheme = false }: { isLightTheme?: boolean }) {
  const [open, setOpen] = useState(false);
  const [modal, setModal] = useState<'about' | 'shortcuts' | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = () => setOpen(false);
    window.addEventListener('click', onDocClick);
    return () => window.removeEventListener('click', onDocClick);
  }, [open]);

  const openExternalUrl = (url: string) => {
    setOpen(false);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <>
      <div style={{ position: 'relative' }} className="no-drag">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setOpen((v) => !v);
          }}
          title="Help & Info"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            background: open ? 'var(--blaze-selection)' : 'transparent',
            border: '1px solid transparent',
            color: open ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
            fontSize: 12,
            padding: '3px 8px',
            borderRadius: 6,
            cursor: 'pointer',
          }}
        >
          <HelpCircle size={13} />
          <span>Help</span>
        </button>

        {open && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-surface"
            style={{
              position: 'absolute',
              top: 'calc(100% + 6px)',
              left: 0,
              minWidth: 255,
              borderRadius: 8,
              border: '1px solid var(--blaze-border)',
              background: 'var(--blaze-panel)',
              boxShadow: 'none',
              padding: 5,
              zIndex: 120,
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                window.dispatchEvent(
                  new KeyboardEvent('keydown', { key: 'P', ctrlKey: true, shiftKey: true, bubbles: true })
                );
              }}
              style={menuItemStyle}
            >
              <span style={menuLeftStyle}>
                <Command size={13} />
                <span>Show All Commands</span>
              </span>
              <span style={shortcutStyle}>Ctrl+Shift+P</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setModal('shortcuts');
              }}
              style={menuItemStyle}
            >
              <span style={menuLeftStyle}>
                <Keyboard size={13} />
                <span>Keyboard Shortcuts</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => openExternalUrl('https://github.com/username/blaze')}
              style={menuItemStyle}
            >
              <span style={menuLeftStyle}>
                <BookOpen size={13} />
                <span>Documentation</span>
              </span>
              <ExternalLink size={11} color="var(--blaze-text-muted)" />
            </button>

            <div style={dividerStyle} />

            <button
              type="button"
              onClick={() => openExternalUrl('https://github.com/username/blaze/issues')}
              style={menuItemStyle}
            >
              <span style={menuLeftStyle}>
                <Bug size={13} />
                <span>Report a Bug</span>
              </span>
              <ExternalLink size={11} color="var(--blaze-text-muted)" />
            </button>

            <button
              type="button"
              onClick={() => openExternalUrl('https://github.com/username/blaze/issues')}
              style={menuItemStyle}
            >
              <span style={menuLeftStyle}>
                <Lightbulb size={13} />
                <span>Request a Feature</span>
              </span>
              <ExternalLink size={11} color="var(--blaze-text-muted)" />
            </button>

            <div style={dividerStyle} />

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setModal('about');
              }}
              style={menuItemStyle}
            >
              <span style={menuLeftStyle}>
                <Info size={13} />
                <span>About Blaze</span>
              </span>
            </button>
          </div>
        )}
      </div>

      {/* About Blaze Modal */}
      {modal === 'about' && (
        <div onClick={() => setModal(null)} style={overlayStyle}>
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 360,
              borderRadius: 6,
              background: 'var(--blaze-panel)',
              border: '1px solid var(--blaze-border)',
              boxShadow: 'none',
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              position: 'relative',
            }}
          >
            <button
              type="button"
              onClick={() => setModal(null)}
              style={{
                position: 'absolute',
                top: 12,
                right: 12,
                background: 'transparent',
                border: 'none',
                color: 'var(--blaze-text-muted)',
                cursor: 'pointer',
              }}
            >
              <X size={15} />
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <img
                src={isLightTheme ? '/applogoblaze_light.png' : '/applogoblaze_dark.png'}
                alt="Blaze"
                width={44}
                height={44}
                style={{ borderRadius: 6 }}
              />
              <div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 7 }}>
                  <span style={{ fontSize: 16, fontWeight: 700 }}>Blaze</span>
                  <span style={{ fontSize: 12, color: 'var(--blaze-text-muted)' }}>Version 0.1.0</span>
                </div>
                <button
                  type="button"
                  onClick={() => openExternalUrl('https://github.com/username/blaze')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    background: 'transparent',
                    border: 'none',
                    padding: 0,
                    marginTop: 3,
                    fontSize: 12,
                    color: 'var(--blaze-accent)',
                    cursor: 'pointer',
                    textDecoration: 'none',
                  }}
                >
                  <span>github.com/username/blaze</span>
                  <ExternalLink size={11} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Modal */}
      {modal === 'shortcuts' && (
        <div onClick={() => setModal(null)} style={overlayStyle}>
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 420,
              borderRadius: 6,
              background: 'var(--blaze-panel)',
              border: '1px solid var(--blaze-border)',
              boxShadow: 'none',
              padding: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>Keyboard Shortcuts</span>
              <button
                type="button"
                onClick={() => setModal(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--blaze-text-muted)', cursor: 'pointer' }}
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {SHORTCUTS.map(([keys, desc]) => (
                <div
                  key={keys}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: 12.5,
                    padding: '4px 0',
                    borderBottom: '1px solid var(--blaze-border)',
                  }}
                >
                  <span style={{ color: 'var(--blaze-text)' }}>{desc}</span>
                  <kbd
                    style={{
                      fontSize: 11,
                      padding: '2px 6px',
                      borderRadius: 4,
                      border: '1px solid var(--blaze-border)',
                      background: 'var(--blaze-bg)',
                      color: 'var(--blaze-text-muted)',
                    }}
                  >
                    {keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const menuItemStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  width: '100%',
  padding: '6px 10px',
  borderRadius: 5,
  border: 'none',
  background: 'transparent',
  color: 'var(--blaze-text)',
  fontSize: 12,
  cursor: 'pointer',
  textAlign: 'left',
};

const menuLeftStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 8,
};

const shortcutStyle: React.CSSProperties = {
  fontSize: 10.5,
  color: 'var(--blaze-text-muted)',
};

const dividerStyle: React.CSSProperties = {
  height: 1,
  background: 'var(--blaze-border)',
  margin: '3px 4px',
};

const overlayStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'transparent',
  backdropFilter: 'blur(2px)',
  WebkitBackdropFilter: 'blur(2px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 200,
  padding: 16,
};
