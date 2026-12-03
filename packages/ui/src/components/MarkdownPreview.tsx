'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { dirName } from '../lib/languages';
import { rpc } from '../lib/rpc';

function resolveRelativePath(baseFilePath: string, rel: string): string {
  const clean = rel.trim().replace(/^\.\//, '').replace(/^\.\\/, '');
  if (/^([a-zA-Z]:[\\/]|\/)/.test(clean)) return clean;
  const baseDir = dirName(baseFilePath);
  const sep = baseFilePath.includes('\\') ? '\\' : '/';
  return `${baseDir}${sep}${clean.replace(/[\\/]+/g, sep)}`;
}

function MarkdownImage({ src, alt, basePath }: { src: string; alt: string; basePath?: string }) {
  const isRemoteOrData = /^(https?:|data:|blob:)/i.test(src.trim());
  const [resolvedSrc, setResolvedSrc] = useState<string>(isRemoteOrData ? src : '');

  useEffect(() => {
    if (isRemoteOrData) {
      setResolvedSrc(src);
      return;
    }
    if (!basePath) {
      setResolvedSrc(src);
      return;
    }
    let cancelled = false;
    const targetPath = resolveRelativePath(basePath, src);
    void rpc.getConnectionDetails().then(({ port, token }) => {
      if (cancelled) return;
      setResolvedSrc(
        `http://127.0.0.1:${port}/api/raw?path=${encodeURIComponent(targetPath)}&token=${encodeURIComponent(token)}`
      );
    });
    return () => {
      cancelled = true;
    };
  }, [src, basePath, isRemoteOrData]);

  if (!resolvedSrc) return null;

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      style={{
        display: 'block',
        maxWidth: '100%',
        maxHeight: 460,
        borderRadius: 6,
        margin: '8px 0',
        objectFit: 'contain',
      }}
    />
  );
}

