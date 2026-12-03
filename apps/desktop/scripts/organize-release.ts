import fs from 'node:fs/promises';
import path from 'node:path';

const desktopDir = path.resolve(import.meta.dirname, '..');
const releaseDir = path.join(desktopDir, 'release');

async function movePortable(srcDirName: string, destFolderName: string): Promise<void> {
  const src = path.join(releaseDir, srcDirName);
  try {
    const stat = await fs.stat(src);
    if (!stat.isDirectory()) return;
  } catch {
    return;
  }
  const dest = path.join(releaseDir, destFolderName);
  await fs.rm(dest, { recursive: true, force: true });
  await fs.rename(src, dest);
}

await movePortable('win-unpacked', 'Portable_win');
await movePortable('linux-unpacked', 'Portable_linux');
for (const macDir of ['mac', 'mac-arm64', 'mac-universal']) {
  await movePortable(macDir, 'Portable_mac');
}
