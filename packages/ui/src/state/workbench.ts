import { create } from 'zustand';
import { rpc } from '../lib/rpc';
import { baseName, detectLanguage, dirName, joinPath } from '../lib/languages';
import { isPathEqualOrInside, replacePathPrefix } from '../lib/explorerUtils';

let modelReaderFn: ((filePath: string) => string | undefined) | null = null;

export interface DirEntry {
  name: string;
  path: string;
  isDir: boolean;
  isSymlink: boolean;
  size: number;
  mtimeMs: number;
}

export interface EditorTab {
  path: string;
  name: string;
  content: string;
  savedContent: string;
  dirty: boolean;
  eol: 'CRLF' | 'LF';
  bom: boolean;
  encoding: string;
  language: string;
  pinned: boolean;
  caseMismatchWarning?: string;
  mediaType?: 'image' | 'video' | 'audio' | 'pdf';
  mediaUrl?: string;
  isBinary?: boolean;
  forceOpenText?: boolean;
}

export type SidebarView = 'explorer' | 'search' | 'git';
export type BottomTab = 'terminal' | 'problems';

interface WorkbenchState {
  connected: boolean;
  platform: string;
  workspacePath: string;
  errorToast: string | null;

  sidebarOpen: boolean;
  sidebarWidth: number;
  activeSidebarView: SidebarView;

  bottomPanelOpen: boolean;
  bottomPanelHeight: number;
  activeBottomTab: BottomTab;

  dirCache: Record<string, DirEntry[]>;
  expandedDirs: Record<string, boolean>;

  tabs: EditorTab[];
  activeTabPath: string | null;
  splitTabPath: string | null;
  activeGroup: 1 | 2;
  tabHistory: string[];
  closedTabs: string[];
  cursor: { line: number; col: number };
  preserveFocusForPath: string | null;

  connect: () => Promise<void>;
  setWorkspace: (dirPath: string) => Promise<void>;
  loadDir: (dirPath: string) => Promise<void>;
  refreshWorkspaceDirs: () => Promise<void>;
  toggleDir: (dirPath: string) => Promise<void>;
  collapseAllDirs: () => void;
  browserUrl: string;
  openFile: (filePath: string, group?: 1 | 2, opts?: { preserveFocus?: boolean }) => Promise<void>;
  consumePreserveEditorFocus: (filePath: string) => boolean;
  openInSplit: (filePath?: string) => Promise<void>;
  closeSplit: () => void;
  setActiveGroup: (group: 1 | 2) => void;
  toggleTabEol: (filePath: string) => void;
  openBinaryAnyway: (filePath: string) => Promise<void>;
  openSettingsTab: () => void;
  openBrowserTab: (url?: string) => void;
  setBrowserUrl: (url: string) => void;
  updateTabContent: (filePath: string, content: string) => void;
  setTabDirty: (filePath: string, dirty: boolean) => void;
  registerModelReader: (fn: (filePath: string) => string | undefined) => void;
  saveTab: (filePath?: string) => Promise<void>;
  closeTab: (filePath: string) => void;
  reopenClosedTab: () => Promise<void>;
  setActiveTab: (filePath: string) => void;
  togglePinTab: (filePath: string) => void;
  reorderTabs: (fromIndex: number, toIndex: number) => void;
  setCursor: (line: number, col: number) => void;

  createFile: (parentDir: string, name: string) => Promise<string>;
  createDir: (parentDir: string, name: string) => Promise<string>;
  renamePath: (oldPath: string, newPath: string) => Promise<string>;
  duplicatePath: (srcPath: string) => Promise<string>;
  copyPath: (srcPath: string, targetDir: string) => Promise<string>;
  deletePath: (targetPath: string, permanent?: boolean) => Promise<void>;

  toggleSidebar: (view?: SidebarView) => void;
  setSidebarWidth: (w: number) => void;
  toggleBottomPanel: (tab?: BottomTab) => void;
  setBottomPanelHeight: (h: number) => void;
  clearToast: () => void;
}

