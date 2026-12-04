'use client';

import React, { useEffect, useRef } from 'react';
import type { Terminal as XTerm } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { rpc } from '../lib/rpc';

type TermEventPayload = { id: string; data?: string; exitCode?: number };

function subscribeTermEvents(handler: (event: string, payload: TermEventPayload) => void): () => void {
  const bridge = window.blazeDesktop;
  if (bridge?.onTerminalEvent) {
    return bridge.onTerminalEvent((ev) => handler(ev.event, ev.data as TermEventPayload));
  }
  return rpc.onEvent((ev) => {
    if (ev.channel === 'term') handler(ev.event, ev.data as TermEventPayload);
  });
}

function createTerminal(opts: { cwd: string; cols: number; rows: number }) {
  if (window.blazeDesktop?.createTerminal) return window.blazeDesktop.createTerminal(opts);
  return rpc.request<{ id: string; shellName: string; cwd: string }>('term', 'create', opts);
}

function writeTerminal(id: string, data: string): void {
  if (window.blazeDesktop?.writeTerminal) window.blazeDesktop.writeTerminal(id, data);
  else void rpc.request('term', 'write', { id, data });
}

function resizeTerminal(id: string, cols: number, rows: number): void {
  if (window.blazeDesktop?.resizeTerminal) window.blazeDesktop.resizeTerminal(id, cols, rows);
  else void rpc.request('term', 'resize', { id, cols, rows });
}

function killTerminal(id: string): void {
  if (window.blazeDesktop?.killTerminal) window.blazeDesktop.killTerminal(id);
  else void rpc.request('term', 'kill', { id });
}

interface TerminalPaneProps {
  paneId: string;
  cwd: string;
  focused: boolean;
  fontSize?: number;
  scrollback?: number;
  isLightTheme?: boolean;
  onFocus: () => void;
  onTitleChange?: (title: string) => void;
  onExit?: () => void;
}

