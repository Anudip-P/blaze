import fs from 'node:fs/promises';
import path from 'node:path';
import { decodeBuffer, encodeText, type DecodedFile, type LineEnding } from '../platform/encoding.ts';
import { checkCaseMismatch, type CaseMismatchInfo } from '../platform/fs-case.ts';

export interface DirEntry {
  name: string;
  path: string;
  isDir: boolean;
  isSymlink: boolean;
  size: number;
  mtimeMs: number;
}

export interface ReadFileResult {
  path: string;
  content: string;
  eol: LineEnding;
  bom: boolean;
  encoding: DecodedFile['encoding'];
  size: number;
  mtimeMs: number;
  caseMismatch: CaseMismatchInfo | null;
  isBinary: boolean;
}

function detectBinaryBuffer(buf: Uint8Array): boolean {
  const sample = buf.subarray(0, Math.min(buf.length, 8192));
  if (sample.length === 0) return false;
  let suspicious = 0;
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i]!;
    if (b === 0) return true;
    if (b < 7 || (b > 13 && b < 32)) {
      suspicious++;
    }
  }
  return suspicious / sample.length > 0.15;
}

export const DEFAULT_EXCLUDES = ['node_modules', '.git', 'dist', 'build'];

export function isExcluded(name: string, excludes: string[]): boolean {
  return excludes.some((pattern) => {
    if (pattern === name) return true;
    if (pattern.startsWith('*.')) {
      return name.endsWith(pattern.slice(1));
    }
    return false;
  });
}

export async function listDir(
  dirPath: string,
  excludes: string[] = DEFAULT_EXCLUDES
): Promise<DirEntry[]> {
  const resolved = path.resolve(dirPath);
  const dirents = await fs.readdir(resolved, { withFileTypes: true });
  const entries: DirEntry[] = [];

  for (const d of dirents) {
    if (isExcluded(d.name, excludes)) continue;
    const fullPath = path.join(resolved, d.name);
    let isDir = d.isDirectory();
    let size = 0;
    let mtimeMs = 0;
    const isSymlink = d.isSymbolicLink();

    try {
      const st = await fs.stat(fullPath);
      isDir = st.isDirectory();
      size = st.size;
      mtimeMs = st.mtimeMs;
    } catch {
      // Broken symlink or inaccessible entry
    }

    entries.push({
      name: d.name,
      path: fullPath,
      isDir,
      isSymlink,
      size,
      mtimeMs,
    });
  }

  entries.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });

  return entries;
}

export async function readFile(filePath: string, forceText = false): Promise<ReadFileResult> {
  const resolved = path.resolve(filePath);
  const [caseMismatch, buf, st] = await Promise.all([
    checkCaseMismatch(resolved),
    fs.readFile(resolved),
    fs.stat(resolved),
  ]);
  const isBinary = detectBinaryBuffer(buf);
  const decoded = decodeBuffer(buf);

  return {
    path: resolved,
    content: isBinary && !forceText ? '' : decoded.text,
    eol: decoded.eol,
    bom: decoded.bom,
    encoding: decoded.encoding,
    size: st.size,
    mtimeMs: st.mtimeMs,
    caseMismatch,
    isBinary,
  };
}

export async function writeFile(
  filePath: string,
  content: string,
  opts: { eol?: LineEnding; bom?: boolean; encoding?: DecodedFile['encoding'] } = {}
): Promise<{ path: string; size: number; mtimeMs: number }> {
  const resolved = path.resolve(filePath);
  await fs.mkdir(path.dirname(resolved), { recursive: true });
  const eol = opts.eol ?? (process.platform === 'win32' ? 'CRLF' : 'LF');
  const bom = opts.bom ?? false;
  const encoded = encodeText(content, { eol, bom, encoding: opts.encoding });
  await fs.writeFile(resolved, encoded);
  const st = await fs.stat(resolved);
  return { path: resolved, size: st.size, mtimeMs: st.mtimeMs };
}

export async function writeBinaryFile(
  filePath: string,
  base64Content: string
): Promise<{ path: string; size: number; mtimeMs: number }> {
  const resolved = path.resolve(filePath);
  await fs.mkdir(path.dirname(resolved), { recursive: true });
  const buf = Buffer.from(base64Content, 'base64');
  await fs.writeFile(resolved, buf);
  const st = await fs.stat(resolved);
  return { path: resolved, size: st.size, mtimeMs: st.mtimeMs };
}

export async function createFile(filePath: string, content = ''): Promise<{ path: string }> {
  const resolved = path.resolve(filePath);
  await fs.mkdir(path.dirname(resolved), { recursive: true });
  await fs.writeFile(resolved, content, { flag: 'wx' });
  return { path: resolved };
}

export async function createDir(dirPath: string): Promise<{ path: string }> {
  const resolved = path.resolve(dirPath);
  await fs.mkdir(resolved, { recursive: true });
  return { path: resolved };
}

export async function renamePath(oldPath: string, newPath: string): Promise<{ path: string }> {
  const src = path.resolve(oldPath);
  const dst = path.resolve(newPath);
  if (src === dst) return { path: dst };

  const srcStat = await fs.lstat(src);
  if (srcStat.isDirectory()) {
    const rel = path.relative(src, dst);
    if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) {
      throw new Error('Cannot move a folder into itself');
    }
  }

  try {
    const dstStat = await fs.lstat(dst);
    if (dstStat.ino !== srcStat.ino || dstStat.dev !== srcStat.dev) {
      throw new Error(`Destination already exists: ${path.basename(dst)}`);
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
  }

  await fs.mkdir(path.dirname(dst), { recursive: true });
  await fs.rename(src, dst);
  return { path: dst };
}

export async function duplicatePath(srcPath: string): Promise<{ path: string }> {
  const resolved = path.resolve(srcPath);
  return copyPath(resolved, path.dirname(resolved));
}

export async function copyPath(srcPath: string, targetDir: string): Promise<{ path: string }> {
  const resolved = path.resolve(srcPath);
  const dstDir = path.resolve(targetDir);
  const st = await fs.lstat(resolved);
  if (st.isDirectory()) {
    const rel = path.relative(resolved, dstDir);
    if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) {
      throw new Error('Cannot copy a folder into itself');
    }
  }

  const ext = st.isDirectory() ? '' : path.extname(resolved);
  const base = path.basename(resolved, ext);

  let candidate = path.join(dstDir, `${base}${ext}`);
  let idx = 0;
  while (true) {
    try {
      await fs.access(candidate);
      idx += 1;
      candidate = path.join(dstDir, idx === 1 ? `${base} copy${ext}` : `${base} copy ${idx}${ext}`);
    } catch {
      break;
    }
  }

  await fs.cp(resolved, candidate, { recursive: true });
  return { path: candidate };
}

export async function deletePath(targetPath: string): Promise<{ deleted: string }> {
  const resolved = path.resolve(targetPath);
  await fs.rm(resolved, { recursive: true, force: true });
  return { deleted: resolved };
}
