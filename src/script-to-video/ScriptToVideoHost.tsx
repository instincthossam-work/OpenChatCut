// Mounted once by the editor workspace: owns the Script → Video run (so it
// survives closing the dialog) and opens the wizard on requestScriptToVideo().
import { useCallback, useEffect, useState } from 'react';
import type { ScriptToVideoHost as ScriptToVideoHostContext } from './browserDeps';
import { onScriptToVideoRequest } from './openRequest';
import { ScriptToVideoDialog } from './ScriptToVideoDialog';
import { useScriptToVideoRun } from './useScriptToVideoRun';
// Styles live here (not in the dialog) so the dialog renders in Node verifies.
import '../media/generate-image.css';
import './script-to-video.css';

export function ScriptToVideoHost({ ctx }: { ctx: ScriptToVideoHostContext }) {
  const [open, setOpen] = useState<{ topic?: string } | null>(null);
  const run = useScriptToVideoRun(ctx);
  const { reset } = run;
  useEffect(() => onScriptToVideoRequest((topic) => {
    reset();
    setOpen({ ...(topic ? { topic } : {}) });
  }), [reset]);
  const close = useCallback(() => setOpen(null), []);
  return open ? <ScriptToVideoDialog run={run} onClose={close} initialTopic={open.topic} /> : null;
}
