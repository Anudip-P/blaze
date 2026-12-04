import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('blazeDesktop', {
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    v8: process.versions.v8,
    arch: process.arch,
  },
  getConnectionInfo: () => ipcRenderer.invoke('blaze:getConnectionInfo'),
  createTerminal: (opts: { cwd?: string; cols?: number; rows?: number }) =>
    ipcRenderer.invoke('blaze:term:create', opts),
  writeTerminal: (id: string, data: string) => ipcRenderer.send('blaze:term:write', id, data),
  resizeTerminal: (id: string, cols: number, rows: number) =>
    ipcRenderer.send('blaze:term:resize', id, cols, rows),
  killTerminal: (id: string) => ipcRenderer.send('blaze:term:kill', id),
  onTerminalEvent: (cb: (event: { event: string; data: unknown }) => void) => {
    const handler = (_ev: unknown, event: { event: string; data: unknown }) => cb(event);
    ipcRenderer.on('blaze:term:event', handler);
    return () => ipcRenderer.removeListener('blaze:term:event', handler);
  },
  minimize: () => ipcRenderer.send('blaze:window:minimize'),
  maximize: () => ipcRenderer.send('blaze:window:maximize'),
  toggleFullscreen: () => ipcRenderer.send('blaze:window:toggleFullscreen'),
  isFullscreen: () => ipcRenderer.invoke('blaze:window:isFullscreen'),
  onFullscreenChange: (cb: (fullscreen: boolean) => void) => {
    const handler = (_ev: unknown, val: boolean) => cb(Boolean(val));
    ipcRenderer.on('blaze:window:fullscreen', handler);
    return () => {
      ipcRenderer.removeListener('blaze:window:fullscreen', handler);
    };
  },
  close: () => ipcRenderer.send('blaze:window:close'),
  openFolderDialog: () => ipcRenderer.invoke('blaze:dialog:openFolder'),
  revealInOS: (targetPath: string) => ipcRenderer.send('blaze:shell:reveal', targetPath),
  trashPath: (targetPath: string) => ipcRenderer.invoke('blaze:shell:trash', targetPath),
  setTranslucency: (enabled: boolean, isLight?: boolean) =>
    ipcRenderer.send('blaze:window:translucency', enabled, isLight),
});
