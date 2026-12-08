import { describe, expect, test } from 'bun:test';
import {
  computeNextSelectionAfterDelete,
  computeRangeSelection,
  getRenameSelectionEnd,
  isPathEqualOrInside,
  pruneNestedPaths,
  replacePathPrefix,
  toRelativePath,
} from '../src/lib/explorerUtils';

describe('explorerUtils', () => {
  test('isPathEqualOrInside handles exact matches, nested paths, and sibling prefixes', () => {
    expect(isPathEqualOrInside('/ws/src', '/ws/src')).toBe(true);
    expect(isPathEqualOrInside('/ws/src/index.ts', '/ws/src')).toBe(true);
    expect(isPathEqualOrInside('/ws/src/index.ts', '/ws/src/')).toBe(true);
    expect(isPathEqualOrInside('/ws/src-old/index.ts', '/ws/src')).toBe(false);
    expect(isPathEqualOrInside('C:\\ws\\src\\a.ts', 'C:\\ws\\src')).toBe(true);
    expect(isPathEqualOrInside('C:\\ws\\src2\\a.ts', 'C:\\ws\\src')).toBe(false);
  });

  test('replacePathPrefix updates exact and nested paths without touching siblings', () => {
    expect(replacePathPrefix('/ws/src', '/ws/src', '/ws/lib')).toBe('/ws/lib');
    expect(replacePathPrefix('/ws/src/sub/a.ts', '/ws/src', '/ws/lib')).toBe('/ws/lib/sub/a.ts');
    expect(replacePathPrefix('/ws/src-other/a.ts', '/ws/src', '/ws/lib')).toBe('/ws/src-other/a.ts');
  });

  test('pruneNestedPaths removes descendants when an ancestor folder is selected', () => {
    const pruned = pruneNestedPaths([
      '/ws/src',
      '/ws/src/a.ts',
      '/ws/src/nested/b.ts',
      '/ws/README.md',
      '/ws/src',
    ]);
    expect(pruned).toEqual(['/ws/src', '/ws/README.md']);
  });

  test('toRelativePath formats workspace-relative paths cleanly', () => {
    expect(toRelativePath('/ws/src/index.ts', '/ws')).toBe('src/index.ts');
    expect(toRelativePath('/ws', '/ws')).toBe('.');
    expect(toRelativePath('/other/file.ts', '/ws')).toBe('/other/file.ts');
  });

  test('getRenameSelectionEnd selects stem for files and full name for dotfiles/folders', () => {
    expect(getRenameSelectionEnd('Explorer.tsx', false)).toBe(8);
    expect(getRenameSelectionEnd('app.test.ts', false)).toBe(8);
    expect(getRenameSelectionEnd('.gitignore', false)).toBe(10);
    expect(getRenameSelectionEnd('Makefile', false)).toBe(8);
    expect(getRenameSelectionEnd('my.folder', true)).toBe(9);
  });

  test('computeRangeSelection handles forward and backward Shift selections', () => {
    const items = ['/ws/a', '/ws/b', '/ws/c', '/ws/d', '/ws/e'];
    expect(computeRangeSelection(items, '/ws/b', '/ws/d')).toEqual(['/ws/b', '/ws/c', '/ws/d']);
    expect(computeRangeSelection(items, '/ws/d', '/ws/b')).toEqual(['/ws/b', '/ws/c', '/ws/d']);
    expect(computeRangeSelection(items, null, '/ws/c')).toEqual(['/ws/c']);
  });

  test('computeNextSelectionAfterDelete picks next remaining row or falls back to previous', () => {
    const items = ['/ws/dir', '/ws/dir/a.ts', '/ws/dir/b.ts', '/ws/c.ts', '/ws/d.ts'];
    expect(computeNextSelectionAfterDelete(items, ['/ws/dir'], '/ws/dir')).toBe('/ws/c.ts');
    expect(computeNextSelectionAfterDelete(items, ['/ws/d.ts'], '/ws/d.ts')).toBe('/ws/c.ts');
    expect(computeNextSelectionAfterDelete(items, ['/ws/dir', '/ws/c.ts', '/ws/d.ts'], '/ws/c.ts')).toBeNull();
  });
});
