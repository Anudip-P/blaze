'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Coffee,
  Eye,
  Minus,
  Plus,
  RotateCcw,
  Settings,
  SkipForward,
  Timer,
  X,
} from 'lucide-react';

type PomodoroPhase = 'focus' | 'shortBreak' | 'longBreak';
type PopupView = 'timer' | 'settings';

interface PomodoroConfig {
  focusMin: number;
  shortBreakMin: number;
  longBreakMin: number;
  longBreakAfter: number;
}

interface PomodoroPersist {
  config: PomodoroConfig;
  phase: PomodoroPhase;
  completedInCycle: number;
  remainingSec: number;
  running: boolean;
  lastTickMs: number;
}

const STORAGE_KEY = 'blaze:pomodoro';

const DEFAULT_CONFIG: PomodoroConfig = {
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  longBreakAfter: 4,
};

function getPhaseDurationSec(phase: PomodoroPhase, cfg: PomodoroConfig): number {
  if (phase === 'focus') return cfg.focusMin * 60;
  if (phase === 'shortBreak') return cfg.shortBreakMin * 60;
  return cfg.longBreakMin * 60;
}

function playChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.46);
  } catch {
    // Ignore audio context restrictions
  }
}

function formatMMSS(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function PomodoroWidget() {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<PopupView>('timer');
  const autoExpandedRef = useRef(false);

  const [state, setState] = useState<PomodoroPersist>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PomodoroPersist>;
        const cfg: PomodoroConfig = { ...DEFAULT_CONFIG, ...(parsed.config ?? {}) };
        const phase: PomodoroPhase =
          parsed.phase === 'shortBreak' || parsed.phase === 'longBreak' ? parsed.phase : 'focus';
        let remaining =
          typeof parsed.remainingSec === 'number'
            ? parsed.remainingSec
            : getPhaseDurationSec(phase, cfg);
        const running = Boolean(parsed.running);
        if (running && typeof parsed.lastTickMs === 'number') {
          const elapsed = Math.floor((Date.now() - parsed.lastTickMs) / 1000);
          remaining = Math.max(0, remaining - elapsed);
        }
        return {
          config: cfg,
          phase,
          completedInCycle: typeof parsed.completedInCycle === 'number' ? parsed.completedInCycle : 0,
          remainingSec: remaining,
          running: running && remaining > 0,
          lastTickMs: Date.now(),
        };
      }
    } catch {
      // Ignore corrupt storage
    }
    return {
      config: DEFAULT_CONFIG,
      phase: 'focus',
      completedInCycle: 0,
      remainingSec: DEFAULT_CONFIG.focusMin * 60,
      running: false,
      lastTickMs: Date.now(),
    };
  });

  // Persist state in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, lastTickMs: Date.now() }));
    } catch {
      // Ignore storage errors
    }
  }, [state]);

  // Auto-expand when <= 10s remain; auto-minimize when completed
  useEffect(() => {
    if (state.running && state.remainingSec > 0 && state.remainingSec <= 10 && !open) {
      autoExpandedRef.current = true;
      setOpen(true);
      setView('timer');
    }
  }, [open, state.remainingSec, state.running]);

  // Tick every second while running
  useEffect(() => {
    if (!state.running) return;
    const id = setInterval(() => {
      setState((prev) => {
        if (!prev.running) return prev;
        if (prev.remainingSec > 1) {
          return { ...prev, remainingSec: prev.remainingSec - 1, lastTickMs: Date.now() };
        }

        playChime();

        let nextPhase: PomodoroPhase = 'focus';
        let nextCompleted = prev.completedInCycle;
        if (prev.phase === 'focus') {
          nextCompleted = prev.completedInCycle + 1;
          if (nextCompleted >= prev.config.longBreakAfter) {
            nextPhase = 'longBreak';
            nextCompleted = 0;
          } else {
            nextPhase = 'shortBreak';
          }
        } else {
          nextPhase = 'focus';
        }

        if (autoExpandedRef.current) {
          autoExpandedRef.current = false;
          setOpen(false);
        }

        return {
          ...prev,
          phase: nextPhase,
          completedInCycle: nextCompleted,
          remainingSec: getPhaseDurationSec(nextPhase, prev.config),
          running: false,
          lastTickMs: Date.now(),
        };
      });
    }, 1000);
    return () => clearInterval(id);
  }, [state.running]);

  const totalSec = useMemo(
    () => Math.max(1, getPhaseDurationSec(state.phase, state.config)),
    [state.phase, state.config]
  );
  const progress = 1 - state.remainingSec / totalSec;

  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.min(1, Math.max(0, progress)));

  const phaseLabel =
    state.phase === 'focus'
      ? 'FOCUS'
      : state.phase === 'shortBreak'
      ? 'SHORT BREAK'
      : 'LONG BREAK';

  const isEndingSoon = state.running && state.remainingSec > 0 && state.remainingSec <= 10;
  const activeColor = isEndingSoon ? '#ef4444' : 'var(--blaze-accent, #e2f87b)';

  const settingRows: Array<{
    field: keyof PomodoroConfig;
    label: string;
    hint: string;
    unit: string;
    min: number;
    max: number;
  }> = [
    { field: 'focusMin', label: 'Focus Session', hint: 'Work interval', unit: 'm', min: 1, max: 90 },
    { field: 'shortBreakMin', label: 'Short Break', hint: 'Quick rest', unit: 'm', min: 1, max: 30 },
    { field: 'longBreakMin', label: 'Long Break', hint: 'Deep recharge', unit: 'm', min: 5, max: 60 },
    { field: 'longBreakAfter', label: 'Long Break After', hint: 'Focus sessions', unit: '×', min: 2, max: 8 },
  ];

  const updateConfig = (patch: Partial<PomodoroConfig>) => {
    setState((prev) => {
      const nextCfg = { ...prev.config, ...patch };
      return {
        ...prev,
        config: nextCfg,
        remainingSec: prev.running ? prev.remainingSec : getPhaseDurationSec(prev.phase, nextCfg),
      };
    });
  };

  return (
    <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
      {/* StatusBar Pill */}
      <button
        type="button"
        title="Pomodoro Timer"
        onClick={() => {
          autoExpandedRef.current = false;
          setOpen((v) => !v);
          setView('timer');
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          background: isEndingSoon
            ? 'rgba(239, 68, 68, 0.14)'
            : open || state.running
            ? 'var(--blaze-selection)'
            : 'transparent',
          border: 'none',
          borderRadius: 4,
          padding: '1px 6px',
          color: isEndingSoon ? '#ef4444' : state.running ? 'var(--blaze-accent)' : 'inherit',
          font: 'inherit',
          fontVariantNumeric: 'tabular-nums',
          cursor: 'pointer',
        }}
      >
        <Timer size={11} />
        <span>{formatMMSS(state.remainingSec)}</span>
      </button>

      {/* Bottom-Right Popup */}
      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            bottom: 32,
            right: 12,
            width: view === 'settings' ? 276 : 244,
            minHeight: view === 'settings' ? undefined : 256,
            borderRadius: 6,
            background: 'var(--blaze-panel)',
            border: '1px solid var(--blaze-border)',
            boxShadow: 'none',
            color: 'var(--blaze-text)',
            padding: 16,
            zIndex: 250,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            fontFamily: 'var(--blaze-font-ui, "Google Sans", sans-serif)',
          }}
        >
          {view === 'timer' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', position: 'relative', marginTop: 2 }}>
                <svg width={150} height={150} viewBox="0 0 150 150">
                  <circle
                    cx={75}
                    cy={75}
                    r={radius}
                    fill="none"
                    stroke="var(--blaze-border)"
                    strokeWidth={5}
                  />
                  <circle
                    cx={75}
                    cy={75}
                    r={radius}
                    fill="none"
                    stroke={activeColor}
                    strokeWidth={5}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    transform="rotate(-90 75 75)"
                    style={{ transition: 'stroke-dashoffset 0.35s linear, stroke 0.2s ease' }}
                  />
                </svg>

                {/* Center Readout */}
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                  }}
                >
                  {state.phase === 'focus' ? (
                    <Eye size={14} color={isEndingSoon ? '#ef4444' : 'var(--blaze-text-muted)'} />
                  ) : (
                    <Coffee size={14} color={isEndingSoon ? '#ef4444' : 'var(--blaze-text-muted)'} />
                  )}
                  <div
                    style={{
                      fontSize: 26,
                      fontWeight: 700,
                      letterSpacing: '-0.02em',
                      fontVariantNumeric: 'tabular-nums',
                      lineHeight: 1.1,
                      color: isEndingSoon ? '#ef4444' : 'var(--blaze-text)',
                      transition: 'color 0.2s ease',
                    }}
                  >
                    {formatMMSS(state.remainingSec)}
                  </div>
                  {/* Session Bars */}
                  <div style={{ display: 'flex', gap: 4, marginTop: 2 }}>
                    {Array.from({ length: state.config.longBreakAfter }).map((_, i) => (
                      <span
                        key={i}
                        style={{
                          width: 3,
                          height: 8,
                          borderRadius: 2,
                          background:
                            i < state.completedInCycle || (i === state.completedInCycle && state.phase === 'focus' && state.running)
                              ? activeColor
                              : 'var(--blaze-border)',
                          opacity: i < state.completedInCycle ? 1 : 0.75,
                        }}
                      />
                    ))}
                  </div>
                  <div
                    style={{
                      fontSize: 9.5,
                      fontWeight: 600,
                      letterSpacing: '0.08em',
                      color: isEndingSoon ? '#ef4444' : 'var(--blaze-text-muted)',
                      marginTop: 2,
                    }}
                  >
                    {phaseLabel}
                  </div>
                </div>
              </div>

              {/* Bottom Controls */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <button
                    type="button"
                    title="Reset Timer"
                    onClick={() => {
                      autoExpandedRef.current = false;
                      setState((prev) => ({
                        ...prev,
                        running: false,
                        remainingSec: getPhaseDurationSec(prev.phase, prev.config),
                      }));
                    }}
                    style={circleIconBtn}
                  >
                    <RotateCcw size={13} />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      autoExpandedRef.current = false;
                      setState((prev) => ({
                        ...prev,
                        running: !prev.running,
                        lastTickMs: Date.now(),
                      }));
                    }}
                    style={{
                      height: 32,
                      padding: '0 26px',
                      borderRadius: 5,
                      border: '1px solid var(--blaze-border)',
                      background: state.running ? 'var(--blaze-hover)' : 'var(--blaze-accent, #e2f87b)',
                      color: state.running ? 'var(--blaze-text)' : 'var(--blaze-accent-fg, #09090b)',
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      cursor: 'pointer',
                    }}
                  >
                    {state.running ? 'PAUSE' : 'START'}
                  </button>

                  <button
                    type="button"
                    title="Timer Settings"
                    onClick={() => setView('settings')}
                    style={circleIconBtn}
                  >
                    <Settings size={13} />
                  </button>
                </div>

                {state.phase !== 'focus' && (
                  <button
                    type="button"
                    onClick={() => {
                      autoExpandedRef.current = false;
                      setState((prev) => ({
                        ...prev,
                        phase: 'focus',
                        remainingSec: getPhaseDurationSec('focus', prev.config),
                        running: true,
                        lastTickMs: Date.now(),
                      }));
                    }}
                    style={{
                      height: 24,
                      borderRadius: 4,
                      border: '1px solid var(--blaze-border)',
                      background: 'transparent',
                      color: 'var(--blaze-accent, #e2f87b)',
                      fontSize: 10.5,
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                      cursor: 'pointer',
                    }}
                  >
                    <SkipForward size={11} />
                    <span>Skip Break &amp; Start Focus</span>
                  </button>
                )}
              </div>
            </>
          )}

          {view === 'settings' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingBottom: 10,
                  borderBottom: '1px solid var(--blaze-border)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Timer size={14} color="var(--blaze-accent, #e2f87b)" />
                  <span style={{ fontSize: 13, fontWeight: 600, letterSpacing: '-0.01em' }}>
                    Timer Settings
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    title="Reset to defaults"
                    onClick={() => updateConfig(DEFAULT_CONFIG)}
                    style={{
                      ...circleIconBtn,
                      width: 24,
                      height: 24,
                      color: 'var(--blaze-text-muted)',
                    }}
                  >
                    <RotateCcw size={11} />
                  </button>
                  <button
                    type="button"
                    title="Back to timer"
                    onClick={() => setView('timer')}
                    style={{
                      ...circleIconBtn,
                      width: 24,
                      height: 24,
                    }}
                  >
                    <X size={12} />
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {settingRows.map((row) => {
                  const val = state.config[row.field];
                  return (
                    <div
                      key={row.field}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '8px 10px',
                        borderRadius: 6,
                        background: 'var(--blaze-bg)',
                        border: '1px solid var(--blaze-border)',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--blaze-text)', lineHeight: 1.2 }}>
                          {row.label}
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--blaze-text-muted)', marginTop: 2 }}>
                          {row.hint}
                        </div>
                      </div>

                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          background: 'var(--blaze-panel)',
                          border: '1px solid var(--blaze-border)',
                          borderRadius: 5,
                          padding: 2,
                        }}
                      >
                        <button
                          type="button"
                          aria-label={`Decrease ${row.label}`}
                          disabled={val <= row.min}
                          onClick={() => updateConfig({ [row.field]: Math.max(row.min, val - 1) })}
                          style={{
                            ...miniStepperBtn,
                            opacity: val <= row.min ? 0.35 : 1,
                            cursor: val <= row.min ? 'default' : 'pointer',
                          }}
                        >
                          <Minus size={11} />
                        </button>
                        <span
                          style={{
                            minWidth: 34,
                            textAlign: 'center',
                            fontSize: 11.5,
                            fontWeight: 600,
                            fontVariantNumeric: 'tabular-nums',
                            color: 'var(--blaze-accent, #e2f87b)',
                          }}
                        >
                          {val}
                          {row.unit}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${row.label}`}
                          disabled={val >= row.max}
                          onClick={() => updateConfig({ [row.field]: Math.min(row.max, val + 1) })}
                          style={{
                            ...miniStepperBtn,
                            opacity: val >= row.max ? 0.35 : 1,
                            cursor: val >= row.max ? 'default' : 'pointer',
                          }}
                        >
                          <Plus size={11} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const circleIconBtn: React.CSSProperties = {
  width: 28,
  height: 28,
  borderRadius: 5,
  border: '1px solid var(--blaze-border)',
  background: 'var(--blaze-bg)',
  color: 'var(--blaze-text)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
};

const miniStepperBtn: React.CSSProperties = {
  width: 20,
  height: 20,
  borderRadius: 4,
  border: 'none',
  background: 'var(--blaze-hover)',
  color: 'var(--blaze-text)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};
