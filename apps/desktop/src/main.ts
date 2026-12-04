import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { DesktopTerminalManager } from './terminal';

interface WindowState {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized?: boolean;
}

let mainWindow: BrowserWindow | null = null;
let coreProcess: ChildProcess | null = null;
let coreInfo: { port: number; token: string; workspace: string; platform: string } | null = null;
let terminalManager: DesktopTerminalManager | null = null;

function getWindowStatePath(): string {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState(): WindowState {
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<WindowState>;
    return {
      width: typeof parsed.width === 'number' ? parsed.width : 1280,
      height: typeof parsed.height === 'number' ? parsed.height : 820,
      x: typeof parsed.x === 'number' ? parsed.x : undefined,
      y: typeof parsed.y === 'number' ? parsed.y : undefined,
      isMaximized: Boolean(parsed.isMaximized),
    };
  } catch {
    return { width: 1280, height: 820 };
  }
}

function saveWindowState(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  const bounds = win.getBounds();
  const state: WindowState = {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    isMaximized: win.isMaximized(),
  };
  try {
    fs.mkdirSync(path.dirname(getWindowStatePath()), { recursive: true });
    fs.writeFileSync(getWindowStatePath(), JSON.stringify(state, null, 2));
  } catch {
    // Ignore write failures
  }
}

function isWindows11(): boolean {
  if (process.platform !== 'win32') return false;
  const parts = os.release().split('.');
  const build = Number(parts[2] ?? 0);
  return build >= 22000;
}

function resolveCorePaths(): { coreEntry: string; uiDir: string; isDev: boolean } {
  if (app.isPackaged) {
    const exeName = process.platform === 'win32' ? 'blaze-core.exe' : 'blaze-core';
    const compiledExe = path.join(process.resourcesPath, 'core', exeName);
    return {
      coreEntry: fs.existsSync(compiledExe)
        ? compiledExe
        : path.join(process.resourcesPath, 'core', 'index.js'),
      uiDir: path.join(process.resourcesPath, 'ui'),
      isDev: false,
    };
  }
  const repoRoot = path.resolve(app.getAppPath(), '..', '..');
  return {
    coreEntry: path.join(repoRoot, 'packages', 'core', 'src', 'index.ts'),
    uiDir: path.join(repoRoot, 'packages', 'ui', 'out'),
    isDev: true,
  };
}

function resolveInitialWorkspace(argv: string[]): { workspace: string; file?: string } {
  const args = argv.slice(app.isPackaged ? 1 : 2);
  const candidate = args.find((a) => !a.startsWith('-') && fs.existsSync(path.resolve(a)));
  if (candidate) {
    const resolved = path.resolve(candidate);
    try {
      if (fs.statSync(resolved).isFile()) return { workspace: path.dirname(resolved), file: resolved };
      if (fs.statSync(resolved).isDirectory()) return { workspace: resolved };
    } catch {}
  }
  return { workspace: '' };
}

async function spawnCore(workspace: string): Promise<{ port: number; token: string }> {
  const { coreEntry, uiDir } = resolveCorePaths();
  const token = crypto.randomUUID();
  const isCompiledCore = !coreEntry.endsWith('.ts') && !coreEntry.endsWith('.js');
  const cmd = isCompiledCore ? coreEntry : process.env.BLAZE_BUN_BIN || 'bun';
  const args = isCompiledCore
    ? ['--port', '0', '--token', token, '--ui-dir', uiDir, '--workspace', workspace]
    : [coreEntry, '--port', '0', '--token', token, '--ui-dir', uiDir, '--workspace', workspace];

  coreProcess = spawn(cmd, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  coreProcess.stderr?.on('data', (chunk: Buffer) => {
    process.stderr.write(chunk);
  });

  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({ input: coreProcess!.stdout! });
    const timeout = setTimeout(() => {
      reject(new Error('Timed out waiting for Blaze Core server'));
    }, 10000);

    rl.on('line', (line) => {
      if (line.startsWith('BLAZE_CORE_READY ')) {
        clearTimeout(timeout);
        const payload = JSON.parse(line.slice('BLAZE_CORE_READY '.length)) as {
          port: number;
          token: string;
        };
        resolve(payload);
      }
    });

    coreProcess!.on('error', (err) => {
      clearTimeout(timeout);
      reject(err);
    });

    coreProcess!.on('exit', (code) => {
      clearTimeout(timeout);
      if (!coreInfo) {
        reject(new Error(`Blaze Core exited early with code ${code}`));
      }
    });
  });
}

