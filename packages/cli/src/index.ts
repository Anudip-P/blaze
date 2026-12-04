#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function main() {
  const args = process.argv.slice(2);

  if (args[0] === 'run' && args[1] === 'online') {
    console.log('not implemented, phase 2');
    process.exit(0);
  }

  const target = args[0] ? path.resolve(args[0]) : undefined;
  const repoDesktop = path.resolve(import.meta.dirname, '..', '..', '..', 'apps', 'desktop');

  if (fs.existsSync(repoDesktop)) {
    const child = spawn('bun', ['run', 'dev', ...(target ? [target] : [])], {
      cwd: repoDesktop,
      stdio: 'inherit',
      detached: true,
    });
    child.unref();
    return;
  }

  console.error(`Blaze desktop binary not found.${target ? ` Target: ${target}` : ''}`);
  process.exit(1);
}

main();