function renderInline(text: string, basePath?: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(!\[[^\]]*\]\([^)]+\)|\*\*[^*]+\*\*|~~[^~]+~~|<u>[^<]+<\/u>|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;

  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) {
      parts.push(text.slice(last, m.index));
    }
    const token = m[0];
    if (token.startsWith('![')) {
      const imgMatch = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(token);
      if (imgMatch) {
        parts.push(<MarkdownImage key={key++} alt={imgMatch[1] ?? ''} src={imgMatch[2] ?? ''} basePath={basePath} />);
      }
    } else if (token.startsWith('**')) {
      parts.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('~~')) {
      parts.push(<del key={key++}>{token.slice(2, -2)}</del>);
    } else if (token.startsWith('<u>')) {
      parts.push(<u key={key++}>{token.slice(3, -4)}</u>);
    } else if (token.startsWith('*')) {
      parts.push(<em key={key++}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith('`')) {
      parts.push(
        <code
          key={key++}
          style={{
            background: 'var(--blaze-selection)',
            padding: '1px 5px',
            borderRadius: 4,
            fontSize: '0.9em',
            fontFamily: 'var(--blaze-font-mono)',
          }}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch) {
        parts.push(
          <a
            key={key++}
            href={linkMatch[2]}
            target="_blank"
            rel="noreferrer"
            style={{ color: '#60a5fa', textDecoration: 'underline' }}
          >
            {linkMatch[1]}
          </a>
        );
      }
    }
    last = regex.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function MarkdownPreview({ content, basePath }: { content: string; basePath?: string }) {
  const blocks = useMemo(() => {
    const lines = content.split(/\r?\n/);
    const out: React.ReactNode[] = [];
    let i = 0;
    let key = 0;

    while (i < lines.length) {
      const line = lines[i]!;

      // Fenced code block
      if (line.trim().startsWith('```')) {
        const lang = line.trim().slice(3).trim();
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i]!.trim().startsWith('```')) {
          codeLines.push(lines[i]!);
          i++;
        }
        out.push(
          <pre
            key={key++}
            style={{
              background: 'var(--blaze-tab-active)',
              border: '1px solid var(--blaze-border)',
              borderRadius: 6,
              padding: '12px 14px',
              overflowX: 'auto',
              fontFamily: 'var(--blaze-font-mono)',
              fontSize: 12.5,
              lineHeight: 1.55,
              margin: '10px 0',
            }}
          >
            {lang && (
              <div style={{ fontSize: 10, color: 'var(--blaze-text-muted)', marginBottom: 6 }}>
                {lang}
              </div>
            )}
            <code>{codeLines.join('\n')}</code>
          </pre>
        );
        i++;
        continue;
      }

      // Headings
      const hMatch = /^(#{1,6})\s+(.*)$/.exec(line);
      if (hMatch) {
        const level = hMatch[1]!.length;
        const sizes = [24, 20, 17, 15, 14, 13];
        out.push(
          <div
            key={key++}
            style={{
              fontSize: sizes[level - 1] ?? 14,
              fontWeight: 600,
              marginTop: level <= 2 ? 20 : 14,
              marginBottom: 8,
              paddingBottom: level <= 2 ? 6 : 0,
              borderBottom: level <= 2 ? '1px solid var(--blaze-border)' : 'none',
            }}
          >
            {renderInline(hMatch[2]!, basePath)}
          </div>
        );
        i++;
        continue;
      }

      // Horizontal rule
      if (/^---+$/.test(line.trim())) {
        out.push(<hr key={key++} style={{ border: 'none', borderTop: '1px solid var(--blaze-border)', margin: '16px 0' }} />);
        i++;
        continue;
      }

      // Toggle <details><summary>...</summary>...</details>
      if (line.trim() === '<details>') {
        i++;
        let summary = 'Toggle';
        const innerLines: string[] = [];
        while (i < lines.length && lines[i]!.trim() !== '</details>') {
          const cur = lines[i]!.trim();
          const sumMatch = /^<summary>([\s\S]*)<\/summary>$/i.exec(cur);
          if (sumMatch) {
            summary = sumMatch[1] ?? 'Toggle';
          } else if (cur) {
            innerLines.push(lines[i]!);
          }
          i++;
        }
        if (i < lines.length && lines[i]!.trim() === '</details>') i++;
        out.push(
          <details
            key={key++}
            style={{
              margin: '10px 0',
              padding: '8px 12px',
              borderRadius: 6,
              border: '1px solid var(--blaze-border)',
              background: 'var(--blaze-panel)',
            }}
          >
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
              {renderInline(summary, basePath)}
            </summary>
            {innerLines.length > 0 && (
              <div style={{ marginTop: 6, color: 'var(--blaze-text-muted)' }}>
                {innerLines.map((l, idx) => (
                  <div key={idx}>{renderInline(l, basePath)}</div>
                ))}
              </div>
            )}
          </details>
        );
        continue;
      }

      // GFM Table
      if (
        line.trim().startsWith('|') &&
        i + 1 < lines.length &&
        /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i + 1]!)
      ) {
        const splitRow = (rowLine: string) =>
          rowLine
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim());

        const headers = splitRow(line);
        i += 2; // skip header + separator
        const bodyRows: string[][] = [];
        while (i < lines.length && lines[i]!.trim().startsWith('|')) {
          bodyRows.push(splitRow(lines[i]!));
          i++;
        }

        out.push(
          <div key={key++} style={{ overflowX: 'auto', margin: '12px 0' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: 13,
                border: '1px solid var(--blaze-border)',
              }}
            >
              <thead>
                <tr style={{ background: 'var(--blaze-panel)' }}>
                  {headers.map((h, hIdx) => (
                    <th
                      key={hIdx}
                      style={{
                        textAlign: 'left',
                        padding: '8px 10px',
                        border: '1px solid var(--blaze-border)',
                        fontWeight: 600,
                      }}
                    >
                      {renderInline(h, basePath)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bodyRows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {headers.map((_, cIdx) => (
                      <td
                        key={cIdx}
                        style={{
                          padding: '7px 10px',
                          border: '1px solid var(--blaze-border)',
                        }}
                      >
                        {renderInline(row[cIdx] ?? '', basePath)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }

      // Blockquote (consecutive > lines)
      if (line.startsWith('>')) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i]!.startsWith('>')) {
          quoteLines.push(lines[i]!.slice(1).trim());
          i++;
        }
        out.push(
          <blockquote
            key={key++}
            style={{
              borderLeft: '3px solid var(--blaze-accent)',
              paddingLeft: 12,
              color: 'var(--blaze-text-muted)',
              margin: '8px 0',
            }}
          >
            {quoteLines.map((ql, qIdx) => (
              <div key={qIdx}>{renderInline(ql, basePath)}</div>
            ))}
          </blockquote>
        );
        continue;
      }

      // Ordered list
      if (/^\s*\d+\.\s+/.test(line)) {
        const items: React.ReactNode[] = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i]!)) {
          items.push(
            <li key={i} style={{ marginBottom: 4 }}>
              {renderInline(lines[i]!.replace(/^\s*\d+\.\s+/, ''), basePath)}
            </li>
          );
          i++;
        }
        out.push(
          <ol key={key++} style={{ paddingLeft: 22, margin: '8px 0' }}>
            {items}
          </ol>
        );
        continue;
      }

      // Unordered / Task checklist item
      if (/^\s*[-*+]\s+/.test(line)) {
        const items: React.ReactNode[] = [];
        let isChecklist = false;
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i]!)) {
          const rawItem = lines[i]!.replace(/^\s*[-*+]\s+/, '');
          const taskMatch = /^\[( |x|X)\]\s+(.*)$/.exec(rawItem);
          if (taskMatch) {
            isChecklist = true;
            const checked = taskMatch[1]!.toLowerCase() === 'x';
            items.push(
              <li
                key={i}
                style={{
                  listStyle: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 4,
                }}
              >
                <input type="checkbox" checked={checked} readOnly style={{ accentColor: 'var(--blaze-accent)' }} />
                <span style={{ textDecoration: checked ? 'line-through' : 'none', opacity: checked ? 0.65 : 1 }}>
                  {renderInline(taskMatch[2] ?? '', basePath)}
                </span>
              </li>
            );
          } else {
            items.push(
              <li key={i} style={{ marginBottom: 4 }}>
                {renderInline(rawItem, basePath)}
              </li>
            );
          }
          i++;
        }
        out.push(
          <ul key={key++} style={{ paddingLeft: isChecklist ? 4 : 22, margin: '8px 0' }}>
            {items}
          </ul>
        );
        continue;
      }

      // Blank line
      if (!line.trim()) {
        i++;
        continue;
      }

      // Paragraph
      out.push(
        <p key={key++} style={{ margin: '8px 0', lineHeight: 1.65 }}>
          {renderInline(line, basePath)}
        </p>
      );
      i++;
    }
    return out;
  }, [content, basePath]);

  return (
    <div
      style={{
        flex: 1,
        overflowY: 'auto',
        padding: '20px 32px',
        background: 'var(--blaze-bg)',
        color: 'var(--blaze-text)',
        fontSize: 14,
        userSelect: 'text',
      }}
    >
      <div style={{ maxWidth: 820, margin: '0 auto' }}>{blocks}</div>
    </div>
  );
}
