import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { resolveBin } from '../platform/bin.ts';
import { getPaths, toFileUri } from '../platform/paths.ts';
import type { RpcEvent } from '../protocol.ts';
import { LSP_REGISTRY, type LspServerDef } from './registry.ts';
import type { BlazeConfig } from '../config/schema.ts';

interface RunningServer {
  def: LspServerDef;
  proc: ChildProcess;
  logs: string[];
  nextId: number;
  pending: Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>;
  buffer: Buffer;
  initPromise: Promise<boolean>;
}

export class LspManager {
  private running = new Map<string, RunningServer>();
  private installing = new Map<string, Promise<{ id: string; installed: boolean; binaryPath: string | null }>>();

  constructor(private workspaceRoot: string, private emit: (ev: RpcEvent) => void) {}

  setWorkspace(root: string): void {
    if (path.resolve(root) !== this.workspaceRoot) this.stopAll();
    this.workspaceRoot = path.resolve(root);
  }

  private getInstallDir(def: LspServerDef): string {
    return path.join(getPaths().lspDir, def.id, def.version);
  }

  private async findLocalBinary(def: LspServerDef): Promise<string | null> {
    const installDir = this.getInstallDir(def);
    const candidateDirs = [installDir, path.join(installDir, 'node_modules', '.bin'), path.join(installDir, 'bin')];
    try {
      const entries = await fs.readdir(installDir, { withFileTypes: true });
      for (const ent of entries) {
        if (ent.isDirectory() && ent.name !== 'node_modules') {
          const sub = path.join(installDir, ent.name);
          candidateDirs.push(sub, path.join(sub, 'bin'));
        }
      }
    } catch {
      // installDir may not exist yet
    }
    return resolveBin(def.install.bin, candidateDirs, process.platform, {
      PATH: '',
      Path: '',
      PATHEXT: process.env.PATHEXT,
    });
  }

  private getExtraBinDirs(): string[] {
    const home = os.homedir();
    if (process.platform === 'win32') return [path.join(home, 'go', 'bin')];
    return [
      path.join(home, '.bun', 'bin'),
      '/opt/homebrew/bin',
      '/usr/local/bin',
      path.join(home, '.cargo', 'bin'),
      path.join(home, 'go', 'bin'),
    ];
  }

  private getAugmentedEnv(): NodeJS.ProcessEnv {
    if (process.platform === 'win32') return process.env;
    const current = process.env.PATH || '/usr/bin:/bin:/usr/sbin:/sbin';
    const extra = this.getExtraBinDirs().filter((d) => !current.includes(d));
    return {
      ...process.env,
      PATH: extra.length > 0 ? `${extra.join(':')}:${current}` : current,
    };
  }

  private async findServerBinary(def: LspServerDef): Promise<string | null> {
    const local = await this.findLocalBinary(def);
    if (local) return local;
    return resolveBin(def.install.bin, this.getExtraBinDirs(), process.platform, this.getAugmentedEnv());
  }

  async listServers() {
    const out = [];
    for (const def of LSP_REGISTRY) {
      const localBin = await this.findLocalBinary(def);
      const bin = localBin ?? (await this.findServerBinary(def));
      out.push({
        id: def.id,
        name: def.name,
        languages: def.languages,
        version: def.version,
        installed: Boolean(bin),
        installedLocally: Boolean(localBin),
        binaryPath: bin,
        running: this.running.has(def.id),
      });
    }
    return out;
  }

  async installServer(id: string): Promise<{ id: string; installed: boolean; binaryPath: string | null }> {
    const existing = this.installing.get(id);
    if (existing) return existing;

    const promise = this.doInstallServer(id).finally(() => {
      this.installing.delete(id);
    });
    this.installing.set(id, promise);
    return promise;
  }

