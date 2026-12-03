'use client';

import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Ellipsis,
  RefreshCw,
  ReplaceAll,
  XCircle,
} from 'lucide-react';
import { rpc } from '../lib/rpc';
import { baseName, dirName } from '../lib/languages';
import { useWorkbench } from '../state/workbench';
import { FileIcon } from './FileIcon';

interface SearchMatch {
  line: number;
  col: number;
  text: string;
  matchText: string;
}

interface FileSearchResult {
  file: string;
  matches: SearchMatch[];
}

export function SearchPanel({ onJump }: { onJump?: (line: number, col: number) => void }) {
  const { workspacePath, openFile } = useWorkbench();
  const [pattern, setPattern] = useState('');
  const [replacement, setReplacement] = useState('');
  const [showReplace, setShowReplace] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [isRegex, setIsRegex] = useState(false);
  const [include, setInclude] = useState('');
  const [exclude, setExclude] = useState('');
  const [results, setResults] = useState<FileSearchResult[]>([]);
  const [collapsedFiles, setCollapsedFiles] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const runSearch = async () => {
    if (!workspacePath || !pattern) return;
    setLoading(true);
    setStatusMsg(null);
    try {
      const res = await rpc.request<FileSearchResult[]>('search', 'grep', {
        root: workspacePath,
        pattern,
        caseSensitive,
        wholeWord,
        isRegex,
        include,
        exclude,
      });
      setResults(res);
    } finally {
      setLoading(false);
    }
  };

  const runReplaceAll = async () => {
    if (!workspacePath || !pattern) return;
    const items = await rpc.request<{ file: string; count: number }[]>('search', 'replaceAll', {
      root: workspacePath,
      pattern,
      replacement,
      caseSensitive,
      wholeWord,
      isRegex,
      include,
      exclude,
      dryRun: false,
    });
    const total = items.reduce((sum, x) => sum + x.count, 0);
    setStatusMsg(`Replaced ${total} occurrences in ${items.length} files`);
    await runSearch();
  };

  const totalMatches = results.reduce((sum, g) => sum + g.matches.length, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', color: 'var(--blaze-sidebar-text)' }}>
      {/* VSCode-style Header */}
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
          letterSpacing: '0.06em',
          color: 'var(--blaze-sidebar-text)',
          borderBottom: '1px solid var(--blaze-border)',
          flexShrink: 0,
        }}
      >
        <span>Search</span>
        <div style={{ display: 'flex', gap: 4 }}>
          <button type="button" title="Refresh" onClick={() => void runSearch()} style={iconBtnStyle}>
            <RefreshCw size={13} />
          </button>
          <button
            type="button"
            title="Clear Search Results"
            onClick={() => {
              setPattern('');
              setResults([]);
              setStatusMsg(null);
            }}
            style={iconBtnStyle}
          >
            <XCircle size={13} />
          </button>
        </div>
      </div>

      {/* Inputs */}
      <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6, borderBottom: '1px solid var(--blaze-border)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 4 }}>
          <button
            type="button"
            title="Toggle Replace"
            onClick={() => setShowReplace((v) => !v)}
            style={{ ...iconBtnStyle, marginTop: 4 }}
          >
            {showReplace ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>

          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
            <div style={inputBoxStyle}>
              <input
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void runSearch()}
                placeholder="Search"
                style={innerInputStyle}
              />
              <button type="button" onClick={() => setCaseSensitive((v) => !v)} style={inlineToggleStyle(caseSensitive)} title="Match Case">
                Aa
              </button>
              <button type="button" onClick={() => setWholeWord((v) => !v)} style={inlineToggleStyle(wholeWord)} title="Match Whole Word">
                ab
              </button>
              <button type="button" onClick={() => setIsRegex((v) => !v)} style={inlineToggleStyle(isRegex)} title="Use Regular Expression">
                .*
              </button>
            </div>

            {showReplace && (
              <div style={inputBoxStyle}>
                <input
                  value={replacement}
                  onChange={(e) => setReplacement(e.target.value)}
                  placeholder="Replace"
                  style={innerInputStyle}
                />
                <button
                  type="button"
                  title="Replace All"
                  onClick={() => void runReplaceAll()}
                  style={inlineToggleStyle(false)}
                >
                  <ReplaceAll size={13} />
                </button>
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingLeft: 20 }}>
          <span style={{ fontSize: 11, color: 'var(--blaze-text-muted)' }}>
            {loading
              ? 'Searching...'
              : statusMsg
              ? statusMsg
              : results.length > 0
              ? `${totalMatches} results in ${results.length} files`
              : ''}
          </span>
          <button
            type="button"
            title="Toggle Search Details"
            onClick={() => setShowFilters((v) => !v)}
            style={iconBtnStyle}
          >
            <Ellipsis size={14} />
          </button>
        </div>

        {showFilters && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, paddingLeft: 20 }}>
            <input
              value={include}
              onChange={(e) => setInclude(e.target.value)}
              placeholder="files to include (e.g. *.ts, src/**)"
              style={filterInputStyle}
            />
            <input
              value={exclude}
              onChange={(e) => setExclude(e.target.value)}
              placeholder="files to exclude (e.g. *.min.js)"
              style={filterInputStyle}
            />
          </div>
        )}
      </div>

      {/* Results */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '4px 0', fontSize: 12 }}>
        {results.map((group) => {
          const isCollapsed = !!collapsedFiles[group.file];
          const relDir = workspacePath && dirName(group.file).startsWith(workspacePath)
            ? dirName(group.file).slice(workspacePath.length + 1)
            : '';

          return (
            <div key={group.file}>
              <div
                onClick={() =>
                  setCollapsedFiles((s) => ({ ...s, [group.file]: !s[group.file] }))
                }
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 10px',
                  cursor: 'pointer',
                  color: 'var(--blaze-sidebar-text)',
                }}
              >
                {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                <FileIcon name={baseName(group.file)} />
                <span style={{ fontWeight: 500, color: 'var(--blaze-text)' }}>
                  {baseName(group.file)}
                </span>
                {relDir && (
                  <span style={{ fontSize: 11, color: 'var(--blaze-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                    {relDir}
                  </span>
                )}
                <span
                  style={{
                    marginLeft: 'auto',
                    background: 'rgba(255,255,255,0.1)',
                    color: 'var(--blaze-text)',
                    borderRadius: 9999,
                    padding: '0 6px',
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                >
                  {group.matches.length}
                </span>
              </div>

              {!isCollapsed &&
                group.matches.map((m, idx) => (
                  <div
                    key={`${group.file}:${m.line}:${idx}`}
                    onClick={async () => {
                      await openFile(group.file);
                      onJump?.(m.line, m.col);
                    }}
                    style={{
                      padding: '2px 10px 2px 32px',
                      cursor: 'pointer',
                      color: 'var(--blaze-sidebar-text)',
                      fontFamily: 'var(--blaze-font-mono)',
                      fontSize: 11.5,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {m.text.trim()}
                  </div>
                ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const iconBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  borderRadius: 4,
  color: 'var(--blaze-sidebar-text)',
  cursor: 'pointer',
  padding: 2,
  display: 'inline-flex',
  alignItems: 'center',
};

const inputBoxStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  background: 'var(--blaze-bg)',
  border: '1px solid var(--blaze-border)',
  borderRadius: 5,
  paddingRight: 4,
};

const innerInputStyle: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  background: 'transparent',
  color: 'var(--blaze-text)',
  border: 'none',
  padding: '5px 8px',
  fontSize: 12,
};

const filterInputStyle: React.CSSProperties = {
  width: '100%',
  background: 'var(--blaze-bg)',
  color: 'var(--blaze-text)',
  border: '1px solid var(--blaze-border)',
  borderRadius: 5,
  padding: '4px 8px',
  fontSize: 11.5,
};

const inlineToggleStyle = (active: boolean): React.CSSProperties => ({
  background: active ? 'rgba(255,255,255,0.14)' : 'transparent',
  color: active ? 'var(--blaze-text)' : 'var(--blaze-text-muted)',
  border: 'none',
  borderRadius: 4,
  padding: '2px 5px',
  fontSize: 11,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
});
