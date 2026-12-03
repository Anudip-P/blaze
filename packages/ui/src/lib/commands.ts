export interface CommandContext {
  hasActiveTab: boolean;
  sidebarOpen: boolean;
  bottomPanelOpen: boolean;
  editorFocus: boolean;
}

export interface BlazeCommand {
  id: string;
  title: string;
  category?: string;
  keybinding?: string; // Uses "Mod+" for Cmd on macOS / Ctrl elsewhere
  when?: (ctx: CommandContext) => boolean;
  run: () => void | Promise<void>;
}

export function formatKeybinding(binding: string | undefined, platform: string): string {
  if (!binding) return '';
  const isMac = platform === 'darwin';
  return binding
    .replace(/Mod\+/g, isMac ? '⌘' : 'Ctrl+')
    .replace(/Shift\+/g, isMac ? '⇧' : 'Shift+')
    .replace(/Alt\+/g, isMac ? '⌥' : 'Alt+');
}

export function fuzzyScore(query: string, target: string): number {
  if (!query) return 1;
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  if (t.includes(q)) return 100 - t.indexOf(q) + q.length * 2;

  let qi = 0;
  let score = 0;
  let consecutive = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      qi++;
      consecutive++;
      score += 1 + consecutive * 2;
    } else {
      consecutive = 0;
    }
  }
  return qi === q.length ? score : -1;
}

class CommandRegistry {
  private commands = new Map<string, BlazeCommand>();
  private recency: string[] = [];

  register(cmd: BlazeCommand): void {
    this.commands.set(cmd.id, cmd);
  }

  registerMany(cmds: BlazeCommand[]): void {
    for (const c of cmds) this.register(c);
  }

  getAll(): BlazeCommand[] {
    return Array.from(this.commands.values());
  }

  getRecencyRank(id: string): number {
    const idx = this.recency.indexOf(id);
    return idx === -1 ? 0 : 50 - idx;
  }

  async execute(id: string): Promise<void> {
    const cmd = this.commands.get(id);
    if (!cmd) return;
    this.recency = [id, ...this.recency.filter((x) => x !== id)].slice(0, 30);
    await cmd.run();
  }

  detectConflicts(): { keybinding: string; commands: string[] }[] {
    const map = new Map<string, string[]>();
    for (const cmd of this.commands.values()) {
      if (!cmd.keybinding) continue;
      const list = map.get(cmd.keybinding) ?? [];
      list.push(cmd.id);
      map.set(cmd.keybinding, list);
    }
    return Array.from(map.entries())
      .filter(([, ids]) => ids.length > 1)
      .map(([keybinding, commands]) => ({ keybinding, commands }));
  }

  generateCheatSheetHtml(platform: string): string {
    const rows = this.getAll()
      .map(
        (c) =>
          `<tr><td>${c.category ? `${c.category}: ` : ''}${c.title}</td><td><code>${c.id}</code></td><td><kbd>${formatKeybinding(c.keybinding, platform) || '-'}</kbd></td></tr>`
      )
      .join('\n');
    return `<!doctype html><html><head><meta charset="utf-8"><title>Blaze Keybindings</title><style>body{background:#0b0f14;color:#e2e8f0;font-family:system-ui,sans-serif;padding:24px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #1e293b}kbd{background:#111827;border:1px solid #334155;border-radius:4px;padding:2px 6px;font-size:12px}</style></head><body><h1>Blaze Keybindings Cheat Sheet</h1><table><thead><tr><th>Command</th><th>ID</th><th>Keybinding</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
  }
}

export const commandRegistry = new CommandRegistry();