  private async doInstallServer(id: string): Promise<{ id: string; installed: boolean; binaryPath: string | null }> {
    const def = LSP_REGISTRY.find((s) => s.id === id);
    if (!def) throw new Error(`Unknown LSP server: ${id}`);

    const installDir = this.getInstallDir(def);
    await fs.mkdir(installDir, { recursive: true });

    if (def.install.type === 'system') {
      throw new Error(def.install.hint);
    } else if (def.install.type === 'go') {
      const env = this.getAugmentedEnv();
      const pkg = def.install.pkg;
      const goBin = resolveBin('go', this.getExtraBinDirs(), process.platform, env);
      if (!goBin) throw new Error('Go was not found in PATH; install Go to install gopls.');
      await new Promise<void>((resolve, reject) => {
        const child = spawn(goBin, ['install', pkg], {
          env,
          windowsHide: true,
          shell: process.platform === 'win32' && /\.(cmd|bat)$/i.test(goBin),
        });
        child.on('close', (code) => {
          if (code === 0) resolve();
          else reject(new Error(`Failed to install ${def.id} (exit ${code})`));
        });
        child.on('error', reject);
      });
    } else if (def.install.type === 'npm') {
      const env = this.getAugmentedEnv();
      const extraDirs = this.getExtraBinDirs();
      const bunBin = resolveBin('bun', extraDirs, process.platform, env);
      const npmBin = resolveBin('npm', extraDirs, process.platform, env);
      const pmBin = bunBin ?? npmBin;
      if (!pmBin) {
        throw new Error('Neither bun nor npm was found in PATH to install LSP server');
      }
      const pkgs = def.install.pkg.split(/\s+/).filter(Boolean);
      const args = bunBin ? ['add', ...pkgs] : ['install', '--no-save', ...pkgs];
      await new Promise<void>((resolve, reject) => {
        const child = spawn(pmBin, args, {
          cwd: installDir,
          env,
          windowsHide: true,
          shell: process.platform === 'win32' && /\.(cmd|bat)$/i.test(pmBin),
        });
        child.on('close', (code) => {
          if (code === 0) resolve();
          else reject(new Error(`Failed to install ${def.id} (exit ${code})`));
        });
        child.on('error', reject);
      });
    } else {
      const rawPattern = def.install.assetPatterns[process.platform];
      const arch = process.arch === 'arm64' ? 'aarch64' : process.arch === 'x64' ? 'x86_64' : process.arch;
      const pattern = rawPattern?.replaceAll('{arch}', arch);
      if (!pattern) {
        throw new Error(`No release asset pattern configured for ${def.id} on ${process.platform}`);
      }
      const headers = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Blaze-Editor',
      };
      let releaseRes =
        def.version !== 'latest'
          ? await fetch(`https://api.github.com/repos/${def.install.repo}/releases/tags/${encodeURIComponent(def.version)}`, { headers })
          : await fetch(`https://api.github.com/repos/${def.install.repo}/releases/latest`, { headers });

      if (!releaseRes.ok && def.version !== 'latest') {
        releaseRes = await fetch(`https://api.github.com/repos/${def.install.repo}/releases/latest`, { headers });
      }
      if (!releaseRes.ok) {
        throw new Error(`Failed to fetch GitHub release for ${def.id} (HTTP ${releaseRes.status})`);
      }

      const releaseData = (await releaseRes.json()) as {
        assets?: Array<{ name: string; browser_download_url: string }>;
      };
      const regex = new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i');
      const asset = releaseData.assets?.find((a) => regex.test(a.name));
      if (!asset) {
        throw new Error(`No matching asset (${pattern}) found for ${def.id}`);
      }

      const dlRes = await fetch(asset.browser_download_url, { headers: { 'User-Agent': 'Blaze-Editor' } });
      if (!dlRes.ok) {
        throw new Error(`Failed to download ${asset.name} (HTTP ${dlRes.status})`);
      }
      const buf = Buffer.from(await dlRes.arrayBuffer());
      const archivePath = path.join(installDir, asset.name);
      await fs.writeFile(archivePath, buf);

      if (asset.name.endsWith('.zip')) {
        await new Promise<void>((resolve, reject) => {
          const cmd =
            process.platform === 'win32'
              ? spawn(
                  'powershell',
                  ['-NoProfile', '-Command', `Expand-Archive -Path '${archivePath.replace(/'/g, "''")}' -DestinationPath '${installDir.replace(/'/g, "''")}' -Force`],
                  { windowsHide: true }
                )
              : spawn('unzip', ['-o', archivePath, '-d', installDir]);
          cmd.on('close', (code) => {
            if (code === 0) resolve();
            else reject(new Error(`Failed to extract ${asset.name} (exit ${code})`));
          });
          cmd.on('error', reject);
        });
        await fs.rm(archivePath, { force: true });
      } else if (asset.name.endsWith('.tar.gz') || asset.name.endsWith('.tgz')) {
        await new Promise<void>((resolve, reject) => {
          const cmd = spawn('tar', ['-xzf', archivePath, '-C', installDir], { windowsHide: true });
          cmd.on('close', (code) => {
            if (code === 0) resolve();
            else reject(new Error(`Failed to extract ${asset.name} (exit ${code})`));
          });
          cmd.on('error', reject);
        });
        await fs.rm(archivePath, { force: true });
      } else if (asset.name.endsWith('.gz')) {
        const outName = def.install.bin + (process.platform === 'win32' ? '.exe' : '');
        await fs.writeFile(path.join(installDir, outName), zlib.gunzipSync(buf), { mode: 0o755 });
        await fs.rm(archivePath, { force: true });
      } else if (process.platform !== 'win32') {
        await fs.chmod(archivePath, 0o755);
      }
    }

