'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bug,
  GripVertical,
  Hammer,
  Package,
  Play,
  RefreshCw,
  Rocket,
  Square,
  Terminal,
  Wrench,
  Zap,
} from 'lucide-react';
import { rpc } from '../lib/rpc';
import { joinPath } from '../lib/languages';
import {
  buildChainedCommand,
  parseBlazeRunner,
  type BlazeRunnerConfig,
  type RunnerAction,
  type RunnerIconName,
} from '../lib/runnerConfig';
import { useWorkbench } from '../state/workbench';

const STORAGE_KEY = 'blaze:runnerPos';

function renderActionIcon(icon: RunnerIconName, id: string) {
  const lower = id.toLowerCase();
  const color =
    icon === 'play' || lower === 'play'
      ? '#22c55e'
      : icon === 'square' || lower === 'stop'
      ? '#ef4444'
      : icon === 'hammer' || lower === 'build'
      ? '#f59e0b'
      : 'var(--blaze-text)';

  switch (icon) {
    case 'play':
      return <Play size={13} color={color} fill={color} />;
    case 'hammer':
      return <Hammer size={13} color={color} />;
    case 'square':
      return <Square size={12} color={color} fill={color} />;
    case 'rocket':
      return <Rocket size={13} color={color} />;
    case 'wrench':
      return <Wrench size={13} color={color} />;
    case 'refresh':
      return <RefreshCw size={13} color={color} />;
    case 'bug':
      return <Bug size={13} color={color} />;
    case 'package':
      return <Package size={13} color={color} />;
    case 'zap':
      return <Zap size={13} color={color} />;
    default:
      return <Terminal size={13} color={color} />;
  }
}

export function BlazeRunnerOverlay() {
  const { workspacePath } = useWorkbench();
  const [config, setConfig] = useState<BlazeRunnerConfig | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 800, y: 48 };
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { x?: number; y?: number };
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return {
            x: Math.max(12, Math.min(window.innerWidth - 200, parsed.x)),
            y: Math.max(38, Math.min(window.innerHeight - 60, parsed.y)),
          };
        }
      }
    } catch {}
    return { x: Math.max(12, window.innerWidth - 220), y: 48 };
  });

  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const loadRunnerConfig = useCallback(async () => {
    if (!workspacePath) {
      setConfig(null);
      return;
    }
    try {
      const res = await rpc.request<{ content: string }>('fs', 'readFile', {
        path: joinPath(workspacePath, '.blazerunner'),
      });
      setConfig(parseBlazeRunner(res.content));
    } catch {
      setConfig(null);
    }
  }, [workspacePath]);

  useEffect(() => {
    void loadRunnerConfig();
    const onReload = () => void loadRunnerConfig();
    window.addEventListener('blaze:runnerReload', onReload);
    const offEvent = rpc.onEvent((ev) => {
      if (ev.channel === 'runner' && ev.event === 'exit') {
        setRunningId(null);
      }
    });
    return () => {
      window.removeEventListener('blaze:runnerReload', onReload);
      offEvent();
    };
  }, [loadRunnerConfig]);

  useEffect(() => {
    const onResize = () => {
      setPos((p) => ({
        x: Math.max(12, Math.min(window.innerWidth - 160, p.x)),
        y: Math.max(38, Math.min(window.innerHeight - 52, p.y)),
      }));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      const nx = Math.max(12, Math.min(window.innerWidth - 160, dragRef.current.origX + (e.clientX - dragRef.current.startX)));
      const ny = Math.max(38, Math.min(window.innerHeight - 52, dragRef.current.origY + (e.clientY - dragRef.current.startY)));
      setPos({ x: nx, y: ny });
    };
    const onUp = () => {
      setDragging(false);
      dragRef.current = null;
      setPos((latest) => {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(latest));
        } catch {}
        return latest;
      });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging]);

  if (!config || config.actions.length === 0) return null;

  const isWindows =
    typeof window !== 'undefined' &&
    (window.blazeDesktop?.platform === 'win32' || navigator.platform.toLowerCase().includes('win'));

  const stopAction = config.actions.find((a) => a.killRunner || a.id.toLowerCase() === 'stop');
  const visibleActions = config.actions.filter((a) => !a.killRunner && a.id.toLowerCase() !== 'stop');

  const triggerStop = () => {
    setRunningId(null);
    void rpc.request('runner', 'stop', {}).catch(() => {});
    if (stopAction && stopAction.commands.length > 0) {
      const cmd = buildChainedCommand(stopAction, isWindows, config, workspacePath);
      if (cmd) {
        void rpc.request('runner', 'start', {
          actionId: stopAction.id,
          label: stopAction.label,
          command: cmd,
          cwd: stopAction.cwd,
        }).catch(() => {});
      }
    }
  };

  const runAction = (action: RunnerAction) => {
    const command = buildChainedCommand(action, isWindows, config, workspacePath);
    if (!command) return;
    setRunningId(action.id);
    void rpc
      .request('runner', 'start', {
        actionId: action.id,
        label: action.label,
        command,
        cwd: action.cwd,
      })
      .catch(() => {
        setRunningId(null);
      });
  };

  return (
    <div
      className="glass-surface"
      style={{
        position: 'fixed',
        left: pos.x,
        top: pos.y,
        zIndex: 85,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 2,
        padding: '3px 6px',
        borderRadius: 9999,
        border: '1px solid var(--blaze-border)',
        background: 'var(--blaze-panel)',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
        userSelect: 'none',
        fontFamily: 'var(--blaze-font-ui)',
      }}
    >
      <div
        title="Drag Runner"
        onMouseDown={(e) => {
          e.preventDefault();
          dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
          setDragging(true);
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '4px 3px',
          color: 'var(--blaze-text-muted)',
          cursor: dragging ? 'grabbing' : 'grab',
        }}
      >
        <GripVertical size={12} />
      </div>

      {visibleActions.map((action) => {
        const isPlaySlot = action.icon === 'play' || action.id.toLowerCase() === 'play';
        const showStopHere = Boolean(runningId && (runningId === action.id || isPlaySlot));

        if (showStopHere) {
          return (
            <button
              key={`stop-${action.id}`}
              type="button"
              title={stopAction?.label ?? 'Stop'}
              onClick={triggerStop}
              style={{
                height: 26,
                padding: '0 9px',
                borderRadius: 9999,
                border: 'none',
                background: 'rgba(239, 68, 68, 0.14)',
                color: '#ef4444',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 11.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Square size={11} color="#ef4444" fill="#ef4444" />
              <span>{stopAction?.label ?? 'Stop'}</span>
            </button>
          );
        }

        const cmdPreview = action.commands.join(' && ');
        return (
          <button
            key={action.id}
            type="button"
            title={cmdPreview ? `${action.label}: ${cmdPreview}` : action.label}
            onClick={() => runAction(action)}
            style={{
              height: 26,
              padding: '0 9px',
              borderRadius: 9999,
              border: 'none',
              background: 'transparent',
              color: 'var(--blaze-text)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 11.5,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            {renderActionIcon(action.icon, action.id)}
            <span>{action.label}</span>
          </button>
        );
      })}
    </div>
  );
}
