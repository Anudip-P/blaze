'use client';

import React, { useEffect, useState } from 'react';

interface LspStatusDetail {
  languageId: string;
  serverId?: string;
  status: 'starting' | 'ready';
}

const LANGUAGE_LABELS: Record<string, string> = {
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  cpp: 'C++',
  c: 'C',
  csharp: 'C#',
  python: 'Python',
  rust: 'Rust',
  go: 'Go',
  markdown: 'Markdown',
  json: 'JSON',
  yaml: 'YAML',
  html: 'HTML',
  css: 'CSS',
  scss: 'SCSS',
  sql: 'SQL',
  php: 'PHP',
  dart: 'Dart',
  java: 'Java',
  lua: 'Lua',
  shell: 'Shell',
  dockerfile: 'Dockerfile',
  svelte: 'Svelte',
  vue: 'Vue',
  plaintext: 'Plain Text',
};

function formatLangLabel(lang: string): string {
  return LANGUAGE_LABELS[lang] ?? lang.charAt(0).toUpperCase() + lang.slice(1);
}

export function LspStatusWidget({ language }: { language?: string }) {
  const [statusMap, setStatusMap] = useState<Record<string, LspStatusDetail>>({});

  useEffect(() => {
    const onStatus = (ev: Event) => {
      const detail = (ev as CustomEvent<LspStatusDetail | null>).detail;
      if (!detail?.languageId) return;
      setStatusMap((prev) => ({ ...prev, [detail.languageId]: detail }));
    };
    window.addEventListener('blaze:lspStatus', onStatus);
    return () => window.removeEventListener('blaze:lspStatus', onStatus);
  }, []);

  if (!language) return null;

  const label = formatLangLabel(language);
  const st = statusMap[language];

  if (st?.status === 'starting') {
    return (
      <span>
        {label} <span style={{ color: 'var(--blaze-accent)' }}>@installing</span>
      </span>
    );
  }

  if (st?.status === 'ready' && st.serverId) {
    return (
      <span>
        {label} | {st.serverId}
      </span>
    );
  }

  return <span>{label}</span>;
}
