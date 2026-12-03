import { describe, expect, test, beforeAll, afterAll } from 'bun:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getBlazeConfigRoot, toFileUri } from '../src/platform/paths.ts';
import { decodeBuffer, encodeText } from '../src/platform/encoding.ts';
import { checkCaseMismatch } from '../src/platform/fs-case.ts';
import { resolveBin } from '../src/platform/bin.ts';
import { detectShell } from '../src/platform/shell.ts';
import * as fsService from '../src/fs/service.ts';
import { startCoreServer } from '../src/server.ts';

describe('Platform abstractions', () => {
  test('getBlazeConfigRoot resolves per-OS config dirs', () => {
    expect(getBlazeConfigRoot('darwin', {}, '/Users/dev')).toBe(
      path.join('/Users/dev', 'Library', 'Application Support', 'Blaze')
    );
    expect(getBlazeConfigRoot('win32', { APPDATA: 'C:\\Users\\dev\\AppData\\Roaming' }, 'C:\\Users\\dev')).toBe(
      path.join('C:\\Users\\dev\\AppData\\Roaming', 'Blaze')
    );
    expect(getBlazeConfigRoot('linux', { XDG_CONFIG_HOME: '/home/dev/.cfg' }, '/home/dev')).toBe(
      path.join('/home/dev/.cfg', 'blaze')
    );
    expect(getBlazeConfigRoot('linux', {}, '/home/dev')).toBe(
      path.join('/home/dev', '.config', 'blaze')
    );
  });

  test('toFileUri produces valid file:// URI for spaces and unicode', () => {
    const uri = toFileUri(path.join(os.tmpdir(), 'my folder', 'café.ts'));
    expect(uri.startsWith('file://')).toBe(true);
    expect(uri).toContain('my%20folder');
    expect(uri).toContain('caf%C3%A9.ts');
  });

  test('resolveBin finds git in PATH', () => {
    const git = resolveBin('git');
    expect(git).not.toBeNull();
  });

  test('detectShell returns a valid shell without hardcoding /bin/bash', () => {
    const winShell = detectShell('win32', { COMSPEC: 'cmd.exe', PATH: '' });
    expect(winShell.bin).toBe('cmd.exe');
    const macShell = detectShell('darwin', { SHELL: '/bin/zsh', PATH: '' });
    expect(macShell.bin).toBe('/bin/zsh');
  });
});

describe('Encoding, EOL, BOM, and nested unicode paths', () => {
  let tmpRoot: string;

  beforeAll(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'blaze-test-'));
  });

  afterAll(async () => {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  test('preserves CRLF and UTF-8 BOM on round-trip', () => {
    const input = 'line1\r\nline2\r\n';
    const encoded = encodeText(input, { eol: 'CRLF', bom: true });
    expect(encoded[0]).toBe(0xef);
    expect(encoded[1]).toBe(0xbb);
    expect(encoded[2]).toBe(0xbf);

    const decoded = decodeBuffer(encoded);
    expect(decoded.bom).toBe(true);
    expect(decoded.eol).toBe('CRLF');
    expect(decoded.text).toBe(input);
  });

  test('handles nested dirs with spaces and unicode names', async () => {
    const nestedDir = path.join(tmpRoot, 'folder with spaces', '日本語ディレクトリ', 'sub dir 🚀');
    const filePath = path.join(nestedDir, 'hello world (1).ts');
    await fsService.createFile(filePath, 'export const x = 42;\n');

    const entries = await fsService.listDir(nestedDir);
    expect(entries.length).toBe(1);
    expect(entries[0]?.name).toBe('hello world (1).ts');

    const read = await fsService.readFile(filePath);
    expect(read.content).toBe('export const x = 42;\n');
    expect(read.eol).toBe('LF');
  });

  test('detects case mismatch on Windows/macOS', async () => {
    if (process.platform !== 'win32' && process.platform !== 'darwin') return;
    const actualPath = path.join(tmpRoot, 'README.md');
    await fsService.createFile(actualPath, '# Blaze\n');

    const mismatch = await checkCaseMismatch(path.join(tmpRoot, 'readme.md'));
    expect(mismatch).not.toBeNull();
    expect(mismatch?.actualName).toBe('README.md');
    expect(mismatch?.requestedName).toBe('readme.md');
  });
});

describe('Core Server RPC & Auth', () => {
  test('rejects unauthenticated requests and serves authenticated WS + REST', async () => {
    const core = startCoreServer({ port: 0, token: 'secret-test-token' });
    try {
      const unauth = await fetch(`http://127.0.0.1:${core.port}/api/rpc`, {
        method: 'POST',
        body: JSON.stringify({ id: '1', channel: 'sys', method: 'ping' }),
      });
      expect(unauth.status).toBe(401);

      const authRes = await fetch(`http://127.0.0.1:${core.port}/api/rpc`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer secret-test-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id: '1', channel: 'sys', method: 'ping' }),
      });
      expect(authRes.status).toBe(200);
      const data = (await authRes.json()) as { ok: boolean; result: { pong: boolean } };
      expect(data.ok).toBe(true);
      expect(data.result.pong).toBe(true);
    } finally {
      core.stop();
    }
  });
});
