import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { AntigravityAgentModel, AntigravityAgentStatus } from '../../../shared/antigravity-agent';
import { fetchAntigravityModels, fetchAntigravityStatus } from '../../agent/antigravity/client';
import { applyAntigravityAgentStatus } from '../../agent/model-selection';
import { t } from '../../i18n/locale';
import { displaySettingsError } from './settingsError';

export interface AntigravitySettingsController {
  readonly status: AntigravityAgentStatus | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly modelBusy: boolean;
  readonly modelError: string | null;
  readonly models: readonly AntigravityAgentModel[];
  readonly refresh: () => Promise<AntigravityAgentStatus | null>;
  readonly discoverModels: () => Promise<readonly AntigravityAgentModel[]>;
}

function useMountedRef(): RefObject<boolean> {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  return mounted;
}

/**
 * Antigravity has no in-app sign-in: the `agy` CLI owns credentials and the user
 * logs in via their terminal. This controller reads status and discovers models,
 * then republishes both to the agent model registry.
 */
export function useAntigravitySettings(enabled: boolean): AntigravitySettingsController {
  const mounted = useMountedRef();
  const [status, setStatus] = useState<AntigravityAgentStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [models, setModels] = useState<readonly AntigravityAgentModel[]>([]);
  const [modelBusy, setModelBusy] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);

  const refresh = useCallback(async (): Promise<AntigravityAgentStatus | null> => {
    setLoading(true);
    setError(null);
    try {
      const next = await fetchAntigravityStatus();
      if (!mounted.current) return next;
      setStatus(next);
      setLoading(false);
      applyAntigravityAgentStatus(next);
      return next;
    } catch {
      if (mounted.current) {
        setLoading(false);
        setError(t('无法连接 Antigravity 服务，请确认开发服务正在运行。'));
      }
      return null;
    }
  }, [mounted]);

  const discoverModels = useCallback(async (): Promise<readonly AntigravityAgentModel[]> => {
    setModelBusy(true);
    setModelError(null);
    try {
      const response = await fetchAntigravityModels();
      if (!mounted.current) return response.models;
      setModels(response.models);
      setModelBusy(false);
      if (response.error) setModelError(displaySettingsError(response.error, t));
      const current = await fetchAntigravityStatus().catch(() => null);
      if (current && mounted.current) {
        setStatus(current);
        applyAntigravityAgentStatus(current, undefined, undefined, response.models);
      }
      return response.models;
    } catch {
      if (mounted.current) {
        setModelBusy(false);
        setModelError(t('无法读取 Antigravity 模型列表，请稍后重试。'));
      }
      return [];
    }
  }, [mounted]);

  useEffect(() => { if (enabled) void refresh(); }, [enabled, refresh]);

  return { status, loading, error, modelBusy, modelError, models, refresh, discoverModels };
}
