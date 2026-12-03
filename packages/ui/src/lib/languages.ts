export function detectLanguage(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower === 'dockerfile') return 'dockerfile';
  if (lower === 'makefile') return 'makefile';

  const idx = lower.lastIndexOf('.');
  if (idx === -1) return 'plaintext';
  const ext = lower.slice(idx + 1);

  switch (ext) {
    case 'ts':
    case 'mts':
    case 'cts':
      return 'typescript';
    case 'tsx':
      return 'typescript';
    case 'js':
    case 'mjs':
    case 'cjs':
      return 'javascript';
    case 'jsx':
      return 'javascript';
    case 'json':
    case 'jsonc':
    case 'canvas':
    case 'kanban':
    case 'document':
    case 'erd':
    case 'api':
      return 'json';
    case 'blazerunner':
      return 'blazerunner';
    case 'py':
      return 'python';
    case 'rs':
      return 'rust';
    case 'go':
      return 'go';
    case 'c':
    case 'h':
      return 'c';
    case 'cpp':
    case 'cc':
    case 'cxx':
    case 'hpp':
      return 'cpp';
    case 'html':
    case 'htm':
      return 'html';
    case 'css':
      return 'css';
    case 'scss':
      return 'scss';
    case 'md':
    case 'mdx':
      return 'markdown';
    case 'yaml':
    case 'yml':
      return 'yaml';
    case 'java':
      return 'java';
    case 'lua':
      return 'lua';
    case 'cs':
      return 'csharp';
    case 'sh':
    case 'bash':
    case 'zsh':
      return 'shell';
    case 'ps1':
      return 'powershell';
    case 'dart':
      return 'dart';
    case 'sql':
      return 'sql';
    case 'xml':
    case 'svg':
      return 'xml';
    case 'toml':
      return 'ini';
    case 'php':
      return 'php';
    case 'svelte':
      return 'svelte';
    case 'vue':
      return 'vue';
    default:
      return 'plaintext';
  }
}

export function getFileBadge(fileName: string): { label: string; color: string } {
  const lower = fileName.toLowerCase();
  const ext = lower.includes('.') ? lower.split('.').pop() ?? '' : lower;
  switch (ext) {
    case 'ts':
      return { label: 'TS', color: '#3178c6' };
    case 'tsx':
      return { label: 'TX', color: '#38bdf8' };
    case 'js':
    case 'mjs':
    case 'cjs':
      return { label: 'JS', color: '#f7df1e' };
    case 'jsx':
      return { label: 'JX', color: '#61dafb' };
    case 'json':
    case 'jsonc':
      return { label: '{}', color: '#eab308' };
    case 'py':
      return { label: 'PY', color: '#3b82f6' };
    case 'rs':
      return { label: 'RS', color: '#f97316' };
    case 'go':
      return { label: 'GO', color: '#06b6d4' };
    case 'dart':
      return { label: 'DA', color: '#00b4ab' };
    case 'cpp':
    case 'hpp':
      return { label: 'C+', color: '#60a5fa' };
    case 'c':
    case 'h':
      return { label: 'C', color: '#60a5fa' };
    case 'md':
      return { label: 'MD', color: '#94a3b8' };
    case 'css':
    case 'scss':
      return { label: '#', color: '#a855f7' };
    case 'html':
      return { label: '<>', color: '#ef4444' };
    case 'api':
      return { label: 'AP', color: '#f59e0b' };
    case 'blazerunner':
      return { label: 'RN', color: '#22c55e' };
    default:
      return { label: '•', color: '#64748b' };
  }
}

export function joinPath(base: string, name: string): string {
  const sep = base.includes('\\') ? '\\' : '/';
  return base.endsWith(sep) ? `${base}${name}` : `${base}${sep}${name}`;
}

export function baseName(p: string): string {
  const parts = p.split(/[/\\]/);
  return parts[parts.length - 1] || p;
}

export function dirName(p: string): string {
  const idx = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
  if (idx <= 0) return p;
  return p.slice(0, idx);
}
