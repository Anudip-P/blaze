import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

interface PtyProcess {
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(): void;
  onData(callback: (data: string) => void): unknown;
  onExit(callback: (event: { exitCode: number; signal?: number }) => void): unknown;
}

interface PtyModule {
  spawn(file: string, args: string[], options: {
    name: string;
    cols: number;
    rows: number;
    cwd: string;
    env: Record<string, string>;
  }): PtyProcess;
}

interface Session {
  process: PtyProcess;
  cwd: string;
}

function resolveExecutable(name: string, env: NodeJS.ProcessEnv): string | null {
  const pathValue = env.PATH || env.Path || '';
  const pathDirs = pathValue.split(path.delimiter).filter(Boolean);
  const extensions = process.platform === 'win32'
    ? (env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';')
    : [''];
  const names = process.platform === 'win32' && !path.extname(name)
    ? extensions.map((ext) => `${name}${ext}`)
    : [name];
  const candidates = path.isAbsolute(name) ? names.map((n) => path.join(path.dirname(name), n)) :
    pathDirs.flatMap((dir) => names.map((n) => path.join(dir, n)));

  for (const candidate of candidates) {
    try {
      fs.accessSync(candidate, process.platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK);
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      // Keep checking PATH candidates.
    }
  }
  return null;
}

function detectShell(env: NodeJS.ProcessEnv): { bin: string; args: string[]; name: string } {
  if (process.platform === 'win32') {
    const pwsh = resolveExecutable('pwsh.exe', env) || resolveExecutable('powershell.exe', env);
    if (pwsh) {
      return {
        bin: pwsh,
        args: ['-NoLogo', '-NoExit'],
        name: pwsh.toLowerCase().includes('pwsh') ? 'PowerShell' : 'Windows PowerShell',
      };
    }
    return { bin: env.COMSPEC || 'cmd.exe', args: [], name: 'Command Prompt' };
  }

  const resolved = env.SHELL ? resolveExecutable(env.SHELL, env) : null;
  if (resolved) {
    return {
      bin: resolved,
      args: ['-l', '-i'],
      name: path.basename(resolved),
    };
  }
  for (const candidate of ['zsh', 'bash', 'sh']) {
    const bin = resolveExecutable(candidate, env);
    if (bin) return { bin, args: ['-l', '-i'], name: candidate };
  }
  return { bin: '/bin/sh', args: ['-i'], name: 'sh' };
}

function ensureSpawnHelperExecutable(baseDir: string): void {
  if (process.platform === 'win32') return;
  const helper = path.join(
    baseDir,
    'node_modules',
    '@lydell',
    `node-pty-${process.platform}-${process.arch}`,
    'prebuilds',
    `${process.platform}-${process.arch}`,
    'spawn-helper'
  );
  try {
    if (fs.existsSync(helper)) fs.chmodSync(helper, 0o755);
  } catch {
    // Ignore permission errors; packaged helpers are prepared during release builds.
  }
}

function loadPty(baseDir: string): PtyModule {
  ensureSpawnHelperExecutable(baseDir);
  const requireFromCore = createRequire(path.join(baseDir, 'package.json'));
  try {
    return requireFromCore('@lydell/node-pty') as PtyModule;
  } catch {
    const platformEntry = path.join(
      baseDir,
      'node_modules',
      '@lydell',
      `node-pty-${process.platform}-${process.arch}`,
      'lib',
      'index.js'
    );
    return requireFromCore(platformEntry) as PtyModule;
  }
}

export class DesktopTerminalManager {
  private sessions = new Map<string, Session>();
  private pty: PtyModule;

  constructor(
    private emit: (event: { event: string; data: unknown }) => void,
    coreResourceDir: string
  ) {
    if (process.platform === 'linux') process.env.UV_USE_IO_URING ??= '0';
    this.pty = loadPty(coreResourceDir);
  }

  create(opts: { cwd?: string; cols?: number; rows?: number } = {}): {
    id: string;
    cwd: string;
    shellName: string;
  } {
    const id = crypto.randomUUID();
    const env: Record<string, string> = { ...process.env as Record<string, string> };
    env.TERM = 'xterm-256color';
    env.COLORTERM = 'truecolor';
    if (process.platform === 'darwin') {
      const currentPath = env.PATH || '/usr/bin:/bin:/usr/sbin:/sbin';
      const extra = ['/opt/homebrew/bin', '/usr/local/bin'].filter((dir) => !currentPath.includes(dir));
      if (extra.length) env.PATH = `${extra.join(path.delimiter)}${path.delimiter}${currentPath}`;
    }

    const requestedCwd = opts.cwd ? path.resolve(opts.cwd) : os.homedir();
    let cwd = os.homedir();
    try {
      if (fs.statSync(requestedCwd).isDirectory()) cwd = requestedCwd;
    } catch {
      // A stale terminal directory should fall back to the home directory.
    }

    const shell = detectShell(env);
    const child = this.pty.spawn(shell.bin, shell.args, {
      name: 'xterm-256color',
      cols: opts.cols && opts.cols > 0 ? opts.cols : 80,
      rows: opts.rows && opts.rows > 0 ? opts.rows : 24,
      cwd,
      env,
    });

    child.onData((data) => this.emit({ event: 'data', data: { id, data } }));
    child.onExit(({ exitCode, signal }) => {
      this.sessions.delete(id);
      this.emit({
        event: 'exit',
        data: { id, exitCode: signal ? 128 + signal : exitCode, signal },
      });
    });
    this.sessions.set(id, { process: child, cwd });
    return { id, cwd, shellName: shell.name };
  }

  write(id: string, data: string): void {
    this.sessions.get(id)?.process.write(data);
  }

  resize(id: string, cols: number, rows: number): void {
    if (cols > 0 && rows > 0) this.sessions.get(id)?.process.resize(cols, rows);
  }

  kill(id: string): void {
    const session = this.sessions.get(id);
    if (!session) return;
    session.process.kill();
    this.sessions.delete(id);
  }

  killAll(): void {
    for (const id of Array.from(this.sessions.keys())) this.kill(id);
  }
}
