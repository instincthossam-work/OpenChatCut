// Capability-driven choices for Script → Video (pure): which visual sources to
// try per scene, offline colour cards, stock-result ranking, AI-image prompts.
import type { AspectPreset, ScriptScene, ScriptToVideoWarning, VisualAttempt, VisualSource } from './types';

export interface ScriptToVideoCaps {
  /** Stock search key configured (Pexels/Pixabay/Unsplash/Firecrawl). */
  stock: boolean;
  /** Some image generator is ready (API key or the agy subscription route). */
  image: boolean;
  /** Edge TTS risk acknowledged by the user (Settings → Voice → Edge). */
  edgeVoice: boolean;
}

export interface VisualPlanChoice {
  attempts: VisualAttempt[];
  warnings: ScriptToVideoWarning[];
}

/** Ordered sources per scene; `offline` is always last and never fails. */
export function planVisualAttempts(requested: VisualSource, caps: Pick<ScriptToVideoCaps, 'stock' | 'image'>): VisualPlanChoice {
  const warnings: ScriptToVideoWarning[] = [];
  const attempts: VisualAttempt[] = [];
  const wantStock = requested === 'auto' || requested === 'stock';
  const wantImage = requested === 'auto' || requested === 'ai-image';
  if (wantStock) {
    if (caps.stock) attempts.push('stock');
    else if (requested === 'stock') warnings.push('stock_unavailable');
  }
  if (wantImage) {
    if (caps.image) attempts.push('ai-image');
    else if (requested === 'ai-image') warnings.push('image_unavailable');
  }
  attempts.push('offline');
  return { attempts, warnings };
}

/** Dark, high-contrast card colours that keep white captions readable. */
export const OFFLINE_PALETTE = ['#0f172a', '#1e1b4b', '#14532d', '#7c2d12', '#312e81', '#134e4a', '#3b0764', '#1f2937'] as const;

export function offlineColor(sceneIndex: number): string {
  return OFFLINE_PALETTE[((sceneIndex % OFFLINE_PALETTE.length) + OFFLINE_PALETTE.length) % OFFLINE_PALETTE.length]!;
}

/** Title text for an offline card: the scene title, else the first words of the narration. */
export function offlineTitle(scene: Pick<ScriptScene, 'title' | 'narration'>, maxWords = 6): string {
  const title = scene.title?.trim();
  if (title) return title;
  const words = scene.narration.trim().split(/\s+/u).filter(Boolean);
  return words.slice(0, maxWords).join(' ') + (words.length > maxWords ? '…' : '');
}

export interface StockCandidate {
  kind: string;
  importUrl: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
}

/**
 * Best stock video for a scene: matching orientation first, then clips that
 * already cover the scene, then the longest; unknown kinds are dropped.
 */
export function rankStockResults<T extends StockCandidate>(results: readonly T[], aspect: AspectPreset, sceneSeconds: number, used: ReadonlySet<string> = new Set()): T[] {
  const orientationScore = (r: T): number => {
    if (!r.width || !r.height) return 1;
    const ratio = r.width / r.height;
    if (aspect === '9:16') return ratio < 0.9 ? 2 : 0;
    if (aspect === '16:9') return ratio > 1.1 ? 2 : 0;
    return ratio >= 0.8 && ratio <= 1.25 ? 2 : 1;
  };
  return results
    .filter((r) => r.kind === 'video' && /^https?:\/\//u.test(r.importUrl) && !used.has(r.importUrl))
    .map((r, index) => ({ r, index }))
    .sort((a, b) => {
      const o = orientationScore(b.r) - orientationScore(a.r);
      if (o) return o;
      const coverA = (a.r.durationSeconds ?? 0) >= sceneSeconds ? 1 : 0;
      const coverB = (b.r.durationSeconds ?? 0) >= sceneSeconds ? 1 : 0;
      if (coverA !== coverB) return coverB - coverA;
      return a.index - b.index;
    })
    .map(({ r }) => r);
}

/** English AI-image prompt for a scene (no text in frame, matching the aspect). */
export function imagePromptFor(scene: Pick<ScriptScene, 'visual' | 'keywords'>, topic: string, aspect: AspectPreset): string {
  const subject = scene.visual?.trim() || scene.keywords.join(', ') || topic.trim();
  const framing = aspect === '9:16' ? 'vertical 9:16 composition' : aspect === '16:9' ? 'wide 16:9 composition' : 'square composition';
  return `${subject}. Cinematic, photorealistic, natural light, ${framing}, no text, no letters, no logos, no watermark.`;
}
