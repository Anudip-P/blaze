import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { resolveBin } from '../platform/bin.ts';
import { DEFAULT_EXCLUDES, isExcluded } from '../fs/service.ts';

export interface SearchMatch {
  line: number;
  col: number;
  text: string;
  matchText: string;
}

export interface FileSearchResult {
  file: string;
  matches: SearchMatch[];
}

export interface GrepOptions {
  root: string;
  pattern: string;
  isRegex?: boolean;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  include?: string;
  exclude?: string;
  respectGitignore?: boolean;
  maxResults?: number;
}

export interface ReplacePreviewItem {
  file: string;
  count: number;
}

export function findRipgrepBin(): string | null {
  const extraDirs: string[] = [];
  const resPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath || process.env.BLAZE_RESOURCES_PATH;
  if (resPath) {
    extraDirs.push(path.join(resPath, 'bin'));
  }
  return resolveBin('rg', extraDirs);
}

export async function listWorkspaceFiles(
  root: string,
  excludes: string[] = DEFAULT_EXCLUDES,
  respectGitignore = true
): Promise<string[]> {
  const resolved = path.resolve(root);
  const rg = findRipgrepBin();

  if (rg) {
    const args = ['--files', '--color', 'never'];
    if (!respectGitignore) args.push('--no-ignore');
    for (const ex of excludes) {
      args.push('--glob', `!${ex}`);
    }
    return new Promise((resolve) => {
      const child = spawn(rg, args, { cwd: resolved, windowsHide: true });
      const files: string[] = [];
      const rl = readline.createInterface({ input: child.stdout });
      rl.on('line', (line) => {
        if (line) files.push(path.join(resolved, line));
      });
      child.on('close', () => resolve(files));
      child.on('error', () => resolve([]));
    });
  }

  // Fallback recursive walk when rg is not installed
  const files: string[] = [];
  async function walk(dir: string) {
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const e of entries) {
        if (isExcluded(e.name, excludes)) continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          await walk(full);
        } else if (e.isFile()) {
          files.push(full);
        }
      }
    } catch {
      // Ignore unreadable dirs
    }
  }
  await walk(resolved);
  return files;
}

export async function grepWorkspace(opts: GrepOptions): Promise<FileSearchResult[]> {
  if (!opts.pattern) return [];
  const resolved = path.resolve(opts.root);
  const rg = findRipgrepBin();
  const maxResults = opts.maxResults ?? 500;

  if (rg) {
    const args = ['--json', '--line-number', '--column'];
    if (!opts.isRegex) args.push('--fixed-strings');
    if (opts.caseSensitive) args.push('--case-sensitive');
    else args.push('--ignore-case');
    if (opts.wholeWord) args.push('--word-regexp');
    if (opts.respectGitignore === false) args.push('--no-ignore');
    if (opts.include) {
      for (const g of opts.include.split(',').map((s) => s.trim()).filter(Boolean)) {
        args.push('--glob', g);
      }
    }
    if (opts.exclude) {
      for (const g of opts.exclude.split(',').map((s) => s.trim()).filter(Boolean)) {
        args.push('--glob', `!${g}`);
      }
    }
    args.push('--', opts.pattern, resolved);

    return new Promise((resolve) => {
      const child = spawn(rg, args, { cwd: resolved, windowsHide: true });
      const byFile = new Map<string, SearchMatch[]>();
      let total = 0;

      const rl = readline.createInterface({ input: child.stdout });
      rl.on('line', (line) => {
        if (total >= maxResults) return;
        try {
          const msg = JSON.parse(line) as {
            type: string;
            data?: {
              path?: { text?: string };
              lines?: { text?: string };
              line_number?: number;
              submatches?: { match?: { text?: string }; start?: number }[];
            };
          };
          if (msg.type === 'match' && msg.data?.path?.text) {
            const file = path.resolve(resolved, msg.data.path.text);
            const list = byFile.get(file) ?? [];
            const firstSub = msg.data.submatches?.[0];
            list.push({
              line: msg.data.line_number ?? 1,
              col: (firstSub?.start ?? 0) + 1,
              text: (msg.data.lines?.text ?? '').replace(/\r?\n$/, ''),
              matchText: firstSub?.match?.text ?? opts.pattern,
            });
            byFile.set(file, list);
            total += 1;
          }
        } catch {
          // Ignore non-JSON lines
        }
      });

      child.on('close', () => {
        resolve(Array.from(byFile.entries()).map(([file, matches]) => ({ file, matches })));
      });
      child.on('error', () => resolve([]));
    });
  }

  // Fallback JS search when rg is unavailable
  const files = await listWorkspaceFiles(resolved, DEFAULT_EXCLUDES, opts.respectGitignore ?? true);
  const flags = opts.caseSensitive ? 'g' : 'gi';
  const escaped = opts.isRegex ? opts.pattern : opts.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const source = opts.wholeWord ? `\\b${escaped}\\b` : escaped;
  const regex = new RegExp(source, flags);

  const results: FileSearchResult[] = [];
  let total = 0;

  for (const file of files) {
    if (total >= maxResults) break;
    try {
      const content = await fs.readFile(file, 'utf8');
      const lines = content.split(/\r?\n/);
      const matches: SearchMatch[] = [];
      for (let i = 0; i < lines.length; i++) {
        const lineText = lines[i]!;
        regex.lastIndex = 0;
        const m = regex.exec(lineText);
        if (m) {
          matches.push({
            line: i + 1,
            col: m.index + 1,
            text: lineText,
            matchText: m[0],
          });
          total += 1;
          if (total >= maxResults) break;
        }
      }
      if (matches.length > 0) results.push({ file, matches });
    } catch {
      // Skip binary/unreadable files
    }
  }
  return results;
}

export async function replaceInWorkspace(
  opts: GrepOptions & { replacement: string; dryRun?: boolean }
): Promise<ReplacePreviewItem[]> {
  const matches = await grepWorkspace(opts);
  const flags = opts.caseSensitive ? 'g' : 'gi';
  const escaped = opts.isRegex ? opts.pattern : opts.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const source = opts.wholeWord ? `\\b${escaped}\\b` : escaped;
  const regex = new RegExp(source, flags);

  const preview: ReplacePreviewItem[] = [];
  for (const item of matches) {
    try {
      const content = await fs.readFile(item.file, 'utf8');
      let count = 0;
      const nextContent = content.replace(regex, (m) => {
        count += 1;
        return opts.isRegex ? m.replace(new RegExp(source, opts.caseSensitive ? '' : 'i'), opts.replacement) : opts.replacement;
      });
      if (count > 0) {
        preview.push({ file: item.file, count });
        if (!opts.dryRun) {
          await fs.writeFile(item.file, nextContent, 'utf8');
        }
      }
    } catch {
      // Ignore unreadable files
    }
  }
  return preview;
}