function createWindow(port: number, token: string, initialFile?: string): void {
  const state = loadWindowState();
  const isMac = process.platform === 'darwin';
  const win11 = isWindows11();

  mainWindow = new BrowserWindow({
    width: Math.max(1024, state.width),
    height: Math.max(640, state.height),
    x: state.x,
    y: state.y,
    minWidth: 1024,
    minHeight: 640,
    fullscreenable: true,
    icon: path.join(resolveCorePaths().uiDir, 'applogoblaze_dark.png'),
    show: false,
    backgroundColor: win11 ? undefined : '#09090b',
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    frame: isMac,
    vibrancy: isMac ? 'sidebar' : undefined,
    visualEffectState: isMac ? 'active' : undefined,
    backgroundMaterial: win11 ? 'mica' : undefined,
    trafficLightPosition: isMac ? { x: 14, y: 12 } : undefined,
    webPreferences: {
      preload: path.join(import.meta.dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
      webviewTag: true,
    },
  });

  if (process.platform === 'darwin') {
    app.setName('Blaze');
    const macMenu = Menu.buildFromTemplate([
      {
        label: 'Blaze',
        submenu: [
          { role: 'about', label: 'About Blaze' },
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide', label: 'Hide Blaze' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit', label: 'Quit Blaze' },
        ],
      },
      {
        label: 'File',
        submenu: [
          {
            label: 'Open Folder...',
            accelerator: 'CmdOrCtrl+O',
            click: async () => {
              if (!mainWindow) return;
              const res = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
              if (!res.canceled && res.filePaths[0]) {
                mainWindow.webContents.send('blaze:workspace:open', res.filePaths[0]);
              }
            },
          },
          { type: 'separator' },
          { role: 'close' },
        ],
      },
      {
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
        ],
      },
      {
        label: 'View',
        submenu: [
          { role: 'reload' },
          { role: 'forceReload' },
          { type: 'separator' },
          { role: 'togglefullscreen' },
        ],
      },
      {
        label: 'Window',
        submenu: [
          { role: 'minimize' },
          { role: 'zoom' },
          { type: 'separator' },
          { role: 'front' },
        ],
      },
    ]);
    Menu.setApplicationMenu(macMenu);
  } else if (app.isPackaged) {
    Menu.setApplicationMenu(null);
  }

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown') {
      const isFullscreenShortcut =
        input.key === 'F11' ||
        (isMac && input.control && input.meta && input.key.toUpperCase() === 'F');
      if (isFullscreenShortcut && mainWindow) {
        event.preventDefault();
        mainWindow.setFullScreen(!mainWindow.isFullScreen());
        return;
      }
    }
    if (app.isPackaged) {
      const mod = input.control || input.meta;
      if (
        input.key === 'F12' ||
        (mod && input.shift && ['I', 'J', 'C'].includes(input.key.toUpperCase()))
      ) {
        event.preventDefault();
      }
    }
  });

  if (state.isMaximized) {
    mainWindow.maximize();
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  const coreOrigin = `http://127.0.0.1:${port}`;
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('mailto:')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(coreOrigin)) {
      event.preventDefault();
      if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('mailto:')) {
        void shell.openExternal(url);
      }
    }
  });

  mainWindow.on('enter-full-screen', () => {
    mainWindow?.webContents.send('blaze:window:fullscreen', true);
  });

  mainWindow.on('leave-full-screen', () => {
    mainWindow?.webContents.send('blaze:window:fullscreen', false);
  });

  mainWindow.on('close', () => {
    if (mainWindow) saveWindowState(mainWindow);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const query = new URLSearchParams({ token });
  if (initialFile) query.set('file', initialFile);
  void mainWindow.loadURL(`http://127.0.0.1:${port}/?${query.toString()}`);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    // Disable libuv io_uring on Linux for the PTY backend; node-pty has
    // reported shells receiving SIGHUP when this path is enabled.
    if (process.platform === 'linux') process.env.UV_USE_IO_URING ??= '0';
    const coreResourceDir = app.isPackaged
      ? path.join(process.resourcesPath, 'core')
      : path.join(path.resolve(app.getAppPath(), '..', '..'), 'packages', 'core');
    terminalManager = new DesktopTerminalManager(
      (ev) => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('blaze:term:event', ev);
      },
      coreResourceDir
    );
    const initial = resolveInitialWorkspace(process.argv);
    const { port, token } = await spawnCore(initial.workspace);
    coreInfo = { port, token, workspace: initial.workspace, platform: process.platform };

    ipcMain.handle('blaze:getConnectionInfo', () => coreInfo);
    ipcMain.handle('blaze:term:create', (_event, opts: { cwd?: string; cols?: number; rows?: number }) => {
      if (!terminalManager) throw new Error('Terminal service is unavailable');
      return terminalManager.create(opts);
    });
    ipcMain.on('blaze:term:write', (_event, id: string, data: string) => terminalManager?.write(id, data));
    ipcMain.on('blaze:term:resize', (_event, id: string, cols: number, rows: number) =>
      terminalManager?.resize(id, cols, rows)
    );
    ipcMain.on('blaze:term:kill', (_event, id: string) => terminalManager?.kill(id));
    ipcMain.on('blaze:window:minimize', () => mainWindow?.minimize());
    ipcMain.on('blaze:window:maximize', () => {
      if (!mainWindow) return;
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    });
    ipcMain.handle('blaze:window:isFullscreen', () => mainWindow?.isFullScreen() ?? false);
    ipcMain.on('blaze:window:toggleFullscreen', () => {
      if (!mainWindow) return;
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    });
    ipcMain.on('blaze:window:close', () => mainWindow?.close());
    ipcMain.handle('blaze:dialog:openFolder', async () => {
      if (!mainWindow) return null;
      const res = await dialog.showOpenDialog(mainWindow, {
        properties: ['openDirectory'],
      });
      return res.canceled ? null : res.filePaths[0] ?? null;
    });
    ipcMain.on('blaze:shell:reveal', (_ev, targetPath: string) => {
      shell.showItemInFolder(path.resolve(targetPath));
    });
    ipcMain.handle('blaze:shell:trash', async (_ev, targetPath: string) => {
      await shell.trashItem(path.resolve(targetPath));
      return true;
    });
    ipcMain.on('blaze:window:translucency', (_ev, enabled: boolean, isLight?: boolean) => {
      if (typeof isLight === 'boolean') {
        nativeTheme.themeSource = isLight ? 'light' : 'dark';
      }
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (process.platform === 'win32' && isWindows11()) {
        mainWindow.setBackgroundMaterial(enabled ? 'mica' : 'none');
      } else if (process.platform === 'darwin') {
        mainWindow.setVibrancy(enabled ? 'sidebar' : null);
      }
    });

    createWindow(port, token, initial.file);
  });

  app.on('window-all-closed', () => {
    coreProcess?.kill();
    app.quit();
  });

  app.on('before-quit', () => {
    terminalManager?.killAll();
    coreProcess?.kill();
  });
}
