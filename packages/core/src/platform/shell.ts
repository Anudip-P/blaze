import { resolveBin } from './bin.ts';

export interface ShellInfo {
  bin: string;
  args: string[];
  name: string;
}

export function detectShell(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env
): ShellInfo {
  if (platform === 'win32') {
    const pwsh = resolveBin('pwsh.exe', [], platform, env) ?? resolveBin('powershell.exe', [], platform, env);
    if (pwsh) {
      return {
        bin: pwsh,
        args: ['-NoLogo'],
        name: pwsh.toLowerCase().includes('pwsh') ? 'PowerShell' : 'Windows PowerShell',
      };
    }
    const comspec = env.COMSPEC || 'cmd.exe';
    return {
      bin: comspec,
      args: [],
      name: 'Command Prompt',
    };
  }

  const envShell = env.SHELL;
  if (envShell) {
    const resolved = resolveBin(envShell, [], platform, env) ?? envShell;
    const base = resolved.split('/').pop() || 'shell';
    return { bin: resolved, args: [], name: base };
  }

  for (const candidate of ['zsh', 'bash', 'sh']) {
    const resolved = resolveBin(candidate, [], platform, env);
    if (resolved) {
      return { bin: resolved, args: [], name: candidate };
    }
  }

  return { bin: '/bin/sh', args: [], name: 'sh' };
}