export function TerminalPane({
  paneId,
  cwd,
  focused,
  fontSize = 12,
  scrollback = 5000,
  isLightTheme = false,
  onFocus,
  onTitleChange,
  onExit,
}: TerminalPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termIdRef = useRef<string | null>(null);
  const pendingCmdRef = useRef<string | null>(null);
  const fitRef = useRef<{ fit: () => void } | null>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const isLightRef = useRef(isLightTheme);
  isLightRef.current = isLightTheme;
  const fontSizeRef = useRef(fontSize);
  fontSizeRef.current = fontSize;

  useEffect(() => {
    let disposed = false;
    let cleanupEvents: (() => void) | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let termInstance: { dispose: () => void } | null = null;

    const init = async () => {
      const [{ Terminal }, { FitAddon }] = await Promise.all([
        import('@xterm/xterm'),
        import('@xterm/addon-fit'),
        document.fonts.ready,
      ]);

      if (disposed || !containerRef.current) return;

      const term = new Terminal({
        fontFamily: '"Google Sans Code", ui-monospace, Consolas, monospace',
        fontSize: fontSizeRef.current,
        lineHeight: 1.35,
        letterSpacing: 0,
        scrollback,
        cursorBlink: true,
        allowTransparency: false,
        theme: isLightRef.current
          ? {
              background: '#f8fafc',
              foreground: '#111113',
              cursor: '#18181b',
              selectionBackground: 'rgba(24, 24, 27, 0.16)',
            }
          : {
              background: '#0c0c0f',
              foreground: '#f4f4f5',
              cursor: '#e2f87b',
              selectionBackground: 'rgba(226, 248, 123, 0.22)',
            },
      });
      const fitAddon = new FitAddon();
      term.loadAddon(fitAddon);
      term.open(containerRef.current);
      fitAddon.fit();

      termInstance = term;
      fitRef.current = fitAddon;
      xtermRef.current = term;

      const bufferedEvents: Array<{ event: string; payload: TermEventPayload }> = [];
      let activeId: string | null = null;

      cleanupEvents = subscribeTermEvents((event, payload) => {
        if (!activeId) {
          bufferedEvents.push({ event, payload });
          return;
        }
        if (payload.id !== activeId) return;

        if (event === 'data' && payload.data) {
          term.write(payload.data);
        } else if (event === 'exit') {
          term.writeln(`\r\n[Process exited with code ${payload.exitCode ?? 0}]`);
          onExit?.();
        }
      });

      let created: { id: string; shellName: string; cwd: string };
      try {
        created = await createTerminal({
          cwd,
          cols: term.cols || 80,
          rows: term.rows || 24,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        term.writeln(`\x1b[31m[Terminal Error] ${msg}\x1b[0m`);
        return;
      }

      if (disposed) {
        killTerminal(created.id);
        return;
      }

      activeId = created.id;
      termIdRef.current = created.id;
      onTitleChange?.(created.shellName);

      for (const item of bufferedEvents) {
        if (item.payload.id !== created.id) continue;
        if (item.event === 'data' && item.payload.data) {
          term.write(item.payload.data);
        } else if (item.event === 'exit') {
          term.writeln(`\r\n[Process exited with code ${item.payload.exitCode ?? 0}]`);
          onExit?.();
        }
      }
      bufferedEvents.length = 0;

      if (pendingCmdRef.current) {
        const cmd = pendingCmdRef.current;
        pendingCmdRef.current = null;
        writeTerminal(created.id, `${cmd}\r`);
      }

      term.onData((data) => {
        if (termIdRef.current) {
          writeTerminal(termIdRef.current, data);
        }
      });

      let lastCols = term.cols;
      let lastRows = term.rows;
      let resizeTimer: ReturnType<typeof setTimeout> | null = null;

      resizeObserver = new ResizeObserver(() => {
        const el = containerRef.current;
        if (!el || el.clientWidth < 40 || el.clientHeight < 40) {
          return;
        }
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          fitAddon.fit();
          if (
            termIdRef.current &&
            term.cols > 1 &&
            term.rows > 1 &&
            (term.cols !== lastCols || term.rows !== lastRows)
          ) {
            lastCols = term.cols;
            lastRows = term.rows;
            resizeTerminal(termIdRef.current, term.cols, term.rows);
          }
        }, 60);
      });
      resizeObserver.observe(containerRef.current);
    };

    void init();

    return () => {
      disposed = true;
      cleanupEvents?.();
      resizeObserver?.disconnect();
      if (termIdRef.current) {
        killTerminal(termIdRef.current);
        termIdRef.current = null;
      }
      termInstance?.dispose();
    };
  }, [paneId]);

  // Listen for Blaze Runner write & stop events targeted at this paneId
  useEffect(() => {
    const onRunnerWrite = (ev: Event) => {
      const detail = (ev as CustomEvent<{ paneId?: string; command?: string }>).detail;
      if (!detail || detail.paneId !== paneId || !detail.command) return;
      if (termIdRef.current) {
        writeTerminal(termIdRef.current, `${detail.command}\r`);
      } else {
        pendingCmdRef.current = detail.command;
      }
    };
    const onRunnerStopPane = (ev: Event) => {
      const detail = (ev as CustomEvent<{ paneId?: string }>).detail;
      if (!detail || detail.paneId !== paneId || !termIdRef.current) return;
      writeTerminal(termIdRef.current, '\x03');
      setTimeout(() => {
        if (termIdRef.current) {
          writeTerminal(termIdRef.current, '\x03');
        }
      }, 150);
    };
    window.addEventListener('blaze:runnerWrite', onRunnerWrite);
    window.addEventListener('blaze:runnerStopPane', onRunnerStopPane);
    return () => {
      window.removeEventListener('blaze:runnerWrite', onRunnerWrite);
      window.removeEventListener('blaze:runnerStopPane', onRunnerStopPane);
    };
  }, [paneId]);

  // Live-update fontSize when user changes terminal.fontSize in Settings
  useEffect(() => {
    const term = xtermRef.current;
    const fit = fitRef.current;
    if (!term || !fit) return;
    term.options.fontSize = fontSize;
    fit.fit();
    if (termIdRef.current && term.cols > 1 && term.rows > 1) {
      resizeTerminal(termIdRef.current, term.cols, term.rows);
    }
  }, [fontSize]);

  // Live-update terminal theme when switching Blaze@dark / Blaze@light
  useEffect(() => {
    const term = xtermRef.current;
    if (!term) return;
    term.options.theme = isLightTheme
      ? {
          background: '#f8fafc',
          foreground: '#111113',
          cursor: '#18181b',
          selectionBackground: 'rgba(24, 24, 27, 0.16)',
        }
      : {
          background: '#0c0c0f',
          foreground: '#f4f4f5',
          cursor: '#e2f87b',
          selectionBackground: 'rgba(226, 248, 123, 0.22)',
        };
  }, [isLightTheme]);

  useEffect(() => {
    if (focused) {
      xtermRef.current?.focus();
    }
  }, [focused]);

  return (
    <div
      ref={containerRef}
      onMouseDown={onFocus}
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        padding: '6px 8px',
        background: isLightTheme ? '#f8fafc' : '#0c0c0f',
        border: focused ? '1px solid var(--blaze-border)' : '1px solid transparent',
        borderRadius: 4,
        overflow: 'hidden',
      }}
    />
  );
}