export const useWorkbench = create<WorkbenchState>((set, get) => ({
  connected: false,
  platform: 'win32',
  workspacePath: '',
  errorToast: null,

  sidebarOpen: true,
  sidebarWidth: 260,
  activeSidebarView: 'explorer',

  bottomPanelOpen: false,
  bottomPanelHeight: 220,
  activeBottomTab: 'terminal',

  dirCache: {},
  expandedDirs: {},

  tabs: [],
  activeTabPath: null,
  splitTabPath: null,
  activeGroup: 1,
  tabHistory: [],
  closedTabs: [],
  cursor: { line: 1, col: 1 },
  preserveFocusForPath: null,
  browserUrl: '',

  connect: async () => {
    try {
      await rpc.connect();
      const info = await rpc.request<{
        platform: string;
        workspace: string;
      }>('sys', 'info');

      set({
        connected: true,
        platform: info.platform,
        workspacePath: info.workspace,
        expandedDirs: { [info.workspace]: true },
      });

      if (info.workspace) await get().loadDir(info.workspace);

      // Restore session tabs & layout for this workspace
      try {
        const raw = localStorage.getItem(`blaze:session:${info.workspace}`);
        if (raw) {
          const saved = JSON.parse(raw) as {
            openPaths?: string[];
            activeTabPath?: string | null;
            sidebarOpen?: boolean;
            sidebarWidth?: number;
            bottomPanelOpen?: boolean;
            bottomPanelHeight?: number;
          };
          if (typeof saved.sidebarOpen === 'boolean') set({ sidebarOpen: saved.sidebarOpen });
          if (typeof saved.sidebarWidth === 'number') set({ sidebarWidth: saved.sidebarWidth });
          if (typeof saved.bottomPanelOpen === 'boolean') set({ bottomPanelOpen: saved.bottomPanelOpen });
          if (typeof saved.bottomPanelHeight === 'number') set({ bottomPanelHeight: saved.bottomPanelHeight });
          if (Array.isArray(saved.openPaths)) {
            for (const p of saved.openPaths) {
              await get().openFile(p).catch(() => {});
            }
          }
          if (saved.activeTabPath) {
            get().setActiveTab(saved.activeTabPath);
          }
        }
      } catch {
        // Ignore corrupt session storage
      }

      rpc.onEvent((ev) => {
        if (ev.channel === 'fs' && ev.event === 'changed') {
          const { expandedDirs, workspacePath } = get();
          if (workspacePath) void get().loadDir(workspacePath);
          for (const dir of Object.keys(expandedDirs)) {
            if (expandedDirs[dir] && dir !== workspacePath) {
              void get().loadDir(dir);
            }
          }
        }
      });
    } catch (err) {
      set({ errorToast: err instanceof Error ? err.message : String(err) });
    }
  },

  setWorkspace: async (dirPath: string) => {
    const res = await rpc.request<{ workspace: string }>('sys', 'setWorkspace', { path: dirPath });
    set({
      workspacePath: res.workspace,
      dirCache: {},
      expandedDirs: { [res.workspace]: true },
    });
    await get().loadDir(res.workspace);
  },

  loadDir: async (dirPath: string) => {
    const entries = await rpc.request<DirEntry[]>('fs', 'listDir', { path: dirPath });
    set((s) => ({
      dirCache: { ...s.dirCache, [dirPath]: entries },
    }));
  },

  refreshWorkspaceDirs: async () => {
    const { workspacePath, expandedDirs } = get();
    if (!workspacePath) return;
    await get().loadDir(workspacePath).catch(() => {});
    const expanded = Object.keys(expandedDirs).filter(
      (dir) => expandedDirs[dir] && dir !== workspacePath
    );
    await Promise.all(expanded.map((dir) => get().loadDir(dir).catch(() => {})));
  },

  toggleDir: async (dirPath: string) => {
    const isExpanded = !!get().expandedDirs[dirPath];
    if (isExpanded) {
      set((s) => ({
        expandedDirs: { ...s.expandedDirs, [dirPath]: false },
      }));
    } else {
      set((s) => ({
        expandedDirs: { ...s.expandedDirs, [dirPath]: true },
      }));
      if (!get().dirCache[dirPath]) {
        await get().loadDir(dirPath);
      }
    }
  },

  collapseAllDirs: () => {
    set({ expandedDirs: {} });
  },

  openInSplit: async (filePath?: string) => {
    const target = filePath ?? get().activeTabPath;
    if (!target) return;
    if (!get().tabs.some((t) => t.path === target)) {
      await get().openFile(target, 2);
    } else {
      set({ splitTabPath: target, activeGroup: 2 });
    }
  },

  closeSplit: () => {
    set({ splitTabPath: null, activeGroup: 1 });
  },

  setActiveGroup: (group: 1 | 2) => {
    set({ activeGroup: group });
  },

  toggleTabEol: (filePath: string) => {
    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.path === filePath ? { ...t, eol: t.eol === 'LF' ? 'CRLF' : 'LF', dirty: true } : t
      ),
    }));
  },

  consumePreserveEditorFocus: (filePath: string) => {
    const target = get().preserveFocusForPath;
    if (target && target === filePath) {
      set({ preserveFocusForPath: null });
      return true;
    }
    return false;
  },

  openFile: async (filePath: string, group?: 1 | 2, opts?: { preserveFocus?: boolean }) => {
    const preserveFocus = Boolean(opts?.preserveFocus);
    const targetGroup = group ?? get().activeGroup;
    const existing = get().tabs.find((t) => t.path === filePath);
    if (existing) {
      if (targetGroup === 2) {
        set({
          splitTabPath: filePath,
          activeGroup: 2,
          preserveFocusForPath: preserveFocus ? filePath : null,
        });
      } else {
        set((s) => ({
          activeTabPath: filePath,
          tabHistory: [filePath, ...s.tabHistory.filter((p) => p !== filePath)],
          preserveFocusForPath: preserveFocus ? filePath : null,
        }));
      }
      return;
    }

    const name = baseName(filePath);
    const ext = name.includes('.') ? name.split('.').pop()?.toLowerCase() ?? '' : '';
    const mediaType: EditorTab['mediaType'] = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'bmp'].includes(ext)
      ? 'image'
      : ['mp4', 'webm', 'mov'].includes(ext)
      ? 'video'
      : ['mp3', 'wav', 'ogg', 'm4a'].includes(ext)
      ? 'audio'
      : ext === 'pdf'
      ? 'pdf'
      : undefined;

    if (mediaType) {
      const { port, token } = await rpc.getConnectionDetails();
      const mediaUrl = `http://127.0.0.1:${port}/api/raw?path=${encodeURIComponent(filePath)}&token=${encodeURIComponent(token)}`;
      const newTab: EditorTab = {
        path: filePath,
        name,
        content: '',
        savedContent: '',
        dirty: false,
        eol: 'LF',
        bom: false,
        encoding: 'binary',
        language: 'plaintext',
        pinned: false,
        mediaType,
        mediaUrl,
      };
      set((s) => ({
        tabs: [...s.tabs, newTab],
        activeTabPath: newTab.path,
        tabHistory: [newTab.path, ...s.tabHistory.filter((p) => p !== newTab.path)],
        preserveFocusForPath: preserveFocus ? newTab.path : null,
      }));
      return;
    }

    const data = await rpc.request<{
      path: string;
      content: string;
      eol: 'CRLF' | 'LF';
      bom: boolean;
      encoding: string;
      isBinary: boolean;
      caseMismatch: { requestedName: string; actualName: string } | null;
    }>('fs', 'readFile', { path: filePath });

    const fileName = baseName(data.path);
    const caseMismatchWarning = data.caseMismatch
      ? `Case mismatch: requested "${data.caseMismatch.requestedName}", on disk is "${data.caseMismatch.actualName}"`
      : undefined;

    const newTab: EditorTab = {
      path: data.path,
      name: fileName,
      content: data.content,
      savedContent: data.content,
      dirty: false,
      eol: data.eol,
      bom: data.bom,
      encoding: data.encoding,
      language: detectLanguage(fileName),
      pinned: false,
      caseMismatchWarning,
      isBinary: data.isBinary,
      forceOpenText: false,
    };

    set((s) => ({
      tabs: [...s.tabs, newTab],
      activeTabPath: targetGroup === 2 ? s.activeTabPath : newTab.path,
      splitTabPath: targetGroup === 2 ? newTab.path : s.splitTabPath,
      activeGroup: targetGroup,
      tabHistory: [newTab.path, ...s.tabHistory.filter((p) => p !== newTab.path)],
      errorToast: caseMismatchWarning ?? s.errorToast,
      preserveFocusForPath: preserveFocus ? newTab.path : null,
    }));
  },

  openBinaryAnyway: async (filePath: string) => {
    const data = await rpc.request<{
      path: string;
      content: string;
      eol: 'CRLF' | 'LF';
      bom: boolean;
      encoding: string;
    }>('fs', 'readFile', { path: filePath, forceText: true });

    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.path === filePath
          ? {
              ...t,
              content: data.content,
              savedContent: data.content,
              eol: data.eol,
              bom: data.bom,
              encoding: data.encoding,
              forceOpenText: true,
            }
          : t
      ),
    }));
  },

  openSettingsTab: () => {
    const settingsPath = 'blaze://settings';
    const existing = get().tabs.find((t) => t.path === settingsPath);
    if (existing) {
      get().setActiveTab(settingsPath);
      return;
    }
    const newTab: EditorTab = {
      path: settingsPath,
      name: 'Settings',
      content: '',
      savedContent: '',
      dirty: false,
      eol: 'LF',
      bom: false,
      encoding: 'utf-8',
      language: 'plaintext',
      pinned: false,
    };
    set((s) => ({
      tabs: [...s.tabs, newTab],
      activeTabPath: settingsPath,
      tabHistory: [settingsPath, ...s.tabHistory.filter((p) => p !== settingsPath)],
    }));
  },

  openBrowserTab: (url?: string) => {
    const browserPath = 'blaze://browser';
    if (url !== undefined) {
      set({ browserUrl: url });
    }
    const existing = get().tabs.find((t) => t.path === browserPath);
    if (existing) {
      get().setActiveTab(browserPath);
      return;
    }
    const newTab: EditorTab = {
      path: browserPath,
      name: 'Browser',
      content: '',
      savedContent: '',
      dirty: false,
      eol: 'LF',
      bom: false,
      encoding: 'utf-8',
      language: 'plaintext',
      pinned: false,
    };
    set((s) => ({
      tabs: [...s.tabs, newTab],
      activeTabPath: browserPath,
      tabHistory: [browserPath, ...s.tabHistory.filter((p) => p !== browserPath)],
    }));
  },

  setBrowserUrl: (url: string) => set({ browserUrl: url }),

  updateTabContent: (filePath: string, content: string) => {
    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.path === filePath ? { ...t, content, dirty: content !== t.savedContent } : t
      ),
    }));
  },

  setTabDirty: (filePath: string, dirty: boolean) => {
    set((s) => {
      const target = s.tabs.find((t) => t.path === filePath);
      if (!target || target.dirty === dirty) return s;
      return {
        tabs: s.tabs.map((t) => (t.path === filePath ? { ...t, dirty } : t)),
      };
    });
  },

  registerModelReader: (fn: (filePath: string) => string | undefined) => {
    modelReaderFn = fn;
  },

  saveTab: async (filePath?: string) => {
    const targetPath = filePath ?? get().activeTabPath;
    if (!targetPath || targetPath.startsWith('blaze://')) return;
    const tab = get().tabs.find((t) => t.path === targetPath);
    if (!tab) return;

    const latestContent = modelReaderFn?.(tab.path) ?? tab.content;

    await rpc.request('fs', 'writeFile', {
      path: tab.path,
      content: latestContent,
      eol: tab.eol,
      bom: tab.bom,
    });

    set((s) => ({
      tabs: s.tabs.map((t) =>
        t.path === targetPath ? { ...t, content: latestContent, savedContent: latestContent, dirty: false } : t
      ),
    }));

    if (targetPath.toLowerCase().endsWith('.blazerunner')) {
      window.dispatchEvent(new CustomEvent('blaze:runnerReload'));
    }
  },

  closeTab: (filePath: string) => {
    set((s) => {
      const idx = s.tabs.findIndex((t) => t.path === filePath);
      if (idx === -1) return s;
      const nextTabs = s.tabs.filter((t) => t.path !== filePath);
      const nextHistory = s.tabHistory.filter((p) => p !== filePath);
      let nextActive = s.activeTabPath;
      if (s.activeTabPath === filePath) {
        nextActive = nextHistory[0] ?? nextTabs[Math.min(idx, nextTabs.length - 1)]?.path ?? null;
      }
      const nextSplit = s.splitTabPath === filePath ? null : s.splitTabPath;
      return {
        tabs: nextTabs,
        activeTabPath: nextActive,
        splitTabPath: nextSplit,
        activeGroup: nextSplit ? s.activeGroup : 1,
        tabHistory: nextHistory,
        closedTabs: [filePath, ...s.closedTabs.slice(0, 19)],
      };
    });
  },

  reopenClosedTab: async () => {
    const [last, ...rest] = get().closedTabs;
    if (!last) return;
    set({ closedTabs: rest });
    await get().openFile(last);
  },

  setActiveTab: (filePath: string) => {
    set((s) => ({
      activeTabPath: filePath,
      tabHistory: [filePath, ...s.tabHistory.filter((p) => p !== filePath)],
      preserveFocusForPath: null,
    }));
  },

  togglePinTab: (filePath: string) => {
    set((s) => ({
      tabs: s.tabs.map((t) => (t.path === filePath ? { ...t, pinned: !t.pinned } : t)),
    }));
  },

  reorderTabs: (fromIndex: number, toIndex: number) => {
    set((s) => {
      const next = [...s.tabs];
      const [moved] = next.splice(fromIndex, 1);
      if (!moved) return s;
      next.splice(toIndex, 0, moved);
      return { tabs: next };
    });
  },

  setCursor: (line: number, col: number) => set({ cursor: { line, col } }),

  createFile: async (parentDir: string, name: string) => {
    try {
      const target = joinPath(parentDir, name);
      await rpc.request('fs', 'createFile', { path: target, content: '' });
      await get().loadDir(parentDir);
      await get().openFile(target);
      return target;
    } catch (err) {
      set({ errorToast: err instanceof Error ? err.message : String(err) });
      throw err;
    }
  },

  createDir: async (parentDir: string, name: string) => {
    try {
      const target = joinPath(parentDir, name);
      await rpc.request('fs', 'createDir', { path: target });
      await get().loadDir(parentDir);
      return target;
    } catch (err) {
      set({ errorToast: err instanceof Error ? err.message : String(err) });
      throw err;
    }
  },

  renamePath: async (oldPath: string, newPath: string) => {
    if (oldPath === newPath) return oldPath;
    if (isPathEqualOrInside(newPath, oldPath)) {
      const msg = 'Cannot move a folder into itself';
      set({ errorToast: msg });
      throw new Error(msg);
    }
    try {
      const res = await rpc.request<{ path: string }>('fs', 'renamePath', { oldPath, newPath });
      const newResolved = res.path;
      const oldParent = dirName(oldPath);
      const newParent = dirName(newResolved);

      set((s) => {
        const nextExpanded: Record<string, boolean> = {};
        for (const [k, v] of Object.entries(s.expandedDirs)) {
          nextExpanded[isPathEqualOrInside(k, oldPath) ? replacePathPrefix(k, oldPath, newResolved) : k] = v;
        }
        const nextCache: Record<string, DirEntry[]> = {};
        for (const [k, entries] of Object.entries(s.dirCache)) {
          const nextKey = isPathEqualOrInside(k, oldPath) ? replacePathPrefix(k, oldPath, newResolved) : k;
          nextCache[nextKey] = entries.map((e) =>
            isPathEqualOrInside(e.path, oldPath)
              ? { ...e, path: replacePathPrefix(e.path, oldPath, newResolved) }
              : e
          );
        }
        return {
          expandedDirs: nextExpanded,
          dirCache: nextCache,
          tabs: s.tabs.map((t) => {
            if (!isPathEqualOrInside(t.path, oldPath)) return t;
            const updatedPath = replacePathPrefix(t.path, oldPath, newResolved);
            return { ...t, path: updatedPath, name: baseName(updatedPath) };
          }),
          activeTabPath:
            s.activeTabPath && isPathEqualOrInside(s.activeTabPath, oldPath)
              ? replacePathPrefix(s.activeTabPath, oldPath, newResolved)
              : s.activeTabPath,
          splitTabPath:
            s.splitTabPath && isPathEqualOrInside(s.splitTabPath, oldPath)
              ? replacePathPrefix(s.splitTabPath, oldPath, newResolved)
              : s.splitTabPath,
          tabHistory: s.tabHistory.map((p) =>
            isPathEqualOrInside(p, oldPath) ? replacePathPrefix(p, oldPath, newResolved) : p
          ),
        };
      });

      await get().loadDir(oldParent).catch(() => {});
      if (oldParent !== newParent) {
        await get().loadDir(newParent).catch(() => {});
      }
      return newResolved;
    } catch (err) {
      set({ errorToast: err instanceof Error ? err.message : String(err) });
      throw err;
    }
  },

  duplicatePath: async (srcPath: string) => {
    try {
      const res = await rpc.request<{ path: string }>('fs', 'duplicatePath', { path: srcPath });
      await get().loadDir(dirName(srcPath));
      return res.path;
    } catch (err) {
      set({ errorToast: err instanceof Error ? err.message : String(err) });
      throw err;
    }
  },

  copyPath: async (srcPath: string, targetDir: string) => {
    if (isPathEqualOrInside(targetDir, srcPath)) {
      const msg = 'Cannot copy a folder into itself';
      set({ errorToast: msg });
      throw new Error(msg);
    }
    try {
      const res = await rpc.request<{ path: string }>('fs', 'copyPath', { srcPath, targetDir });
      await get().loadDir(targetDir);
      return res.path;
    } catch (err) {
      set({ errorToast: err instanceof Error ? err.message : String(err) });
      throw err;
    }
  },

  deletePath: async (targetPath: string, permanent = false) => {
    try {
      if (!permanent && window.blazeDesktop?.trashPath) {
        await window.blazeDesktop.trashPath(targetPath);
      } else {
        await rpc.request('fs', 'deletePath', { path: targetPath });
      }
      const parent = dirName(targetPath);
      await get().loadDir(parent).catch(() => {});

      const tabsToClose = get()
        .tabs.filter((t) => isPathEqualOrInside(t.path, targetPath))
        .map((t) => t.path);
      for (const tabPath of tabsToClose) {
        get().closeTab(tabPath);
      }

      set((s) => {
        const nextExpanded: Record<string, boolean> = {};
        for (const [k, v] of Object.entries(s.expandedDirs)) {
          if (!isPathEqualOrInside(k, targetPath)) nextExpanded[k] = v;
        }
        const nextCache: Record<string, DirEntry[]> = {};
        for (const [k, v] of Object.entries(s.dirCache)) {
          if (!isPathEqualOrInside(k, targetPath)) nextCache[k] = v;
        }
        return { expandedDirs: nextExpanded, dirCache: nextCache };
      });
    } catch (err) {
      set({ errorToast: err instanceof Error ? err.message : String(err) });
      throw err;
    }
  },

  toggleSidebar: (view?: SidebarView) => {
    set((s) => {
      if (view && s.activeSidebarView !== view) {
        return { sidebarOpen: true, activeSidebarView: view };
      }
      return { sidebarOpen: !s.sidebarOpen };
    });
  },

  setSidebarWidth: (w: number) => set({ sidebarWidth: Math.max(170, Math.min(520, w)) }),

  toggleBottomPanel: (tab?: BottomTab) => {
    set((s) => {
      if (tab && s.activeBottomTab !== tab) {
        return { bottomPanelOpen: true, activeBottomTab: tab };
      }
      return { bottomPanelOpen: !s.bottomPanelOpen };
    });
  },

  setBottomPanelHeight: (h: number) => set({ bottomPanelHeight: Math.max(110, Math.min(520, h)) }),

  clearToast: () => set({ errorToast: null }),
}));
