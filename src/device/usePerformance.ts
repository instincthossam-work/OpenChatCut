import { useEffect, useSyncExternalStore } from 'react';
import {
  ensureDeviceTierDetected,
  getPerformanceSnapshot,
  subscribePerformance,
  type PerformanceSnapshot,
} from './performanceStore';
import type { PerformanceSettings } from './performanceDefaults';

/** Detected tier, recommendation, user overrides and effective settings; starts detection once. */
export function usePerformanceSnapshot(): PerformanceSnapshot {
  useEffect(() => { void ensureDeviceTierDetected(); }, []);
  return useSyncExternalStore(subscribePerformance, getPerformanceSnapshot, getPerformanceSnapshot);
}

export function usePerformanceSettings(): PerformanceSettings {
  return usePerformanceSnapshot().settings;
}
