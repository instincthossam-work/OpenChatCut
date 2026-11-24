// Wizard run state: owned by ScriptToVideoHost (always mounted), so closing
// the dialog never loses a run in progress; Cancel aborts every pending step
// and nothing is committed (assembly is the last, single-batch step).
import { useCallback, useEffect, useRef, useState } from 'react';
import { createBrowserDeps, type ScriptToVideoHost, type ScriptToVideoPreflight } from './browserDeps';
import { runScriptToVideo, ScriptToVideoError, type ScriptToVideoErrorCode, type ScriptToVideoResult } from './orchestrator';
import type { ScriptToVideoOptions, ScriptToVideoProgress } from './types';

export type ScriptToVideoRunState =
  | { phase: 'idle' }
  | { phase: 'running'; startedAt: number; progress: ScriptToVideoProgress }
  | { phase: 'done'; result: ScriptToVideoResult; elapsedMs: number }
  | { phase: 'error'; message: string; code?: ScriptToVideoErrorCode };

export function useScriptToVideoRun(host: ScriptToVideoHost) {
  const [state, setState] = useState<ScriptToVideoRunState>({ phase: 'idle' });
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; controller.current?.abort(); }, []);
  const update = useCallback((next: ScriptToVideoRunState) => { if (mounted.current) setState(next); }, []);

  const start = useCallback(async (options: ScriptToVideoOptions, preflight: ScriptToVideoPreflight) => {
    if (controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    const startedAt = Date.now();
    update({ phase: 'running', startedAt, progress: { stage: 'preflight', fraction: 0 } });
    try {
      const result = await runScriptToVideo(options, createBrowserDeps(host, preflight), {
        signal: abort.signal,
        onProgress: (progress) => { if (!abort.signal.aborted) update({ phase: 'running', startedAt, progress }); },
      });
      update({ phase: 'done', result, elapsedMs: Date.now() - startedAt });
    } catch (error) {
      if (abort.signal.aborted) return;
      update({
        phase: 'error',
        message: error instanceof Error ? error.message : String(error),
        ...(error instanceof ScriptToVideoError ? { code: error.code } : {}),
      });
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  }, [host, update]);

  const cancel = useCallback(() => {
    const abort = controller.current;
    if (!abort) return;
    controller.current = null;
    abort.abort();
    update({ phase: 'error', message: 'Script to video was cancelled.', code: 'cancelled' });
  }, [update]);

  const reset = useCallback(() => { if (!controller.current) update({ phase: 'idle' }); }, [update]);

  return { state, start, cancel, reset };
}

export type ScriptToVideoRunHandle = ReturnType<typeof useScriptToVideoRun>;
