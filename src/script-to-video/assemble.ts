// Turns a planned layout + resolved scene media into ONE batch of reducer
// actions: a new sequence at the chosen aspect with visual, title, voice,
// caption and music lanes. Dispatched through `commands.batch`, the whole
// assembly is a single undo step (pure — ids come from `newId`).
import type { CaptionsData, CaptionTemplate } from '../captions/types';
import { sourceRevisionOf } from '../editor/mediaSourceRevision';
import type { AtomicAction } from '../editor/reduce';
import type { MediaAsset, Timeline, TimelineItem, TrackFlags } from '../editor/types';
import type { Tpl } from '../types';
import type { LayoutSegment, TimelineLayout } from './types';
import { BGM_VOLUME } from './layout';

export type ResolvedVisual =
  | { kind: 'video' | 'image'; asset: MediaAsset }
  | { kind: 'solid'; color: string };

export interface ResolvedScene {
  voiceAsset?: MediaAsset;
  visual: ResolvedVisual;
}

export interface AssemblyInput {
  layout: TimelineLayout;
  scenes: readonly ResolvedScene[];
  bgmAsset?: MediaAsset;
  name: string;
  /** Tab order for the new sequence (max existing order + 1). */
  order: number;
  captionTemplate: CaptionTemplate;
  /** Arabic motion title (mg-kinetic-slam); used on 16:9 where its design box fits. */
  titleTemplate?: Tpl;
  newId?: (prefix: string) => string;
}

export interface AssemblyPlan {
  actions: AtomicAction[];
  timelineId: string;
  tracks: { captions: string; titles: string; visuals: string; voice: string; music?: string };
  itemCount: number;
  assetIds: string[];
}

type NewItem = Omit<TimelineItem, 'startFrame'>;
const defaultId = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

/** Media whose orientation differs from the canvas gets the blurred background fill. */
function needsBackgroundFill(asset: MediaAsset, layout: TimelineLayout): boolean {
  if (!asset.width || !asset.height) return true;
  const canvas = layout.width / layout.height;
  const media = asset.width / asset.height;
  return Math.abs(Math.log(media / canvas)) > 0.08;
}

function mediaItem(asset: MediaAsset, kind: 'video' | 'image' | 'audio', track: string, seg: LayoutSegment, id: string): NewItem {
  return {
    id,
    track,
    kind,
    name: asset.name,
    durationInFrames: seg.durationInFrames,
    src: asset.src,
    sourceAssetId: asset.id,
    sourceRevision: sourceRevisionOf(asset),
    ...(asset.sourceFilename ? { sourceFilename: asset.sourceFilename } : {}),
    ...(asset.width ? { width: asset.width } : {}),
    ...(asset.height ? { height: asset.height } : {}),
    ...(kind !== 'image' ? { srcInFrame: seg.srcInFrame } : {}),
    ...(seg.playbackRate !== 1 ? { playbackRate: seg.playbackRate } : {}),
  };
}

function titleItem(text: string, durationInFrames: number, track: string, layout: TimelineLayout, tpl: Tpl | undefined, id: string): NewItem {
  if (tpl && layout.width > layout.height) {
    return {
      id, track, kind: 'motion-graphic', templateId: tpl.id, name: tpl.name, code: tpl.code,
      props: { ...tpl.props, headline: text, subtext: '' },
      width: tpl.width, height: tpl.height, durationInFrames,
    };
  }
  return {
    id, track, kind: 'text', name: text.slice(0, 40), durationInFrames,
    width: layout.width, height: layout.height,
    props: {
      text, fontFamily: 'Cairo', fontSize: Math.round(Math.min(layout.width, layout.height) * 0.085),
      fontWeight: 900, color: '#ffffff', align: 'center', lineHeight: 1.4,
    },
  };
}

