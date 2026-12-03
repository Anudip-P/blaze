import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import type * as ptyTypes from '@lydell/node-pty';
import { detectShell } from '../platform/shell.ts';
import type { RpcEvent } from '../protocol.ts';

function ensureSpawnHelperExecutable(baseDir: string): void {
  if (process.platform === 'win32') return;
  const candidates = [
    path.join(baseDir, 'node_modules', '@lydell', `node-pty-${process.platform}-${process.arch}`, 'prebuilds', `${process.platform}-${process.arch}`, 'spawn-helper'),
    path.join(baseDir, 'node_modules', '@lydell', 'node-pty', 'prebuilds', `${process.platform}-${process.arch}`, 'spawn-helper'),
  ];
  for (const helper of candidates) {
    try {
      if (fs.existsSync(helper)) {
        fs.chmodSync(helper, 0o755);
      }
    } catch {
      // Ignore if read-only
    }
  }
}

function loadNodePty(): typeof ptyTypes {
  try {
    return createRequire(import.meta.url)('@lydell/node-pty') as typeof ptyTypes;
  } catch {
    const exeDir = path.dirname(process.execPath);
    ensureSpawnHelperExecutable(exeDir);
    const exeRequire = createRequire(path.join(exeDir, 'package.json'));
    const candidates = [
      path.join(exeDir, 'node_modules', '@lydell', 'node-pty', 'index.js'),
      path.join(exeDir, 'node_modules', '@lydell', 'node-pty', 'lib', 'index.js'),
      path.join(exeDir, 'node_modules', '@lydell', `node-pty-${process.platform}-${process.arch}`, 'index.js'),
      path.join(exeDir, 'node_modules', '@lydell', `node-pty-${process.platform}-${process.arch}`, 'lib', 'index.js'),
      '@lydell/node-pty',
    ];
    let lastErr: unknown;
    for (const candidate of candidates) {
      try {
        return exeRequire(candidate) as typeof ptyTypes;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr;
  }
}

const pty = loadNodePty();

export interface TermSession {
  id: string;
  ptyProcess: ptyTypes.IPty;
  cwd: string;
  shellName: string;
}

export class TerminalManager {
  private sessions = new Map<string, TermSession>();

  constructor(private emit: (ev: RpcEvent) => void) {}

  create(opts: { cwd?: string; cols?: number; rows?: number; profile?: string } = {}): {
    id: string;
    cwd: string;
    shellName: string;
  } {
    const id = crypto.randomUUID();
    const shell = detectShell();
    const resolvedCwd = opts.cwd ? path.resolve(opts.cwd) : process.cwd();
    const cwd = fs.existsSync(resolvedCwd) ? resolvedCwd : os.homedir();
    const cols = opts.cols && opts.cols > 0 ? opts.cols : 80;
    const rows = opts.rows && opts.rows > 0 ? opts.rows : 24;

    const env: Record<string, string> = {
      ...(process.env as Record<string, string>),
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
    };
    if (process.platform === 'darwin') {
      const currentPath = env.PATH || '/usr/bin:/bin:/usr/sbin:/sbin';
      const extra = ['/opt/homebrew/bin', '/usr/local/bin'].filter((p) => !currentPath.includes(p));
      if (extra.length > 0) {
        env.PATH = `${extra.join(':')}:${currentPath}`;
      }
    }

    const ptyProcess = pty.spawn(shell.bin, shell.args, {
      name: 'xterm-256color',
      cols,
      rows,
      cwd,
      env,
    });

    ptyProcess.onData((data) => {
      this.emit({ channel: 'term', event: 'data', data: { id, data } });
    });

    ptyProcess.onExit(({ exitCode }) => {
      this.sessions.delete(id);
      this.emit({ channel: 'term', event: 'exit', data: { id, exitCode } });
    });

    this.sessions.set(id, { id, ptyProcess, cwd, shellName: shell.name });
    return { id, cwd, shellName: shell.name };
  }

  write(id: string, data: string): void {
    this.sessions.get(id)?.ptyProcess.write(data);
  }

  resize(id: string, cols: number, rows: number): void {
    if (cols > 0 && rows > 0) {
      this.sessions.get(id)?.ptyProcess.resize(cols, rows);
    }
  }

  kill(id: string): void {
    const session = this.sessions.get(id);
    if (session) {
      session.ptyProcess.kill();
      this.sessions.delete(id);
    }
  }

  killAll(): void {
    for (const id of Array.from(this.sessions.keys())) {
      this.kill(id);
    }
  }
}
