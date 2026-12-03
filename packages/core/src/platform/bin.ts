import fs from 'node:fs';
import path from 'node:path';

export function resolveBin(
  name: string,
  extraDirs: string[] = [],
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env
): string | null {
  if (!name) return null;

  // If name is already a path, check it directly
  if (path.isAbsolute(name) || name.includes(path.sep)) {
    return isExecutable(name, platform) ? path.resolve(name) : null;
  }

  const pathVar = env.PATH || env.Path || '';
  const searchDirs = [...extraDirs, ...pathVar.split(path.delimiter).filter(Boolean)];

  const exts =
    platform === 'win32'
      ? (env.PATHEXT || '.EXE;.CMD;.BAT;.COM')
          .split(';')
          .filter(Boolean)
          .map((e) => e.toLowerCase())
      : [''];

  const hasExt = platform === 'win32' && path.extname(name) !== '';

  for (const dir of searchDirs) {
    if (hasExt || platform !== 'win32') {
      const candidate = path.join(dir, name);
      if (isExecutable(candidate, platform)) {
        return candidate;
      }
    } else {
      const exact = path.join(dir, name);
      if (isExecutable(exact, platform)) {
        return exact;
      }
      for (const ext of exts) {
        const candidate = path.join(dir, `${name}${ext}`);
        if (isExecutable(candidate, platform)) {
          return candidate;
        }
      }
    }
  }

  return null;
}

function isExecutable(filePath: string, platform: NodeJS.Platform): boolean {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    if (platform === 'win32') return true;
    return (stat.mode & 0o111) !== 0;
  } catch {
    return false;
  }
}
