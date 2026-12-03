import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

export interface BlazePaths {
  globalConfig: string;
  configFile: string;
  keybindingsFile: string;
  themesDir: string;
  lspDir: string;
  stateDir: string;
  logsDir: string;
}

export function getBlazeConfigRoot(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  homeDir: string = os.homedir()
): string {
  if (platform === 'darwin') {
    return path.join(homeDir, 'Library', 'Application Support', 'Blaze');
  }
  if (platform === 'win32') {
    const appData = env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
    return path.join(appData, 'Blaze');
  }
  const xdg = env.XDG_CONFIG_HOME || path.join(homeDir, '.config');
  return path.join(xdg, 'blaze');
}

export function getPaths(): BlazePaths {
  const globalConfig = getBlazeConfigRoot();
  return {
    globalConfig,
    configFile: path.join(globalConfig, 'blaze.config.json'),
    keybindingsFile: path.join(globalConfig, 'keybindings.json'),
    themesDir: path.join(globalConfig, 'themes'),
    lspDir: path.join(globalConfig, 'lsp'),
    stateDir: path.join(globalConfig, 'state'),
    logsDir: path.join(globalConfig, 'logs'),
  };
}

export function toFileUri(fsPath: string): string {
  return pathToFileURL(path.resolve(fsPath)).href;
}
