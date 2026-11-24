// Preview cache paths that must survive pruning while a job builds or serves
// them. Two derivative jobs for the same key can overlap (an aborted job's
// cleanup runs while its replacement is still building), so protection is
// refcounted: an older job's release must not unprotect a newer job's path.

const activeCounts = new Map<string, number>();

/** Protect `path` until the returned release runs (idempotent per acquisition). */
export function protectPreviewPath(path: string): () => void {
  activeCounts.set(path, (activeCounts.get(path) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const remaining = (activeCounts.get(path) ?? 1) - 1;
    if (remaining > 0) activeCounts.set(path, remaining);
    else activeCounts.delete(path);
  };
}

export function activePreviewPaths(): ReadonlySet<string> {
  return new Set(activeCounts.keys());
}
