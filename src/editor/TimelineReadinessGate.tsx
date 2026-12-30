import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { AbsoluteFill, cancelRender, continueRender, delayRender } from 'remotion';
import { loadTimelineFonts } from '../fonts/projectFonts';
import { prepareTemplate } from '../template-host';
import type { TimelineState } from './types';
import { useT } from '../i18n/locale';
import { displaySurfaceError } from '../i18n/surfaceError';

interface TimelineReadinessGateProps {
  state: TimelineState;
  dependencies?: readonly TimelineState[];
  children: () => ReactNode;
}

function prepareTimelineTemplates(state: TimelineState): Promise<void> {
  const templates = state.items.filter((item) => item.kind === 'motion-graphic' && item.code);
  return Promise.all(templates.map(async (item) => {
    try {
      await prepareTemplate(item.code as string);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`${item.name} — compile error:\n${message}`);
    }
  })).then(() => undefined);
}

export function TimelineReadinessGate({ state, dependencies = [], children }: TimelineReadinessGateProps) {
  const t = useT();
  const [readinessStates] = useState(() => [state, ...dependencies]);
  const [handle] = useState(() => delayRender('Preparing project fonts and templates'));
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    let continued = false;
    const release = () => {
      if (continued) return;
      continued = true;
      continueRender(handle);
    };
    const fail = (reason: unknown) => {
      if (continued) return;
      continued = true;
      const readinessError = reason instanceof Error ? reason : new Error(String(reason));
      if (active) setError(readinessError.message);
      try {
        cancelRender(readinessError);
      } catch {
        // The Player keeps the explicit error UI above; headless rendering is already cancelled.
      }
    };
    Promise.resolve()
      .then(() => Promise.all(readinessStates.flatMap((entry) => [loadTimelineFonts(entry), prepareTimelineTemplates(entry)])))
      .then(
      () => { if (active) setReady(true); release(); },
      (reason: unknown) => fail(reason),
    );
    return () => { active = false; release(); };
  }, [handle, readinessStates]);

  if (error) {
    // Compile failures keep their raw detail for the template author; only
    // the label localizes. Other readiness failures collapse to a generic.
    const compile = /^([\s\S]+?) — compile error:\n([\s\S]+)$/.exec(error);
    const shown = compile
      ? `${compile[1]} — ${t('模板编译错误')}:\n${compile[2]}`
      : displaySurfaceError(error, t, '时间线准备失败，请重试。');
    return <AbsoluteFill style={{ color: '#f88', fontFamily: 'monospace', fontSize: 20, padding: 40, whiteSpace: 'pre-wrap' }}>{shown}</AbsoluteFill>;
  }
  return ready ? children() : null;
}
