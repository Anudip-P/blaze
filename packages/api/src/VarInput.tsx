'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Variable } from 'lucide-react';
import type { ApiKeyValue } from './schema';

export const FONT_UI = '"Google Sans", sans-serif';
export const FONT_CODE = '"Google Sans Code", "Google Sans", monospace';

export function interpolateVars(input: string, vars: ApiKeyValue[]): string {
  if (!input) return input;
  const map = new Map<string, string>();
  for (const v of vars) {
    if (v.enabled && v.key.trim()) {
      map.set(v.key.trim().replace(/^@/, ''), v.value);
    }
  }
  let out = input.replace(/\{\{\s*@?([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, k: string) =>
    map.has(k) ? map.get(k)! : `{{${k}}}`
  );
  out = out.replace(/(^|[\s/=?&:"',;{([`])@([a-zA-Z0-9_.-]+)/g, (m, prefix: string, k: string) =>
    map.has(k) ? `${prefix}${map.get(k)}` : m
  );
  return out;
}

interface VarTokenPart {
  text: string;
  varName?: string;
  defined?: boolean;
  resolved?: string;
}

function tokenizeVars(text: string, varMap: Map<string, string>): VarTokenPart[] {
  if (!text) return [];
  const parts: VarTokenPart[] = [];
  const re = /(^|[\s/=?&:"',;{([`])(@[a-zA-Z0-9_.-]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const prefix = match[1] ?? '';
    const token = match[2] ?? '';
    const tokenStart = match.index + prefix.length;
    if (tokenStart > lastIndex) {
      parts.push({ text: text.slice(lastIndex, tokenStart) });
    }
    const clean = token.slice(1);
    parts.push({
      text: token,
      varName: clean,
      defined: varMap.has(clean),
      resolved: varMap.get(clean),
    });
    lastIndex = tokenStart + token.length;
  }
  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex) });
  }
  return parts;
}

export interface VarInputProps {
  value: string;
  onChange: (next: string) => void;
  vars: ApiKeyValue[];
  placeholder?: string;
  type?: 'text' | 'password';
  mono?: boolean;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  style?: React.CSSProperties;
  containerStyle?: React.CSSProperties;
}

export function VarInput({
  value,
  onChange,
  vars,
  placeholder,
  type = 'text',
  mono = false,
  onKeyDown,
  style,
  containerStyle,
}: VarInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  const varMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const v of vars) {
      if (v.enabled && v.key.trim()) {
        m.set(v.key.trim().replace(/^@/, ''), v.value);
      }
    }
    return m;
  }, [vars]);

  const enabledVars = useMemo(
    () =>
      vars
        .filter((v) => v.enabled && v.key.trim())
        .map((v) => ({
          key: v.key.trim().replace(/^@/, ''),
          value: v.value,
        })),
    [vars]
  );

  const atMatch = useMemo(() => {
    if (!focused || cursor === null) return null;
    const before = value.slice(0, cursor);
    const m = before.match(/(^|[\s/=?&:"',;{([`])@([a-zA-Z0-9_.-]*)$/);
    if (!m) return null;
    const query = (m[2] ?? '').toLowerCase();
    const startIdx = cursor - query.length - 1;
    const items = enabledVars.filter((v) => v.key.toLowerCase().includes(query));
    return { startIdx, endIdx: cursor, query, items };
  }, [focused, cursor, value, enabledVars]);

  const tokens = useMemo(() => tokenizeVars(value, varMap), [value, varMap]);

  const applySuggestion = (key: string) => {
    if (!atMatch) return;
    const next = `${value.slice(0, atMatch.startIdx)}@${key}${value.slice(atMatch.endIdx)}`;
    const nextPos = atMatch.startIdx + key.length + 1;
    onChange(next);
    setCursor(nextPos);
    setActiveIdx(0);
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const syncScroll = () => {
    if (mirrorRef.current && inputRef.current) {
      mirrorRef.current.scrollLeft = inputRef.current.scrollLeft;
    }
  };

  const fontFamily = mono ? FONT_CODE : FONT_UI;
  const isMasked = type === 'password';

  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        background: 'var(--blaze-tab-active)',
        border: `1px solid ${focused ? 'var(--blaze-accent)' : 'var(--blaze-border)'}`,
        borderRadius: 6,
        minWidth: 0,
        transition: 'border-color 0.12s ease',
        ...containerStyle,
      }}
    >
      {!isMasked && (
        <div
          ref={mirrorRef}
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            padding: style?.padding ?? '6px 9px',
            fontSize: style?.fontSize ?? 12,
            fontFamily,
            fontWeight: style?.fontWeight ?? 400,
            lineHeight: '20px',
            whiteSpace: 'pre',
            overflow: 'hidden',
            pointerEvents: 'none',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          {value ? (
            tokens.map((t, idx) =>
              t.varName ? (
                <span
                  key={idx}
                  style={{
                    color: t.defined ? '#f59e0b' : '#ef4444',
                    background: t.defined ? 'rgba(245, 158, 11, 0.16)' : 'rgba(239, 68, 68, 0.15)',
                    borderRadius: 3,
                    fontWeight: 600,
                  }}
                >
                  {t.text}
                </span>
              ) : (
                <span key={idx} style={{ color: 'var(--blaze-text)' }}>
                  {t.text}
                </span>
              )
            )
          ) : (
            <span style={{ color: 'var(--blaze-text-muted)', opacity: 0.65 }}>{placeholder}</span>
          )}
        </div>
      )}

      <input
        ref={inputRef}
        type={type}
        value={value}
        placeholder={isMasked ? placeholder : undefined}
        spellCheck={false}
        onFocus={(e) => {
          setFocused(true);
          setCursor(e.currentTarget.selectionStart);
        }}
        onBlur={() => {
          setTimeout(() => setFocused(false), 120);
        }}
        onClick={(e) => setCursor(e.currentTarget.selectionStart)}
        onKeyUp={(e) => setCursor(e.currentTarget.selectionStart)}
        onScroll={syncScroll}
        onChange={(e) => {
          setCursor(e.currentTarget.selectionStart);
          setActiveIdx(0);
          onChange(e.target.value);
          syncScroll();
        }}
        onKeyDown={(e) => {
          if (atMatch && atMatch.items.length > 0) {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIdx((i) => (i + 1) % atMatch.items.length);
              return;
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIdx((i) => (i - 1 + atMatch.items.length) % atMatch.items.length);
              return;
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              const chosen = atMatch.items[activeIdx] ?? atMatch.items[0];
              if (chosen) applySuggestion(chosen.key);
              return;
            }
            if (e.key === 'Escape') {
              e.preventDefault();
              setCursor(null);
              return;
            }
          }
          onKeyDown?.(e);
        }}
        style={{
          position: 'relative',
          width: '100%',
          minWidth: 0,
          background: 'transparent',
          border: 'none',
          outline: 'none',
          padding: '6px 9px',
          fontSize: 12,
          lineHeight: '20px',
          fontFamily,
          color: isMasked ? 'var(--blaze-text)' : 'transparent',
          caretColor: 'var(--blaze-text)',
          ...style,
        }}
      />

      {atMatch && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            minWidth: 250,
            maxWidth: 380,
            maxHeight: 200,
            overflowY: 'auto',
            background: 'var(--blaze-panel)',
            border: '1px solid var(--blaze-border)',
            borderRadius: 7,
            boxShadow: '0 10px 28px rgba(0,0,0,0.35)',
            padding: 4,
            zIndex: 70,
            fontFamily: FONT_UI,
          }}
        >
          {atMatch.items.length === 0 ? (
            <div style={{ padding: '6px 8px', fontSize: 11.5, color: 'var(--blaze-text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Variable size={12} />
              <span>No matching @variable in Vars</span>
            </div>
          ) : (
            atMatch.items.map((item, idx) => {
              const selected = idx === activeIdx;
              return (
                <button
                  key={item.key}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applySuggestion(item.key);
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '5px 8px',
                    borderRadius: 5,
                    border: 'none',
                    background: selected ? 'var(--blaze-selection)' : 'transparent',
                    color: 'var(--blaze-text)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    fontSize: 12,
                  }}
                >
                  <span style={{ fontFamily: FONT_CODE, fontWeight: 600, color: '#f59e0b', flexShrink: 0 }}>
                    @{item.key}
                  </span>
                  <span
                    style={{
                      fontFamily: FONT_CODE,
                      fontSize: 11,
                      color: 'var(--blaze-text-muted)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.value || '(empty)'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
