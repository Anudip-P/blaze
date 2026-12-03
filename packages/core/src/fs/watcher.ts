import fs, { type FSWatcher } from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_EXCLUDES, isExcluded } from './service.ts';

export interface WatchEvent {
  type: 'change' | 'rename';
  path: string;
}

export type WatchCallback = (events: WatchEvent[]) => void;

export class WorkspaceWatcher {
  private watchers = new Map<string, FSWatcher>();
  private pending = new Map<string, WatchEvent>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private mtimeCache = new Map<string, number>();

  constructor(
    private rootPath: string,
    private excludes: string[] = DEFAULT_EXCLUDES,
    private onEvents: WatchCallback,
    private debounceMs = 120
  ) {}

  async start(): Promise<void> {
    const resolved = path.resolve(this.rootPath);
    if (process.platform === 'darwin' || process.platform === 'win32') {
      try {
        const w = fs.watch(resolved, { recursive: true }, (eventType, filename) => {
          if (!filename) return;
          const rel = filename.toString();
          const parts = rel.split(path.sep);
          if (parts.some((p) => isExcluded(p, this.excludes))) return;
          const full = path.join(resolved, rel);
          this.enqueue({
            type: eventType === 'rename' ? 'rename' : 'change',
            path: full,
          });
        });
        this.watchers.set(resolved, w);
        return;
      } catch {
        // Fall through to polling fallback if recursive watch fails
      }
    }

    // Linux / fallback: per-dir watch + lightweight polling scan
    await this.scanAndWatchDir(resolved);
    this.pollTimer = setInterval(() => {
      void this.pollDir(resolved);
    }, 2000);
  }

  private async scanAndWatchDir(dir: string): Promise<void> {
    if (this.watchers.has(dir)) return;
    try {
      const w = fs.watch(dir, (eventType, filename) => {
        if (!filename) return;
        const name = filename.toString();
        if (isExcluded(name, this.excludes)) return;
        this.enqueue({
          type: eventType === 'rename' ? 'rename' : 'change',
          path: path.join(dir, name),
        });
      });
      this.watchers.set(dir, w);

      const entries = await fsPromises.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (isExcluded(entry.name, this.excludes)) continue;
        if (entry.isDirectory()) {
          await this.scanAndWatchDir(path.join(dir, entry.name));
        }
      }
    } catch {
      // Ignore inaccessible dirs
    }
  }

  private async pollDir(dir: string): Promise<void> {
    try {
      const entries = await fsPromises.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (isExcluded(entry.name, this.excludes)) continue;
        const full = path.join(dir, entry.name);
        try {
          const st = await fsPromises.stat(full);
          const prev = this.mtimeCache.get(full);
          if (prev !== undefined && prev !== st.mtimeMs) {
            this.enqueue({ type: 'change', path: full });
          }
          this.mtimeCache.set(full, st.mtimeMs);
          if (entry.isDirectory()) {
            await this.pollDir(full);
          }
        } catch {
          // Ignore transient stat errors
        }
      }
    } catch {
      // Ignore
    }
  }

  private enqueue(ev: WatchEvent): void {
    this.pending.set(ev.path, ev);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const batch = Array.from(this.pending.values());
      this.pending.clear();
      if (batch.length > 0) {
        this.onEvents(batch);
      }
    }, this.debounceMs);
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    if (this.pollTimer) clearInterval(this.pollTimer);
    for (const w of this.watchers.values()) {
      w.close();
    }
    this.watchers.clear();
    this.pending.clear();
    this.mtimeCache.clear();
  }
}
