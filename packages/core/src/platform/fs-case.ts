import fs from 'node:fs/promises';
import path from 'node:path';

export interface CaseMismatchInfo {
  requestedPath: string;
  actualPath: string;
  requestedName: string;
  actualName: string;
}

/**
 * On case-insensitive filesystems (Windows, macOS), checks whether the requested
 * file path differs in casing from the actual entry on disk.
 */
export async function checkCaseMismatch(
  targetPath: string,
  platform: NodeJS.Platform = process.platform
): Promise<CaseMismatchInfo | null> {
  if (platform !== 'win32' && platform !== 'darwin') {
    return null;
  }

  const resolved = path.resolve(targetPath);
  const dir = path.dirname(resolved);
  const base = path.basename(resolved);

  try {
    const entries = await fs.readdir(dir);
    if (entries.includes(base)) {
      return null;
    }
    const lowerBase = base.toLowerCase();
    const match = entries.find((entry) => entry.toLowerCase() === lowerBase);
    if (match) {
      return {
        requestedPath: resolved,
        actualPath: path.join(dir, match),
        requestedName: base,
        actualName: match,
      };
    }
  } catch {
    // Directory doesn't exist or isn't readable
  }
  return null;
}
