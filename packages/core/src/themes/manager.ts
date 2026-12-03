import fs, { type FSWatcher } from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { getPaths } from '../platform/paths.ts';
import type { RpcEvent } from '../protocol.ts';

export const ThemePluginSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(['dark', 'light']),
  colors: z
    .object({
      bg: z.string(),
      sidebar: z.string(),
      activitybar: z.string().optional(),
      titlebar: z.string().optional(),
      panel: z.string().optional(),
      accent: z.string(),
      'tab.active': z.string(),
      'tab.inactive': z.string().optional(),
      statusbar: z.string(),
      text: z.string().optional(),
      textMuted: z.string().optional(),
      sidebarText: z.string().optional(),
      border: z.string().optional(),
      hover: z.string().optional(),
      selection: z.string().optional(),
    })
    .catchall(z.string()),
  tokenColors: z
    .object({
      comment: z.string().optional(),
      string: z.string().optional(),
      keyword: z.string().optional(),
    })
    .catchall(z.string())
    .default({}),
  translucency: z
    .object({
      sidebar: z.boolean().default(true),
      blur: z.number().min(0).max(60).default(20),
    })
    .optional(),
});

export type ThemePlugin = z.infer<typeof ThemePluginSchema>;

export const BUILTIN_THEMES: ThemePlugin[] = [
  {
    id: 'Blaze@dark',
    name: 'Blaze@dark',
    type: 'dark',
    colors: {
      bg: '#09090b',
      sidebar: '#0f0f12',
      activitybar: '#09090b',
      titlebar: '#09090b',
      panel: '#0c0c0f',
      accent: '#e2f87b',
      'tab.active': '#111114',
      'tab.inactive': '#0c0c0f',
      statusbar: '#09090b',
      text: '#f4f4f5',
      textMuted: '#a1a1aa',
      sidebarText: '#d4d4d8',
      border: 'rgba(255, 255, 255, 0.085)',
      hover: 'rgba(255, 255, 255, 0.06)',
      selection: 'rgba(255, 255, 255, 0.09)',
    },
    tokenColors: {
      comment: '#71717a',
      string: '#bef264',
      keyword: '#f4f4f5',
    },
    translucency: { sidebar: true, blur: 20 },
  },
  {
    id: 'Blaze@light',
    name: 'Blaze@light',
    type: 'light',
    colors: {
      bg: '#fbfbfb',
      sidebar: '#f3f4f6',
      activitybar: '#f3f4f6',
      titlebar: '#f3f4f6',
      panel: '#f8fafc',
      accent: '#18181b',
      'tab.active': '#ffffff',
      'tab.inactive': '#eceef2',
      statusbar: '#f3f4f6',
      text: '#111113',
      textMuted: '#52525b',
      sidebarText: '#27272a',
      border: 'rgba(24, 24, 27, 0.12)',
      hover: 'rgba(24, 24, 27, 0.06)',
      selection: 'rgba(24, 24, 27, 0.09)',
    },
    tokenColors: {
      comment: '#71717a',
      string: '#15803d',
      keyword: '#18181b',
    },
    translucency: { sidebar: true, blur: 16 },
  },
];

export class ThemeManager {
  private watchers: FSWatcher[] = [];
  private themes = new Map<string, ThemePlugin>();

  constructor(private workspaceRoot: string, private emit: (ev: RpcEvent) => void) {
    for (const t of BUILTIN_THEMES) {
      this.themes.set(t.id, t);
    }
  }

  setWorkspace(workspaceRoot: string): void {
    this.workspaceRoot = path.resolve(workspaceRoot);
    void this.reloadAll();
  }

  async reloadAll(): Promise<ThemePlugin[]> {
    this.themes.clear();
    for (const t of BUILTIN_THEMES) {
      this.themes.set(t.id, t);
    }

    const dirs = [getPaths().themesDir, path.join(this.workspaceRoot, 'themes')];
    for (const dir of dirs) {
      try {
        const entries = await fsPromises.readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isFile() && entry.name.endsWith('.plugin.json')) {
            await this.loadThemeFile(path.join(dir, entry.name));
          }
        }
      } catch {
        // Directory may not exist
      }
    }

    return Array.from(this.themes.values());
  }

  private async loadThemeFile(filePath: string): Promise<void> {
    try {
      const raw = await fsPromises.readFile(filePath, 'utf8');
      const parsed = ThemePluginSchema.parse(JSON.parse(raw));
      this.themes.set(parsed.id, parsed);
    } catch (err) {
      this.emit({
        channel: 'config',
        event: 'themeError',
        data: {
          file: filePath,
          error: err instanceof Error ? err.message : String(err),
        },
      });
    }
  }

  listThemes(): ThemePlugin[] {
    return Array.from(this.themes.values());
  }

  getTheme(id: string): ThemePlugin {
    return this.themes.get(id) ?? BUILTIN_THEMES[0]!;
  }

  startWatching(): void {
    this.stopWatching();
    const dirs = [getPaths().themesDir, path.join(this.workspaceRoot, 'themes')];
    for (const dir of dirs) {
      try {
        if (!fs.existsSync(dir)) continue;
        const w = fs.watch(dir, (_ev, filename) => {
          if (filename && filename.toString().endsWith('.plugin.json')) {
            void this.reloadAll().then((themes) => {
              this.emit({ channel: 'config', event: 'themesUpdated', data: { themes } });
            });
          }
        });
        this.watchers.push(w);
      } catch {
        // Ignore watch errors
      }
    }
  }

  stopWatching(): void {
    for (const w of this.watchers) w.close();
    this.watchers = [];
  }
}
