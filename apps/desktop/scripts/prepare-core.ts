import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const desktopDir = path.resolve(import.meta.dirname, '..');
const repoRoot = path.resolve(desktopDir, '..', '..');
const coreResDir = path.join(desktopDir, 'resources', 'core');
const lydellDest = path.join(coreResDir, 'node_modules', '@lydell');
const bunCacheDir = path.join(repoRoot, 'node_modules', '.bun');

await fs.mkdir(lydellDest, { recursive: true });

async function ensureExecutablePerms(dir: string): Promise<void> {
  if (process.platform === 'win32') return;
  try {
    const items = await fs.readdir(dir, { withFileTypes: true });
    for (const item of items) {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) {
        await ensureExecutablePerms(full);
      } else if (item.name === 'spawn-helper' || item.name.endsWith('.node')) {
        await fs.chmod(full, 0o755);
        if (process.platform === 'darwin') {
          spawnSync('codesign', ['--force', '--sign', '-', full], { stdio: 'ignore' });
        }
      }
    }
  } catch {
    // Ignore permission errors
  }
}

async function copyLydellDir(srcLydell: string): Promise<void> {
  try {
    const pkgs = await fs.readdir(srcLydell, { withFileTypes: true });
    for (const pkg of pkgs) {
      if (!pkg.isDirectory()) continue;
      const src = path.join(srcLydell, pkg.name);
      const dst = path.join(lydellDest, pkg.name);
      await fs.rm(dst, { recursive: true, force: true });
      await fs.cp(src, dst, { recursive: true, dereference: true });
    }
  } catch {
    // Skip if layout differs
  }
}

// Copy @lydell/node-pty and platform prebuild packages from Bun's .bun store
try {
  const entries = await fs.readdir(bunCacheDir, { withFileTypes: true });
  for (const ent of entries) {
    if (!ent.isDirectory() || !ent.name.startsWith('@lydell+node-pty')) continue;
    await copyLydellDir(path.join(bunCacheDir, ent.name, 'node_modules', '@lydell'));
  }
} catch {
  // Fallback if .bun store is absent
}

// Fallback: also check hoisted node_modules/@lydell in repo root or @blaze/core
await copyLydellDir(path.join(repoRoot, 'node_modules', '@lydell'));
await copyLydellDir(path.join(repoRoot, 'packages', 'core', 'node_modules', '@lydell'));
await ensureExecutablePerms(lydellDest);

const outBin = path.join(coreResDir, process.platform === 'win32' ? 'blaze-core.exe' : 'blaze-core');
const coreEntry = path.join(repoRoot, 'packages', 'core', 'src', 'index.ts');

const res = spawnSync(
  process.execPath,
  ['build', coreEntry, '--compile', '--outfile', outBin, '--external', '@lydell/node-pty'],
  { cwd: repoRoot, stdio: 'inherit' }
);

if (res.status !== 0) {
  process.exit(res.status ?? 1);
}
