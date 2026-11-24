export { BACKGROUND_REMOVAL_TOOL_NAMES, BACKGROUND_REMOVAL_TOOL_SCHEMAS } from './schemas/background-removal-tools';
// remove_background — offline person cutout (MediaPipe selfie segmenter) into a
// new alpha asset; optional one-undo clip replacement. The heavy browser
// pipeline is imported lazily so node verifiers never load it.
import type { AgentContext } from '../context';
import type { BackgroundRemovalHost } from '../../background-removal/removalHost';
import type {
  BackgroundRemovalOutcome, BackgroundRemovalRequest,
} from '../../background-removal/runBackgroundRemoval';
import { isRemovalCancelled, removalSourceKind } from '../../background-removal/removalPlan';

type Args = Record<string, unknown>;
export type BackgroundRemovalRunner = (
  host: BackgroundRemovalHost,
  request: BackgroundRemovalRequest,
) => Promise<BackgroundRemovalOutcome>;

const defaultRunner: BackgroundRemovalRunner = async (host, request) => (
  (await import('../../background-removal/runBackgroundRemoval')).runBackgroundRemoval(host, request)
);
let runner: BackgroundRemovalRunner = defaultRunner;

/** Verification seam; null restores the browser pipeline. */
export function __setBackgroundRemovalRunnerForVerification(next: BackgroundRemovalRunner | null): void {
  runner = next ?? defaultRunner;
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

interface ResolvedSource {
  request: BackgroundRemovalRequest;
  itemId?: string;
}

function resolveSource(args: Args, ctx: AgentContext): ResolvedSource | { error: string } {
  const itemQuery = text(args.itemId);
  if (itemQuery) {
    const item = ctx.getState().items.find((it) => it.id === itemQuery || it.id.startsWith(itemQuery));
    if (!item) return { error: `no timeline clip ${itemQuery}` };
    if (!removalSourceKind(item.kind)) return { error: `clip ${item.id} is ${item.kind}; remove_background needs a video or image clip` };
    if (!item.src) return { error: `clip ${item.id} has no media source` };
    return {
      itemId: item.id,
      request: {
        source: { src: item.src, kind: item.kind, name: item.sourceFilename ?? item.name },
        ...(args.replaceClip === true ? { replaceItemId: item.id } : {}),
      },
    };
  }
  const assetQuery = text(args.assetId);
  if (!assetQuery) return { error: 'pass itemId (timeline clip) or assetId (media pool)' };
  if (args.replaceClip === true) return { error: 'replaceClip needs itemId (the clip to replace)' };
  const asset = ctx.getDoc().assets.find((a) => a.id === assetQuery || a.id.startsWith(assetQuery));
  if (!asset) return { error: `no media-pool asset ${assetQuery}` };
  if (!removalSourceKind(asset.kind)) return { error: `asset ${asset.id} is ${asset.kind}; remove_background needs video or image media` };
  return { request: { source: { src: asset.src, kind: asset.kind, name: asset.sourceFilename ?? asset.name } } };
}

export async function execBackgroundRemovalTool(name: string, args: Args, ctx: AgentContext): Promise<unknown> {
  if (name !== 'remove_background') return { error: `unknown tool ${name}` };
  const resolved = resolveSource(args, ctx);
  if ('error' in resolved) return resolved;
  try {
    const outcome = await runner(
      { commands: ctx.commands, getState: ctx.getState },
      { ...resolved.request, onNote: (note) => ctx.onToolProgress?.(note) },
    );
    return {
      ok: true,
      assetId: outcome.asset.id,
      assetName: outcome.asset.name,
      kind: outcome.kind,
      engine: outcome.engine,
      ...(outcome.fallbackReason ? { engineNote: outcome.fallbackReason } : {}),
      ...(resolved.itemId ? { sourceItemId: resolved.itemId } : {}),
      ...(outcome.replacedItemId ? { replacedItemId: outcome.replacedItemId } : {}),
      ...(resolved.request.replaceItemId && !outcome.replacedItemId
        ? { note: 'clip was not replaced (removed, locked track, or no longer a video/image clip); the asset was still added' }
        : {}),
      width: outcome.width,
      height: outcome.height,
      ...(outcome.framesProcessed !== undefined ? { framesProcessed: outcome.framesProcessed } : {}),
      ...(outcome.hasAudio !== undefined ? { hasAudio: outcome.hasAudio } : {}),
      format: outcome.kind === 'video' ? `webm/${outcome.codec ?? 'vp9'}+alpha` : 'png+alpha',
    };
  } catch (error) {
    if (isRemovalCancelled(error)) return { error: 'background removal was cancelled', cancelled: true };
    return { error: error instanceof Error ? error.message : String(error) };
  }
}
