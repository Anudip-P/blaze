import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn, type ChildProcess } from 'node:child_process';
import type { ServerWebSocket } from 'bun';
import { RpcRequestSchema, type RpcEvent, type RpcResponse } from './protocol.ts';
import * as fsService from './fs/service.ts';
import { WorkspaceWatcher } from './fs/watcher.ts';
import { getPaths } from './platform/paths.ts';
import { detectShell } from './platform/shell.ts';
import { TerminalManager } from './term/manager.ts';
import * as searchService from './search/ripgrep.ts';
import { ConfigManager } from './config/manager.ts';
import { ThemeManager } from './themes/manager.ts';
import { LspManager } from './lsp/manager.ts';
import * as gitService from './git/service.ts';
import { LivePreviewServer } from './preview/server.ts';

export interface CoreServerOptions {
  port?: number;
  token?: string;
  uiDir?: string;
  workspace?: string;
}

interface WsData {
  authenticated: boolean;
}

export function startCoreServer(options: CoreServerOptions = {}) {
  const token = options.token ?? crypto.randomUUID();
  const uiDir = options.uiDir ? path.resolve(options.uiDir) : null;
  let currentWorkspace = options.workspace ? path.resolve(options.workspace) : '';
  const serviceRoot = currentWorkspace || os.homedir();
  let watcher: WorkspaceWatcher | null = null;
  const clients = new Set<ServerWebSocket<WsData>>();
  const termManager = new TerminalManager((ev) => broadcast(ev));
  const configManager = new ConfigManager(serviceRoot);
  const themeManager = new ThemeManager(serviceRoot, (ev) => broadcast(ev));
  const lspManager = new LspManager(serviceRoot, (ev) => broadcast(ev));
  const previewServer = new LivePreviewServer();
  void themeManager.reloadAll().then(() => themeManager.startWatching());

  function broadcast(ev: RpcEvent): void {
    const payload = JSON.stringify(ev);
    for (const ws of clients) {
      ws.send(payload);
    }
  }

  let activeRunner: {
    id: string;
    actionId: string;
    proc: ChildProcess;
    doneFile: string;
    scriptFile: string;
    pollTimer: ReturnType<typeof setInterval>;
    finished: boolean;
  } | null = null;

  function stopActiveRunner(): void {
    if (!activeRunner) return;
    const prev = activeRunner;
    activeRunner = null;
    clearInterval(prev.pollTimer);
    const pid = prev.proc.pid;
    if (pid) {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore', windowsHide: true });
      } else {
        try {
          process.kill(-pid, 'SIGTERM');
        } catch {
          try {
            prev.proc.kill('SIGTERM');
          } catch {}
        }
      }
    }
    if (!prev.finished) {
      broadcast({ channel: 'runner', event: 'exit', data: { id: prev.id, actionId: prev.actionId } });
    }
    void fs.unlink(prev.doneFile).catch(() => {});
    if (prev.scriptFile) void fs.unlink(prev.scriptFile).catch(() => {});
  }

  async function setWorkspace(rootPath: string): Promise<string> {
    const resolved = path.resolve(rootPath);
    const stat = await fs.stat(resolved);
    if (!stat.isDirectory()) throw new Error(`Workspace must be a directory: ${resolved}`);
    currentWorkspace = resolved;
    configManager.setWorkspace(currentWorkspace);
    themeManager.setWorkspace(currentWorkspace);
    lspManager.setWorkspace(currentWorkspace);
    previewServer.setRoot(currentWorkspace);
    themeManager.startWatching();
    if (watcher) {
      watcher.stop();
      watcher = null;
    }
    watcher = new WorkspaceWatcher(currentWorkspace, fsService.DEFAULT_EXCLUDES, (events) => {
      broadcast({
        channel: 'fs',
        event: 'changed',
        data: { root: currentWorkspace, events },
      });
    });
    await watcher.start();
    return currentWorkspace;
  }

  function isAuthorized(req: Request, url: URL): boolean {
    const authHeader = req.headers.get('authorization');
    if (authHeader === `Bearer ${token}`) return true;
    if (url.searchParams.get('token') === token) return true;
    return false;
  }

  async function handleRpc(channel: string, method: string, params: Record<string, unknown> = {}) {
    if (channel === 'sys') {
      switch (method) {
        case 'ping':
          return { pong: true, time: Date.now() };
        case 'info':
          return {
            platform: process.platform,
            arch: process.arch,
            workspace: currentWorkspace,
            shell: detectShell(),
            paths: getPaths(),
          };
        case 'setWorkspace': {
          const root = await setWorkspace(String(params.path || currentWorkspace));
          return { workspace: root };
        }
        case 'startPreview':
          if (!currentWorkspace) throw new Error('Open a folder before starting a preview');
          return previewServer.start(currentWorkspace);
        case 'stopPreview':
          previewServer.stop();
          return { running: false };
        case 'previewStatus':
          return previewServer.status();
        case 'httpRequest': {
          const reqMethod = String(params.method || 'GET').toUpperCase();
          const reqUrl = String(params.url || '');
          const reqHeaders = { ...((params.headers as Record<string, string>) ?? {}) };
          const reqBody = typeof params.body === 'string' ? params.body : undefined;
          const formParts = Array.isArray(params.formParts)
            ? (params.formParts as Array<{
                key: string;
                fieldType: 'text' | 'file';
                value?: string;
                files?: Array<{ name: string; type: string; dataBase64: string }>;
              }>)
            : null;
          const timeoutMs = typeof params.timeoutMs === 'number' ? params.timeoutMs : 30000;
          const t0 = performance.now();
          try {
            let fetchBody: string | FormData | undefined =
              reqMethod === 'GET' || reqMethod === 'HEAD' ? undefined : reqBody;
            if (formParts && reqMethod !== 'GET' && reqMethod !== 'HEAD') {
              const fd = new FormData();
              for (const part of formParts) {
                if (!part.key) continue;
                if (part.fieldType === 'file') {
                  for (const f of part.files ?? []) {
                    const buf = Buffer.from(f.dataBase64 || '', 'base64');
                    const blob = new Blob([buf], { type: f.type || 'application/octet-stream' });
                    fd.append(part.key, blob, f.name);
                  }
                } else {
                  fd.append(part.key, part.value ?? '');
                }
              }
              fetchBody = fd;
              for (const hk of Object.keys(reqHeaders)) {
                if (hk.toLowerCase() === 'content-type') delete reqHeaders[hk];
              }
            }
            const res = await fetch(reqUrl, {
              method: reqMethod,
              headers: reqHeaders,
              body: fetchBody,
              signal: AbortSignal.timeout(timeoutMs),
            });
            const text = await res.text();
            const durationMs = Math.round(performance.now() - t0);
            const headersObj: Record<string, string> = {};
            res.headers.forEach((v, k) => {
              headersObj[k] = v;
            });
            const setCookies =
              typeof (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie === 'function'
                ? (res.headers as unknown as { getSetCookie: () => string[] }).getSetCookie()
                : headersObj['set-cookie']
                ? [headersObj['set-cookie']]
                : [];
            return {
              ok: true,
              status: res.status,
              statusText: res.statusText,
              headers: headersObj,
              setCookies,
              body: text,
              sizeBytes: Buffer.byteLength(text, 'utf8'),
              durationMs,
              timestampz: new Date().toISOString(),
            };
          } catch (err) {
            return {
              ok: false,
              status: 0,
              statusText: 'Network Error',
              headers: {},
              setCookies: [],
              body: '',
              sizeBytes: 0,
              durationMs: Math.round(performance.now() - t0),
              timestampz: new Date().toISOString(),
              error: err instanceof Error ? err.message : String(err),
            };
          }
        }
        default:
          throw new Error(`Unknown sys method: ${method}`);
      }
    }

    if (channel === 'fs') {
      switch (method) {
        case 'listDir':
          return fsService.listDir(
            String(params.path || currentWorkspace),
            Array.isArray(params.excludes) ? (params.excludes as string[]) : fsService.DEFAULT_EXCLUDES
          );
        case 'readFile':
          return fsService.readFile(String(params.path), Boolean(params.forceText));
        case 'writeFile':
          return fsService.writeFile(String(params.path), String(params.content ?? ''), {
            eol: params.eol === 'CRLF' || params.eol === 'LF' ? params.eol : undefined,
            bom: typeof params.bom === 'boolean' ? params.bom : undefined,
          });
        case 'writeBinaryFile':
          return fsService.writeBinaryFile(String(params.path), String(params.base64 ?? ''));
        case 'createFile':
          return fsService.createFile(String(params.path), typeof params.content === 'string' ? params.content : '');
        case 'createDir':
          return fsService.createDir(String(params.path));
        case 'renamePath':
          return fsService.renamePath(String(params.oldPath), String(params.newPath));
        case 'duplicatePath':
          return fsService.duplicatePath(String(params.path));
        case 'copyPath':
          return fsService.copyPath(String(params.srcPath), String(params.targetDir));
        case 'deletePath':
          return fsService.deletePath(String(params.path));
        default:
          throw new Error(`Unknown fs method: ${method}`);
      }
    }

    if (channel === 'term') {
      switch (method) {
        case 'create':
          return termManager.create({
            cwd: typeof params.cwd === 'string' ? params.cwd : currentWorkspace,
            cols: typeof params.cols === 'number' ? params.cols : 80,
            rows: typeof params.rows === 'number' ? params.rows : 24,
            profile: typeof params.profile === 'string' ? params.profile : undefined,
          });
        case 'write':
          termManager.write(String(params.id), String(params.data ?? ''));
          return { ok: true };
        case 'resize':
          termManager.resize(String(params.id), Number(params.cols ?? 80), Number(params.rows ?? 24));
          return { ok: true };
        case 'kill':
          termManager.kill(String(params.id));
          return { ok: true };
        default:
          throw new Error(`Unknown term method: ${method}`);
      }
    }

    if (channel === 'search') {
      switch (method) {
        case 'findFiles':
          return searchService.listWorkspaceFiles(
            String(params.root || currentWorkspace),
            Array.isArray(params.excludes) ? (params.excludes as string[]) : fsService.DEFAULT_EXCLUDES,
            typeof params.respectGitignore === 'boolean' ? params.respectGitignore : true
          );
        case 'grep':
          return searchService.grepWorkspace({
            root: String(params.root || currentWorkspace),
            pattern: String(params.pattern ?? ''),
            isRegex: Boolean(params.isRegex),
            caseSensitive: Boolean(params.caseSensitive),
            wholeWord: Boolean(params.wholeWord),
            include: typeof params.include === 'string' ? params.include : undefined,
            exclude: typeof params.exclude === 'string' ? params.exclude : undefined,
            respectGitignore: typeof params.respectGitignore === 'boolean' ? params.respectGitignore : true,
          });
        case 'replaceAll':
          return searchService.replaceInWorkspace({
            root: String(params.root || currentWorkspace),
            pattern: String(params.pattern ?? ''),
            replacement: String(params.replacement ?? ''),
            isRegex: Boolean(params.isRegex),
            caseSensitive: Boolean(params.caseSensitive),
            wholeWord: Boolean(params.wholeWord),
            include: typeof params.include === 'string' ? params.include : undefined,
            exclude: typeof params.exclude === 'string' ? params.exclude : undefined,
            respectGitignore: typeof params.respectGitignore === 'boolean' ? params.respectGitignore : true,
            dryRun: Boolean(params.dryRun),
          });
        default:
          throw new Error(`Unknown search method: ${method}`);
      }
    }

    if (channel === 'config') {
      switch (method) {
        case 'get':
          return configManager.getEffectiveConfig(
            typeof params.languageId === 'string' ? params.languageId : undefined
          );
        case 'update': {
          const updated = await configManager.updateSetting(
            params.scope === 'workspace' ? 'workspace' : 'global',
            Array.isArray(params.keyPath) ? (params.keyPath as string[]) : [],
            params.value
          );
          broadcast({ channel: 'config', event: 'updated', data: updated });
          return updated;
        }
        case 'listThemes':
          return themeManager.reloadAll();
        case 'getTheme':
          return themeManager.getTheme(String(params.id || 'Blaze@dark'));
        default:
          throw new Error(`Unknown config method: ${method}`);
      }
    }

    if (channel === 'lsp') {
      switch (method) {
        case 'list':
          return lspManager.listServers();
        case 'detect':
          return lspManager.detectForFile(String(params.path ?? ''), String(params.languageId ?? 'plaintext'));
        case 'ensureReady':
          return lspManager.ensureLanguageReady(String(params.languageId ?? 'plaintext'));
        case 'install':
          return lspManager.installServer(String(params.id));
        case 'remove':
          return lspManager.removeServer(String(params.id));
        case 'start':
          return { started: await lspManager.ensureStarted(String(params.id)) };
        case 'restart':
          lspManager.stopServer(String(params.id));
          return { started: await lspManager.ensureStarted(String(params.id)) };
        case 'logs':
          return { logs: lspManager.getLogs(String(params.id)) };
        case 'notify':
          await lspManager.sendNotification(String(params.id), String(params.method), params.params);
          return { ok: true };
        case 'request':
          return lspManager.sendRequest(String(params.id), String(params.method), params.params);
        case 'format': {
          const langId = String(params.languageId || 'plaintext');
          const cfg = await configManager.getEffectiveConfig(langId);
          const formatted = await lspManager.formatDocument(
            String(params.path),
            String(params.content ?? ''),
            langId,
            cfg
          );
          return { content: formatted };
        }
        default:
          throw new Error(`Unknown lsp method: ${method}`);
      }
    }

    if (channel === 'git') {
      switch (method) {
        case 'status':
          return gitService.getStatus(currentWorkspace);
        case 'branches':
          return gitService.listBranches(currentWorkspace);
        case 'checkout':
          await gitService.checkout(currentWorkspace, String(params.branch));
          return { ok: true };
        case 'stage':
          await gitService.stage(currentWorkspace, String(params.path));
          return { ok: true };
        case 'unstage':
          await gitService.unstage(currentWorkspace, String(params.path));
          return { ok: true };
        case 'commit':
          return { output: await gitService.commit(currentWorkspace, String(params.message)) };
        case 'pull':
          return { output: await gitService.pull(currentWorkspace) };
        case 'push':
          return { output: await gitService.push(currentWorkspace) };
        case 'history':
          return gitService.fileHistory(currentWorkspace, String(params.path));
        case 'diffCommit':
          return gitService.diffCommit(currentWorkspace, String(params.hash), String(params.path));
        case 'diffWorkingTree':
          return gitService.diffWorkingTree(currentWorkspace, String(params.path));
        default:
          throw new Error(`Unknown git method: ${method}`);
      }
    }

    if (channel === 'runner') {
      switch (method) {
        case 'status':
          return {
            running: Boolean(activeRunner && !activeRunner.finished),
            actionId: activeRunner && !activeRunner.finished ? activeRunner.actionId : null,
          };
        case 'stop':
          stopActiveRunner();
          return { ok: true };
        case 'start': {
          const actionId = String(params.actionId || 'play');
          const label = String(params.label || 'Runner').replace(/"/g, '');
          const command = String(params.command || '');
          const rawCwd = typeof params.cwd === 'string' && params.cwd !== '.' ? params.cwd : '';
          const runCwd = rawCwd ? path.resolve(currentWorkspace || process.cwd(), rawCwd) : currentWorkspace || process.cwd();
          if (!command.trim()) throw new Error('Runner command is empty');

          stopActiveRunner();

          const id = crypto.randomUUID();
          const doneFile = path.join(os.tmpdir(), `blaze-runner-${id}.done`);
          let scriptFile = '';
          let proc: ChildProcess;

          if (process.platform === 'win32') {
            scriptFile = path.join(os.tmpdir(), `blaze-runner-${id}.ps1`);
            const psContent = [
              `$Host.UI.RawUI.WindowTitle = "Blaze Runner - ${label}"`,
              `Set-Location -LiteralPath '${runCwd.replace(/'/g, "''")}'`,
              `try {`,
              command,
              `} catch {`,
              `  Write-Host $_ -ForegroundColor Red`,
              `} finally {`,
              `  New-Item -ItemType File -Path '${doneFile.replace(/'/g, "''")}' -Force | Out-Null`,
              `  Write-Host ""`,
              `  Write-Host "[Blaze Runner finished]" -ForegroundColor DarkGray`,
              `}`,
            ].join('\r\n');
            await fs.writeFile(scriptFile, psContent, 'utf8');
            proc = spawn(
              'cmd.exe',
              [
                '/c',
                'start',
                '/wait',
                `Blaze Runner - ${label}`,
                'powershell.exe',
                '-NoLogo',
                '-NoExit',
                '-ExecutionPolicy',
                'Bypass',
                '-File',
                scriptFile,
              ],
              { cwd: runCwd, windowsHide: true }
            );
          } else {
            scriptFile = path.join(os.tmpdir(), `blaze-runner-${id}.sh`);
            const shContent = [
              '#!/usr/bin/env bash',
              `cd "${runCwd.replace(/"/g, '\\"')}" || exit 1`,
              '(',
              command,
              ')',
              'code=$?',
              `touch "${doneFile.replace(/"/g, '\\"')}"`,
              'echo ""',
              'echo "[Blaze Runner finished (exit $code)]"',
              'read -r -p "Press Enter to close..." _',
            ].join('\n');
            await fs.writeFile(scriptFile, shContent, { mode: 0o755 });
            if (process.platform === 'darwin') {
              proc = spawn('open', ['-W', '-a', 'Terminal', scriptFile], { cwd: runCwd, detached: true });
            } else {
              proc = spawn('x-terminal-emulator', ['-e', 'bash', scriptFile], { cwd: runCwd, detached: true });
            }
          }

          const pollTimer = setInterval(() => {
            if (activeRunner && activeRunner.id === id && !activeRunner.finished && existsSync(doneFile)) {
              activeRunner.finished = true;
              clearInterval(pollTimer);
              broadcast({ channel: 'runner', event: 'exit', data: { id, actionId } });
              void fs.unlink(doneFile).catch(() => {});
              if (scriptFile) void fs.unlink(scriptFile).catch(() => {});
            }
          }, 250);

          activeRunner = { id, actionId, proc, doneFile, scriptFile, pollTimer, finished: false };

          proc.on('exit', () => {
            if (activeRunner && activeRunner.id === id) {
              const wasFinished = activeRunner.finished;
              clearInterval(activeRunner.pollTimer);
              activeRunner = null;
              if (!wasFinished) {
                broadcast({ channel: 'runner', event: 'exit', data: { id, actionId } });
              }
              void fs.unlink(doneFile).catch(() => {});
              if (scriptFile) void fs.unlink(scriptFile).catch(() => {});
            }
          });

          return { id, actionId, pid: proc.pid };
        }
        default:
          throw new Error(`Unknown runner method: ${method}`);
      }
    }

    throw new Error(`Channel '${channel}' method '${method}' not implemented in this milestone`);
  }

  const server = Bun.serve<WsData>({
    hostname: '127.0.0.1',
    port: options.port ?? 0,
    async fetch(req, srv) {
      const url = new URL(req.url);

      if (url.pathname === '/health') {
        return Response.json({ ok: true, pid: process.pid });
      }

      if (url.pathname === '/api/raw') {
        if (!isAuthorized(req, url)) {
          return new Response('Unauthorized', { status: 401 });
        }
        const filePath = url.searchParams.get('path');
        if (!filePath) return new Response('Missing path', { status: 400 });
        const resolved = path.resolve(filePath);
        try {
          const st = await fs.stat(resolved);
          if (!st.isFile()) return new Response('Not a file', { status: 404 });
          return new Response(Bun.file(resolved));
        } catch {
          return new Response('Not found', { status: 404 });
        }
      }

      if (url.pathname === '/ws') {
        if (!isAuthorized(req, url)) {
          return new Response('Unauthorized', { status: 401 });
        }
        const upgraded = srv.upgrade(req, { data: { authenticated: true } });
        if (upgraded) return undefined;
        return new Response('WebSocket upgrade failed', { status: 400 });
      }

      if (url.pathname === '/api/rpc' && req.method === 'POST') {
        if (!isAuthorized(req, url)) {
          return Response.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
        }
        try {
          const body = await req.json();
          const parsed = RpcRequestSchema.parse(body);
          const result = await handleRpc(
            parsed.channel,
            parsed.method,
            (parsed.params as Record<string, unknown>) ?? {}
          );
          return Response.json({ id: parsed.id, ok: true, result } satisfies RpcResponse);
        } catch (err) {
          return Response.json(
            { id: 'unknown', ok: false, error: err instanceof Error ? err.message : String(err) },
            { status: 400 }
          );
        }
      }

      if (uiDir) {
        let relPath = decodeURIComponent(url.pathname);
        if (relPath === '/') relPath = '/index.html';
        const candidate = path.resolve(uiDir, `.${relPath}`);
        if (candidate.startsWith(uiDir)) {
          try {
            const st = await fs.stat(candidate);
            if (st.isFile()) {
              return new Response(Bun.file(candidate));
            }
            if (st.isDirectory()) {
              const idx = path.join(candidate, 'index.html');
              return new Response(Bun.file(idx));
            }
          } catch {
            // Try .html fallback for Next static export routes
            try {
              const htmlCandidate = `${candidate}.html`;
              const st = await fs.stat(htmlCandidate);
              if (st.isFile()) {
                return new Response(Bun.file(htmlCandidate));
              }
            } catch {
              // Fall through to index.html
            }
          }
          const fallback = path.join(uiDir, 'index.html');
          try {
            await fs.access(fallback);
            return new Response(Bun.file(fallback));
          } catch {
            // Not found
          }
        }
      }

      return new Response('Not Found', { status: 404 });
    },
    websocket: {
      open(ws) {
        clients.add(ws);
      },
      close(ws) {
        clients.delete(ws);
      },
      async message(ws, message) {
        let id = 'unknown';
        try {
          const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
          const parsed = RpcRequestSchema.parse(JSON.parse(raw));
          id = parsed.id;
          const result = await handleRpc(
            parsed.channel,
            parsed.method,
            (parsed.params as Record<string, unknown>) ?? {}
          );
          ws.send(JSON.stringify({ id, ok: true, result } satisfies RpcResponse));
        } catch (err) {
          ws.send(
            JSON.stringify({
              id,
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            } satisfies RpcResponse)
          );
        }
      },
    },
  });

  if (options.workspace) {
    void setWorkspace(options.workspace);
  }

  return {
    server,
    port: server.port,
    token,
    stop: () => {
      watcher?.stop();
      themeManager.stopWatching();
      lspManager.stopAll();
      previewServer.stop();
      termManager.killAll();
      server.stop(true);
    },
  };
}
