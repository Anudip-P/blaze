export function isPathEqualOrInside(candidate: string, parent: string): boolean {
  if (!candidate || !parent) return false;
  if (candidate === parent) return true;
  const trimmed = parent.replace(/[/\\]+$/, '');
  if (!trimmed) return false;
  if (candidate === trimmed) return true;
  if (!candidate.startsWith(trimmed)) return false;
  const next = candidate[trimmed.length];
  return next === '/' || next === '\\';
}

export function replacePathPrefix(fullPath: string, oldPrefix: string, newPrefix: string): string {
  if (fullPath === oldPrefix) return newPrefix;
  const trimmedOld = oldPrefix.replace(/[/\\]+$/, '');
  const trimmedNew = newPrefix.replace(/[/\\]+$/, '');
  if (fullPath === trimmedOld) return trimmedNew;
  if (fullPath.startsWith(trimmedOld)) {
    const next = fullPath[trimmedOld.length];
    if (next === '/' || next === '\\') {
      return `${trimmedNew}${fullPath.slice(trimmedOld.length)}`;
    }
  }
  return fullPath;
}

export function pruneNestedPaths(paths: string[]): string[] {
  const unique = Array.from(new Set(paths.filter(Boolean)));
  return unique.filter(
    (p) => !unique.some((other) => other !== p && isPathEqualOrInside(p, other))
  );
}

export function toRelativePath(fullPath: string, workspacePath: string): string {
  if (!workspacePath) return fullPath;
  const trimmedRoot = workspacePath.replace(/[/\\]+$/, '');
  if (fullPath === trimmedRoot) return '.';
  if (fullPath.startsWith(trimmedRoot)) {
    const next = fullPath[trimmedRoot.length];
    if (next === '/' || next === '\\') {
      return fullPath.slice(trimmedRoot.length + 1);
    }
  }
  return fullPath;
}

export function getRenameSelectionEnd(name: string, isDir: boolean): number {
  if (isDir) return name.length;
  const dotIdx = name.lastIndexOf('.');
  // Don't strip dotfiles like ".gitignore" or ".env"
  if (dotIdx <= 0) return name.length;
  return dotIdx;
}

export function computeRangeSelection(
  orderedPaths: string[],
  anchorPath: string | null,
  targetPath: string
): string[] {
  const targetIdx = orderedPaths.indexOf(targetPath);
  if (targetIdx === -1) return [];
  const anchorIdx = anchorPath ? orderedPaths.indexOf(anchorPath) : -1;
  if (anchorIdx === -1) return [targetPath];
  const start = Math.min(anchorIdx, targetIdx);
  const end = Math.max(anchorIdx, targetIdx);
  return orderedPaths.slice(start, end + 1);
}

export function computeNextSelectionAfterDelete(
  orderedPaths: string[],
  deletedPaths: string[],
  focusedPath: string | null
): string | null {
  const isDeleted = (p: string) => deletedPaths.some((d) => isPathEqualOrInside(p, d));
  const remaining = orderedPaths.filter((p) => !isDeleted(p));
  if (remaining.length === 0) return null;

  const refIdx = focusedPath
    ? orderedPaths.indexOf(focusedPath)
    : orderedPaths.findIndex((p) => isDeleted(p));

  if (refIdx === -1) return remaining[0] ?? null;

  // Prefer the first remaining item at or after refIdx
  for (let i = refIdx; i < orderedPaths.length; i++) {
    const candidate = orderedPaths[i]!;
    if (!isDeleted(candidate)) return candidate;
  }
  // Otherwise fall back to the closest remaining item before refIdx
  for (let i = refIdx - 1; i >= 0; i--) {
    const candidate = orderedPaths[i]!;
    if (!isDeleted(candidate)) return candidate;
  }
  return remaining[0] ?? null;
}
