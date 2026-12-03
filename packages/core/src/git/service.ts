import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveBin } from '../platform/bin.ts';

export interface GitFileStatus {
  path: string;
  relPath: string;
  code: string;
  staged: boolean;
}

export interface GitStatusResult {
  isRepo: boolean;
  branch: string;
  dirtyCount: number;
  entries: GitFileStatus[];
}

export interface GitCommitEntry {
  hash: string;
  author: string;
  date: string;
  message: string;
}

function runGit(cwd: string, args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const gitBin = resolveBin('git') ?? 'git';
  return new Promise((resolve, reject) => {
    const child = spawn(gitBin, args, { cwd, windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d: Buffer) => {
      stderr += d.toString('utf8');
    });
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
    child.on('error', reject);
  });
}

export async function getStatus(root: string): Promise<GitStatusResult> {
  const res = await runGit(root, ['status', '--porcelain=v1', '-b']);
  if (res.code !== 0) {
    return { isRepo: false, branch: '', dirtyCount: 0, entries: [] };
  }

  const lines = res.stdout.split(/\r?\n/).filter(Boolean);
  let branch = 'HEAD';
  const entries: GitFileStatus[] = [];

  for (const line of lines) {
    if (line.startsWith('## ')) {
      const b = line.slice(3).split('...')[0]?.trim() || 'HEAD';
      branch = b.replace(/^No commits yet on /, '');
      continue;
    }
    const x = line[0] ?? ' ';
    const y = line[1] ?? ' ';
    const relPath = line.slice(3).trim();
    const fullPath = path.resolve(root, relPath);
    if (x !== ' ' && x !== '?') {
      entries.push({ path: fullPath, relPath, code: x, staged: true });
    }
    if (y !== ' ' || x === '?') {
      entries.push({ path: fullPath, relPath, code: x === '?' ? 'U' : y, staged: false });
    }
  }

  return {
    isRepo: true,
    branch,
    dirtyCount: entries.length,
    entries,
  };
}

export async function listBranches(root: string): Promise<{ current: string; branches: string[] }> {
  const res = await runGit(root, ['branch', '--format=%(HEAD)%09%(refname:short)']);
  if (res.code !== 0) return { current: '', branches: [] };
  let current = '';
  const branches: string[] = [];
  for (const line of res.stdout.split(/\r?\n/).filter(Boolean)) {
    const [head, name] = line.split('\t');
    if (name) {
      branches.push(name);
      if (head === '*') current = name;
    }
  }
  return { current, branches };
}

export async function checkout(root: string, branch: string): Promise<void> {
  const res = await runGit(root, ['checkout', branch]);
  if (res.code !== 0) throw new Error(res.stderr || 'git checkout failed');
}

export async function stage(root: string, filePath: string): Promise<void> {
  const rel = path.relative(root, filePath);
  const res = await runGit(root, ['add', '--', rel]);
  if (res.code !== 0) throw new Error(res.stderr || 'git add failed');
}

export async function unstage(root: string, filePath: string): Promise<void> {
  const rel = path.relative(root, filePath);
  const res = await runGit(root, ['reset', 'HEAD', '--', rel]);
  if (res.code !== 0) throw new Error(res.stderr || 'git reset failed');
}

export async function commit(root: string, message: string): Promise<string> {
  const res = await runGit(root, ['commit', '-m', message]);
  if (res.code !== 0) throw new Error(res.stderr || 'git commit failed');
  return res.stdout;
}

export async function pull(root: string): Promise<string> {
  const res = await runGit(root, ['pull']);
  if (res.code !== 0) throw new Error(res.stderr || 'git pull failed');
  return res.stdout;
}

export async function push(root: string): Promise<string> {
  const res = await runGit(root, ['push']);
  if (res.code !== 0) throw new Error(res.stderr || 'git push failed');
  return res.stdout;
}

export async function fileHistory(root: string, filePath: string): Promise<GitCommitEntry[]> {
  const rel = path.relative(root, filePath);
  const res = await runGit(root, [
    'log',
    '--follow',
    '--format=%H%x09%an%x09%ad%x09%s',
    '--date=short',
    '-n',
    '50',
    '--',
    rel,
  ]);
  if (res.code !== 0) return [];
  return res.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [hash = '', author = '', date = '', message = ''] = line.split('\t');
      return { hash, author, date, message };
    });
}

export async function diffCommit(
  root: string,
  hash: string,
  filePath: string
): Promise<{ original: string; modified: string }> {
  const rel = path.relative(root, filePath).replace(/\\/g, '/');
  const [parentRes, currRes] = await Promise.all([
    runGit(root, ['show', `${hash}^:${rel}`]),
    runGit(root, ['show', `${hash}:${rel}`]),
  ]);
  return {
    original: parentRes.code === 0 ? parentRes.stdout : '',
    modified: currRes.code === 0 ? currRes.stdout : '',
  };
}

export async function diffWorkingTree(
  root: string,
  filePath: string
): Promise<{ original: string; modified: string }> {
  const rel = path.relative(root, filePath).replace(/\\/g, '/');
  const [headRes, working] = await Promise.all([
    runGit(root, ['show', `HEAD:${rel}`]),
    fs.readFile(filePath, 'utf8').catch(() => ''),
  ]);
  return {
    original: headRes.code === 0 ? headRes.stdout : '',
    modified: working,
  };
}
