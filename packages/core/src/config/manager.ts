import fs from 'node:fs/promises';
import path from 'node:path';
import { getPaths } from '../platform/paths.ts';
import { applyJsoncEdit, parseJsonc } from './jsonc.ts';
import { BlazeConfigSchema, DEFAULT_CONFIG, type BlazeConfig } from './schema.ts';

function deepMerge<T extends Record<string, unknown>>(base: T, override: Record<string, unknown>): T {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(override)) {
    if (
      v !== null &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      typeof out[k] === 'object' &&
      out[k] !== null &&
      !Array.isArray(out[k])
    ) {
      out[k] = deepMerge(out[k] as Record<string, unknown>, v as Record<string, unknown>);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

export class ConfigManager {
  private workspaceRoot: string;

  constructor(workspaceRoot: string) {
    this.workspaceRoot = path.resolve(workspaceRoot);
  }

  setWorkspace(workspaceRoot: string): void {
    this.workspaceRoot = path.resolve(workspaceRoot);
  }

  private async readJsoncFile(filePath: string): Promise<Record<string, unknown>> {
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      return parseJsonc<Record<string, unknown>>(raw);
    } catch {
      return {};
    }
  }

  async getEffectiveConfig(languageId?: string): Promise<BlazeConfig> {
    const paths = getPaths();
    const globalRaw = await this.readJsoncFile(paths.configFile);
    const workspaceRaw = await this.readJsoncFile(path.join(this.workspaceRoot, 'blaze.config.json'));

    const merged = deepMerge(deepMerge({ ...DEFAULT_CONFIG }, globalRaw), workspaceRaw);
    const validated = BlazeConfigSchema.parse(merged);

    if (languageId && validated.languages[languageId]?.editor) {
      return {
        ...validated,
        editor: {
          ...validated.editor,
          ...validated.languages[languageId]!.editor,
        },
      };
    }

    return validated;
  }

  async updateSetting(
    scope: 'global' | 'workspace',
    keyPath: string[],
    value: unknown
  ): Promise<BlazeConfig> {
    const paths = getPaths();
    const targetFile =
      scope === 'global'
        ? paths.configFile
        : path.join(this.workspaceRoot, 'blaze.config.json');

    await fs.mkdir(path.dirname(targetFile), { recursive: true });
    let existing = '';
    try {
      existing = await fs.readFile(targetFile, 'utf8');
    } catch {
      existing = '// Blaze configuration\n{}\n';
    }

    const updated = applyJsoncEdit(existing, keyPath, value);
    await fs.writeFile(targetFile, updated, 'utf8');
    return this.getEffectiveConfig();
  }
}
