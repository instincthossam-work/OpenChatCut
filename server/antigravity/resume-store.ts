/**
 * Antigravity CLI conversation ids, remembered between Agent runs so a follow-up
 * message can `--conversation` instead of cold-starting.
 */

const MAX_ENTRIES = 64;

const sessions = new Map<string, string>();

export interface AntigravitySessionScope {
  readonly projectId: string;
  readonly sessionGeneration: string;
  readonly model: string;
}

export function antigravitySessionKey(scope: AntigravitySessionScope): string {
  return `${scope.projectId}\0${scope.sessionGeneration}\0${scope.model}`;
}

export function recallAntigravitySession(key: string): string | null {
  const sessionId = sessions.get(key);
  if (sessionId === undefined) return null;
  // Refresh recency
  sessions.delete(key);
  sessions.set(key, sessionId);
  return sessionId;
}

export function rememberAntigravitySession(key: string, sessionId: string): void {
  if (!sessionId) return;
  sessions.delete(key);
  sessions.set(key, sessionId);
  while (sessions.size > MAX_ENTRIES) {
    const oldest = sessions.keys().next();
    if (oldest.done) break;
    sessions.delete(oldest.value);
  }
}

export function forgetAntigravitySession(key: string): void {
  sessions.delete(key);
}

/** Test seam: the store is process-global, so verify runs must start clean. */
export function resetAntigravitySessionsForTest(): void {
  sessions.clear();
}

export function antigravitySessionCountForTest(): number {
  return sessions.size;
}