export function buildAssemblyActions(input: AssemblyInput): AssemblyPlan {
  const { layout } = input;
  const newId = input.newId ?? defaultId;
  const hasMusic = Boolean(input.bgmAsset && layout.bgmSegments.length);
  const tracks = {
    captions: newId('track'), titles: newId('track'), visuals: newId('track'), voice: newId('track'),
    ...(hasMusic ? { music: newId('track') } : {}),
  };
  const trackFlags: Record<string, TrackFlags> = {
    [tracks.captions]: { kind: 'caption', name: 'Captions' },
    [tracks.titles]: { kind: 'video', name: 'Titles' },
    [tracks.visuals]: { kind: 'video', name: 'Visuals' },
    [tracks.voice]: { kind: 'audio', name: 'Voiceover', role: 'anchor' },
    ...(tracks.music ? { [tracks.music]: { kind: 'audio', name: 'Music', role: 'follower' } } : {}),
  };
  const timeline: Timeline = {
    id: newId('tl'), name: input.name, order: input.order,
    fps: layout.fps, width: layout.width, height: layout.height, fit: 'contain',
    items: [], selectedId: null,
    // Top → bottom; the visuals lane is the bottom video track (V1), which the
    // background fill requires.
    trackOrder: [tracks.captions, tracks.titles, tracks.visuals, tracks.voice, ...(tracks.music ? [tracks.music] : [])],
    tracks: trackFlags,
  };
  const actions: AtomicAction[] = [{ type: 'tl.create', timeline, activate: true }];
  const assets = new Map<string, MediaAsset>();
  const add = (item: NewItem, startFrame: number) => actions.push({ type: 'add', item, startFrame });
  const items: Array<[NewItem, number]> = [];

  layout.scenes.forEach((scene, index) => {
    const resolved = input.scenes[index];
    if (!resolved) return;
    const visual = resolved.visual;
    for (const seg of scene.visualSegments) {
      if (visual.kind === 'solid') {
        items.push([{
          id: newId('item'), track: tracks.visuals, kind: 'solid', name: `Scene ${index + 1}`,
          durationInFrames: seg.durationInFrames, width: layout.width, height: layout.height,
          props: { color: visual.color },
        }, seg.startFrame]);
        continue;
      }
      assets.set(visual.asset.id, visual.asset);
      const item = mediaItem(visual.asset, visual.kind, tracks.visuals, seg, newId('item'));
      if (visual.kind === 'video') item.volume = 0;
      if (needsBackgroundFill(visual.asset, layout)) item.backgroundFill = true;
      items.push([item, seg.startFrame]);
    }
    if (scene.title) {
      items.push([titleItem(scene.title.text, scene.title.durationInFrames, tracks.titles, layout, input.titleTemplate, newId('item')), scene.title.startFrame]);
    }
    if (resolved.voiceAsset && scene.voice) {
      const voice = resolved.voiceAsset;
      assets.set(voice.id, voice);
      const frames = Math.max(1, Math.min(scene.voice.durationInFrames, voice.durationInFrames || scene.voice.durationInFrames));
      const item = mediaItem(voice, 'audio', tracks.voice, { startFrame: scene.voice.startFrame, durationInFrames: frames, srcInFrame: 0, playbackRate: 1 }, newId('item'));
      item.volume = 1;
      items.push([item, scene.voice.startFrame]);
    }
  });

  if (input.bgmAsset && tracks.music) {
    const bgm = input.bgmAsset;
    assets.set(bgm.id, bgm);
    const fade = Math.round(layout.fps * 1.5);
    layout.bgmSegments.forEach((seg, index) => {
      const item = mediaItem(bgm, 'audio', tracks.music!, seg, newId('item'));
      item.volume = BGM_VOLUME;
      if (index === 0) item.fadeInFrames = Math.min(fade, seg.durationInFrames);
      if (index === layout.bgmSegments.length - 1) item.fadeOutFrames = Math.min(fade, seg.durationInFrames);
      items.push([item, seg.startFrame]);
    });
  }

  // Pool assets first so every placed clip resolves its source in the same step.
  for (const asset of assets.values()) actions.push({ type: 'addAsset', asset, durationFps: layout.fps });
  for (const [item, start] of items) add(item, start);

  const captions: CaptionsData = {
    enabled: true,
    template: input.captionTemplate,
    pacing: 'word',
    words: layout.captionWords,
    offsetFrames: 0,
  };
  actions.push({ type: 'setCaptions', captions, track: tracks.captions });
  // Leave nothing selected so the new sequence opens clean.
  actions.push({ type: 'select', id: null });
  return { actions, timelineId: timeline.id, tracks, itemCount: items.length, assetIds: [...assets.keys()] };
}