    const bin = await this.findServerBinary(def);
    return { id: def.id, installed: Boolean(bin), binaryPath: bin };
  }

  async ensureLanguageReady(
    languageId: string
  ): Promise<{ id: string; name: string; ready: boolean } | null> {
    const def = LSP_REGISTRY.find((s) => s.languages.includes(languageId));
    if (!def) return null;

    if (!this.running.has(def.id)) {
      let bin = await this.findServerBinary(def);
      if (!bin) {
        try {
          const res = await this.installServer(def.id);
          if (!res.installed) return { id: def.id, name: def.name, ready: false };
          bin = res.binaryPath;
        } catch {
          return { id: def.id, name: def.name, ready: false };
        }
      }
      if (!bin) return { id: def.id, name: def.name, ready: false };
    }

    const started = await this.ensureStarted(def.id);
    return { id: def.id, name: def.name, ready: started };
  }

  async detectForFile(
    filePath: string,
    languageId: string
  ): Promise<{
    projectType: string;
    server: { id: string; name: string; installed: boolean; running: boolean };
  } | null> {
    const def = LSP_REGISTRY.find((s) => s.languages.includes(languageId));
    if (!def) return null;

    let projectType = def.name;
    try {
      const rootEntries = new Set(await fs.readdir(this.workspaceRoot));
      if (def.id === 'clangd') {
        if (rootEntries.has('rivo.toml')) projectType = 'C/C++ (Rivo)';
        else if (rootEntries.has('CMakeLists.txt')) projectType = 'C/C++ (CMake)';
        else if (rootEntries.has('compile_commands.json')) projectType = 'C/C++ (Clang)';
        else if (rootEntries.has('Makefile')) projectType = 'C/C++ (Make)';
        else projectType = 'C/C++ Project';
      } else if (def.id === 'typescript-language-server') {
        projectType = rootEntries.has('tsconfig.json') ? 'TypeScript Project' : 'JavaScript Project';
      } else if (def.id === 'pyright') {
        projectType = rootEntries.has('pyproject.toml') || rootEntries.has('requirements.txt') ? 'Python Project' : 'Python';
      } else if (def.id === 'rust-analyzer') {
        projectType = rootEntries.has('Cargo.toml') ? 'Rust (Cargo)' : 'Rust';
      } else if (def.id === 'gopls') {
        projectType = rootEntries.has('go.mod') ? 'Go Module' : 'Go';
      } else if (def.id === 'dart') {
        projectType = rootEntries.has('pubspec.yaml') ? 'Dart / Flutter' : 'Dart';
      }
    } catch {
      // Ignore workspace read errors
    }

    const bin = await this.findServerBinary(def);
    return {
      projectType,
      server: {
        id: def.id,
        name: def.name,
        installed: Boolean(bin),
        running: this.running.has(def.id),
      },
    };
  }

  async removeServer(id: string): Promise<{ id: string; removed: boolean }> {
    this.stopServer(id);
    const def = LSP_REGISTRY.find((s) => s.id === id);
    if (!def) return { id, removed: false };
    await fs.rm(path.join(getPaths().lspDir, def.id), { recursive: true, force: true });
    return { id, removed: true };
  }

  async ensureStarted(id: string): Promise<boolean> {
    const existing = this.running.get(id);
    if (existing) return existing.initPromise;

    const def = LSP_REGISTRY.find((s) => s.id === id);
    if (!def) return false;
    const bin = await this.findServerBinary(def);
    if (!bin) return false;

    const proc = spawn(bin, def.args, {
      cwd: this.workspaceRoot || os.homedir(),
      env: this.getAugmentedEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      shell: process.platform === 'win32' && /\.(cmd|bat)$/i.test(bin),
    });

    let resolveInit!: (ok: boolean) => void;
    const initPromise = new Promise<boolean>((r) => {
      resolveInit = r;
    });

    const srv: RunningServer = {
      def,
      proc,
      logs: [],
      nextId: 1,
      pending: new Map(),
      buffer: Buffer.alloc(0),
      initPromise,
    };

    proc.stdout?.on('data', (chunk: Buffer) => {
      srv.buffer = Buffer.concat([srv.buffer, chunk]);
      this.drainMessages(srv);
    });

    proc.stderr?.on('data', (chunk: Buffer) => {
      srv.logs.push(chunk.toString('utf8'));
      if (srv.logs.length > 200) srv.logs.shift();
    });

    proc.on('exit', () => {
      for (const call of srv.pending.values()) {
        call.reject(new Error(`LSP server ${id} exited`));
      }
      srv.pending.clear();
      this.running.delete(id);
      resolveInit(false);
    });

    this.running.set(id, srv);

    try {
      let initializationOptions: Record<string, unknown> | undefined;
      if (id === 'typescript-language-server') {
        const tsLibDir = path.join(this.getInstallDir(def), 'node_modules', 'typescript', 'lib');
        initializationOptions = { tsserver: { fallbackPath: tsLibDir } };
      }

      await Promise.race([
        this.sendRequest(id, 'initialize', {
          processId: process.pid,
          rootUri: this.workspaceRoot ? toFileUri(this.workspaceRoot) : null,
          workspaceFolders: this.workspaceRoot ? [
            {
              uri: toFileUri(this.workspaceRoot),
              name: path.basename(this.workspaceRoot) || 'workspace',
            },
          ] : null,
          initializationOptions,
          capabilities: {
            textDocument: {
              synchronization: {
                dynamicRegistration: false,
                willSave: false,
                willSaveWaitUntil: false,
                didSave: true,
              },
              completion: {
                completionItem: {
                  snippetSupport: true,
                  documentationFormat: ['plaintext', 'markdown'],
                },
              },
              hover: {
                contentFormat: ['markdown', 'plaintext'],
              },
              definition: {
                linkSupport: true,
              },
              publishDiagnostics: {
                relatedInformation: true,
              },
              semanticTokens: {
                requests: { full: true },
                tokenTypes: [
                  'namespace', 'type', 'class', 'enum', 'interface', 'struct', 'typeParameter',
                  'parameter', 'variable', 'property', 'enumMember', 'event', 'function',
                  'method', 'macro', 'keyword', 'modifier', 'comment', 'string', 'number',
                  'regexp', 'operator', 'decorator',
                ],
                tokenModifiers: [
                  'declaration', 'definition', 'readonly', 'static', 'deprecated',
                  'abstract', 'async', 'modification', 'documentation', 'defaultLibrary',
                ],
                formats: ['relative'],
              },
            },
          },
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('LSP initialize timeout')), 8000)),
      ]);
      this.sendNotification(id, 'initialized', {});
      resolveInit(true);
      return true;
    } catch (err) {
      srv.logs.push(`Initialize failed: ${err instanceof Error ? err.message : String(err)}`);
      this.stopServer(id);
      resolveInit(false);
      return false;
    }
  }

  private drainMessages(srv: RunningServer): void {
    while (true) {
      const headerEnd = srv.buffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) break;
      const headerStr = srv.buffer.subarray(0, headerEnd).toString('ascii');
      const match = /Content-Length:\s*(\d+)/i.exec(headerStr);
      if (!match) {
        srv.buffer = srv.buffer.subarray(headerEnd + 4);
        continue;
      }
      const len = Number(match[1]);
      const bodyStart = headerEnd + 4;
      if (srv.buffer.length < bodyStart + len) break;

      const body = srv.buffer.subarray(bodyStart, bodyStart + len).toString('utf8');
      srv.buffer = srv.buffer.subarray(bodyStart + len);

      try {
        const msg = JSON.parse(body) as {
          id?: number;
          method?: string;
          params?: unknown;
          result?: unknown;
          error?: { message?: string };
        };
        if (typeof msg.id === 'number' && typeof msg.method === 'string') {
          // Server-to-client JSON-RPC request (e.g. client/registerCapability, workspace/configuration)
          if (srv.proc.stdin) {
            const resp = JSON.stringify({
              jsonrpc: '2.0',
              id: msg.id,
              result: msg.method === 'workspace/configuration' ? [] : null,
            });
            srv.proc.stdin.write(`Content-Length: ${Buffer.byteLength(resp, 'utf8')}\r\n\r\n${resp}`);
          }
        } else if (typeof msg.id === 'number') {
          const call = srv.pending.get(msg.id);
          if (call) {
            srv.pending.delete(msg.id);
            if (msg.error) call.reject(new Error(msg.error.message || 'LSP error'));
            else call.resolve(msg.result);
          }
        } else if (msg.method === 'textDocument/publishDiagnostics') {
          this.emit({
            channel: 'lsp',
            event: 'diagnostics',
            data: { serverId: srv.def.id, ...(msg.params as object) },
          });
        }
      } catch {
        // Ignore malformed JSON-RPC frame
      }
    }
  }

  async sendNotification(id: string, method: string, params: unknown): Promise<void> {
    const srv = this.running.get(id);
    if (!srv?.proc.stdin) return;
    if (method !== 'initialized' && method !== 'exit') {
      const ok = await srv.initPromise;
      if (!ok || !srv.proc.stdin) return;
    }
    const body = JSON.stringify({ jsonrpc: '2.0', method, params });
    const frame = `Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`;
    srv.proc.stdin.write(frame);
  }

  async sendRequest(id: string, method: string, params: unknown, timeoutMs = 6000): Promise<unknown> {
    const srv = this.running.get(id);
    if (!srv?.proc.stdin) throw new Error(`LSP server ${id} not running`);
    if (method !== 'initialize') {
      const ok = await srv.initPromise;
      if (!ok || !srv.proc.stdin) throw new Error(`LSP server ${id} failed to initialize`);
    }
    const reqId = srv.nextId++;
    const body = JSON.stringify({ jsonrpc: '2.0', id: reqId, method, params });
    const frame = `Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (srv.pending.delete(reqId)) {
          reject(new Error(`LSP request ${method} timed out`));
        }
      }, timeoutMs);
      srv.pending.set(reqId, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      srv.proc.stdin!.write(frame);
    });
  }

  stopServer(id: string): void {
    const srv = this.running.get(id);
    if (srv) {
      srv.proc.kill();
      this.running.delete(id);
    }
  }

  stopAll(): void {
    for (const id of Array.from(this.running.keys())) {
      this.stopServer(id);
    }
  }

  getLogs(id: string): string[] {
    return this.running.get(id)?.logs ?? [];
  }

  async formatDocument(
    filePath: string,
    content: string,
    languageId: string,
    config: BlazeConfig
  ): Promise<string> {
    let result = content;
    const langCfg = config.languages[languageId];

    // Apply configured textReplace rules on save
    if (langCfg?.textReplace) {
      for (const rule of langCfg.textReplace) {
        if (rule.on === 'save') {
          result = result.replace(new RegExp(rule.find, 'g'), rule.replace);
        }
      }
    }

    const formatterName = langCfg?.formatter?.name ?? 'prettier';
    const formatterBin = resolveBin(formatterName);
    if (formatterBin) {
      const args =
        langCfg?.formatter?.args && langCfg.formatter.args.length > 0
          ? langCfg.formatter.args
          : formatterName === 'prettier'
          ? ['--stdin-filepath', filePath]
          : [];

      try {
        result = await new Promise<string>((resolve, reject) => {
          const child = spawn(formatterBin, args, {
            cwd: this.workspaceRoot,
            windowsHide: true,
          });
          let out = '';
          child.stdout.on('data', (d: Buffer) => {
            out += d.toString('utf8');
          });
          child.on('close', (code) => {
            if (code === 0 && out.length > 0) resolve(out);
            else reject(new Error(`Formatter exited with ${code}`));
          });
          child.on('error', reject);
          child.stdin.write(result);
          child.stdin.end();
        });
      } catch {
        // Keep unformatted content if external formatter fails
      }
    }

    return result;
  }
}
