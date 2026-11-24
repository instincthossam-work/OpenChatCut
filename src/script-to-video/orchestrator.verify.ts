// Script → Video orchestrator with fake dependencies: stage order, fallbacks,
// warnings, Edge acknowledgement handling, cancellation and the single commit.
import assert from 'node:assert/strict';
import { CURRENT_PROJECT_VERSION } from '../../shared/project-version';
import { historyReduce } from '../editor/reduce';
import type { AtomicAction } from '../editor/reduce';
import type { MediaAsset, ProjectDoc } from '../editor/types';
import {
  runScriptToVideo, ScriptToVideoError, VoiceNotAcknowledgedError, type ScriptToVideoDeps,
} from './orchestrator';
import type { ScriptToVideoOptions, ScriptToVideoProgress } from './types';

const FPS = 30;
const reply = JSON.stringify({
  title: 'القهوة', scenes: [
    { narration: 'القهوة بتصحيك الصبح', keywords: ['coffee morning'], visual: 'Coffee cup by a window' },
    { narration: 'بس متكترش منها', keywords: ['coffee beans', 'barista'] },
    { narration: 'اشرب مية كتير', keywords: ['water glass'], title: 'نصيحة' },
  ],
});

interface Calls { text: number; voice: string[]; search: string[]; imports: number; images: number; commits: AtomicAction[][] }

function fakeDeps(overrides: Partial<ScriptToVideoDeps> = {}, calls?: Calls): ScriptToVideoDeps {
  const c = calls ?? { text: 0, voice: [], search: [], imports: 0, images: 0, commits: [] };
  let n = 0;
  return {
    fps: FPS,
    caps: { stock: true, image: true, edgeVoice: true },
    sequenceOrder: 1,
    newId: (prefix) => `${prefix}_${++n}`,
    async generateText() { c.text++; return reply; },
    async synthesizeVoice(request) {
      c.voice.push(request.text);
      const words = request.text.split(' ').map((text, i) => ({ text, start: i * 400, end: i * 400 + 350 }));
      const asset: MediaAsset = { id: `voice_${c.voice.length}`, name: request.name, kind: 'audio', src: `/media/uploads/v${c.voice.length}.mp3`, durationInFrames: Math.round(words.length * 0.4 * FPS) + 3 };
      return { asset, words };
    },
    async searchStock(request) {
      c.search.push(request.query);
      return [{ kind: 'video', importUrl: `https://stock/${encodeURIComponent(request.query)}.mp4`, width: 1080, height: 1920, durationSeconds: 10 }];
    },
    async importStock(candidate) {
      c.imports++;
      return { id: `stock_${c.imports}`, name: 'stock', kind: 'video', src: `/media/uploads/stock${c.imports}.mp4`, durationInFrames: 300, width: 1080, height: 1920, sourceFilename: candidate.importUrl.split('/').at(-1) };
    },
    async generateImage(request) {
      c.images++;
      return { id: `img_${c.images}`, name: request.name, kind: 'image', src: `/media/uploads/i${c.images}.jpg`, durationInFrames: 90, width: 1080, height: 1920 };
    },
    backgroundMusic: () => ({ id: 'bgm', name: 'bgm', kind: 'audio', src: '/audio/track-2.mp3', durationInFrames: 600 }),
    commit: (actions) => { c.commits.push(actions); },
    ...overrides,
  };
}

const options = (extra: Partial<ScriptToVideoOptions> = {}): ScriptToVideoOptions => ({
  topic: 'القهوة', durationSeconds: 30, aspect: '9:16', voice: 'ar-EG-SalmaNeural', visualSource: 'auto', ...extra,
});

function newCalls(): Calls { return { text: 0, voice: [], search: [], imports: 0, images: 0, commits: [] }; }

function applyToProject(actions: AtomicAction[]): ProjectDoc {
  const base: ProjectDoc = {
    version: CURRENT_PROJECT_VERSION, activeTimelineId: 'main', assets: [], mediaFolders: [],
    timelines: [{ id: 'main', name: 'main', order: 0, fps: FPS, width: 1920, height: 1080, items: [], selectedId: null }],
  };
  return historyReduce({ past: [], present: base, future: [] }, { type: 'batch', actions, label: 'Script to video' }).present;
}

// ── happy path: stock visuals, TTS words, one commit ───────────────────────
{
  const calls = newCalls();
  const progress: ScriptToVideoProgress[] = [];
  const result = await runScriptToVideo(options(), fakeDeps({}, calls), { onProgress: (p) => progress.push(p) });
  assert.equal(calls.text, 1);
  assert.equal(calls.voice.length, 3, 'one TTS request per scene');
  assert.equal(calls.commits.length, 1, 'assembly is committed exactly once');
  assert.deepEqual(result.visuals, { stock: 3, image: 0, offline: 0 });
  assert.equal(calls.images, 0, 'AI images are not needed when stock succeeds');
  assert.equal(result.voiced, 3);
  assert.equal(result.captionTiming, 'tts');
  assert.deepEqual(result.warnings, []);
  assert.equal(result.name, 'القهوة');
  const stages = progress.map((p) => p.stage);
  assert.deepEqual([...new Set(stages)], ['preflight', 'script', 'voice', 'visuals', 'captions', 'assemble', 'done']);
  assert.ok(progress.every((p, i) => i === 0 || p.fraction >= progress[i - 1]!.fraction), 'progress never goes backwards');
  assert.equal(progress.at(-1)!.fraction, 1);
  assert.deepEqual(progress.filter((p) => p.stage === 'voice').map((p) => p.current), [1, 2, 3]);
  const doc = applyToProject(calls.commits[0]!);
  const tl = doc.timelines.find((t) => t.id === result.timelineId)!;
  assert.equal(doc.activeTimelineId, tl.id);
  assert.equal(tl.items.length, result.itemCount);
  assert.equal(tl.items.filter((item) => item.kind === 'audio' && item.volume === 1).length, 3, 'three voice clips');
  const words = Object.values(tl.tracks ?? {}).find((track) => track?.kind === 'caption')?.captions?.words ?? [];
  assert.equal(words.length, result.captionWordCount);
  assert.equal(words.length, 'القهوة بتصحيك الصبح بس متكترش منها اشرب مية كتير'.split(' ').length);
  assert.ok(new Set(calls.search).size === calls.search.length, 'distinct stock queries');
}

// ── Edge acknowledgement missing: say so before spending anything ──────────
{
  const calls = newCalls();
  await assert.rejects(
    runScriptToVideo(options(), fakeDeps({ caps: { stock: true, image: true, edgeVoice: false } }, calls)),
    (error: unknown) => error instanceof ScriptToVideoError && error.code === 'voice_not_acknowledged',
  );
  assert.equal(calls.text, 0, 'no LLM call before the voice preflight passes');
  assert.equal(calls.commits.length, 0);
}

// ── silent mode: no TTS, estimated captions ───────────────────────────────
{
  const calls = newCalls();
  const result = await runScriptToVideo(options({ voiceover: false, visualSource: 'offline' }), fakeDeps({ caps: { stock: true, image: true, edgeVoice: false } }, calls));
  assert.equal(calls.voice.length, 0);
  assert.equal(result.voiced, 0);
  assert.equal(result.captionTiming, 'estimated');
  assert.deepEqual(result.visuals, { stock: 0, image: 0, offline: 3 });
  assert.equal(calls.search.length, 0, 'offline visual source never searches stock');
  assert.ok(result.warnings.includes('voice_disabled_estimated_timing'));
  const doc = applyToProject(calls.commits[0]!);
  const tl = doc.timelines.find((t) => t.id === result.timelineId)!;
  assert.equal(tl.items.filter((item) => item.kind === 'text').length, 3, 'offline cards carry a title');
  assert.ok(result.captionWordCount > 0);
}

// ── server reports the missing acknowledgement mid-run ─────────────────────
{
  const calls = newCalls();
  await assert.rejects(
    runScriptToVideo(options(), fakeDeps({ async synthesizeVoice() { throw new VoiceNotAcknowledgedError(); } }, calls)),
    (error: unknown) => error instanceof ScriptToVideoError && error.code === 'voice_not_acknowledged',
  );
  assert.equal(calls.commits.length, 0);
}

// ── TTS service failure: finish with estimated timing ──────────────────────
{
  const calls = newCalls();
  let attempts = 0;
  const result = await runScriptToVideo(options(), fakeDeps({
    async synthesizeVoice() { attempts++; throw new Error('edge_failed'); },
  }, calls));
  assert.equal(attempts, 1, 'a broken TTS service is not retried for every scene');
  assert.ok(result.warnings.includes('voice_failed_estimated_timing'));
  assert.equal(result.captionTiming, 'estimated');
  assert.equal(calls.commits.length, 1);
}

// ── LLM unavailable / unparseable ──────────────────────────────────────────
{
  const calls = newCalls();
  const result = await runScriptToVideo(options({ topic: 'أول جملة. تاني جملة. تالت جملة.' }), fakeDeps({ async generateText() { throw new Error('no model'); } }, calls));
  assert.ok(result.warnings.includes('llm_unavailable_used_verbatim'));
  assert.equal(result.plan.scenes.length, 3, 'the topic text itself is narrated');
  let asked = 0;
  const prose = await runScriptToVideo(options(), fakeDeps({ async generateText() { asked++; return 'القهوة حلوة. بس خلي بالك. واشرب مية.'; } }));
  assert.equal(asked, 2, 'one retry asking for JSON only');
  assert.ok(prose.warnings.includes('llm_reply_unparsed_used_text'));
  assert.ok(prose.plan.scenes.length >= 1);
}

// ── pre-written scenes skip the LLM; verbatim mode too ─────────────────────
{
  const calls = newCalls();
  const result = await runScriptToVideo(options({ scenes: [{ narration: 'مشهد واحد', keywords: ['nile'] }, { narration: 'مشهد اتنين', keywords: [] }] }), fakeDeps({}, calls));
  assert.equal(calls.text, 0);
  assert.equal(result.plan.scenes.length, 2);
  assert.deepEqual(result.plan.scenes[1]!.keywords, ['nile']);
  const verbatimCalls = newCalls();
  await runScriptToVideo(options({ scriptMode: 'verbatim', topic: 'جملة. وجملة.' }), fakeDeps({}, verbatimCalls));
  assert.equal(verbatimCalls.text, 0);
}

// ── visual fallbacks: stock miss → AI image → offline once images break ────
{
  const calls = newCalls();
  let imageCalls = 0;
  const result = await runScriptToVideo(options(), fakeDeps({
    async searchStock(request) { calls.search.push(request.query); return request.query.startsWith('coffee morning') ? [{ kind: 'video', importUrl: 'https://stock/a.mp4', durationSeconds: 10 }] : []; },
    async generateImage() { imageCalls++; if (imageCalls === 1) return { id: 'img', name: 'img', kind: 'image', src: '/media/uploads/img.jpg', durationInFrames: 90 }; throw new Error('quota'); },
  }, calls));
  assert.deepEqual(result.visuals, { stock: 1, image: 1, offline: 1 });
  assert.equal(imageCalls, 2, 'a thrown image error disables images for later scenes');
  assert.ok(result.warnings.includes('stock_scene_fallback'));
  assert.ok(result.warnings.includes('image_scene_fallback'));
  const offlineOnly = await runScriptToVideo(options({ visualSource: 'stock' }), fakeDeps({ caps: { stock: false, image: false, edgeVoice: true } }));
  assert.deepEqual(offlineOnly.visuals, { stock: 0, image: 0, offline: 3 });
  assert.ok(offlineOnly.warnings.includes('stock_unavailable'));
  const importFails = await runScriptToVideo(options({ visualSource: 'stock' }), fakeDeps({ async importStock() { return null; } }));
  assert.deepEqual(importFails.visuals, { stock: 0, image: 0, offline: 3 }, 'a failed import falls back to cards');
}

// ── music bed ──────────────────────────────────────────────────────────────
{
  const none = await runScriptToVideo(options(), fakeDeps({ backgroundMusic: () => null }));
  assert.ok(none.warnings.includes('bgm_unavailable'));
  const calls = newCalls();
  const off = await runScriptToVideo(options({ backgroundMusic: false }), fakeDeps({}, calls));
  assert.ok(!off.warnings.includes('bgm_unavailable'));
  const doc = applyToProject(calls.commits[0]!);
  assert.ok(!doc.assets.some((asset) => asset.id === 'bgm'), 'no music when switched off');
}

// ── cancellation: nothing committed ────────────────────────────────────────
{
  const calls = newCalls();
  const controller = new AbortController();
  const pending = runScriptToVideo(options(), fakeDeps({
    async synthesizeVoice(request) {
      calls.voice.push(request.text);
      // The user presses Cancel while the request is in flight; the adapter then rejects.
      controller.abort();
      throw new Error('aborted');
    },
  }, calls), { signal: controller.signal });
  await assert.rejects(pending, (error: unknown) => error instanceof ScriptToVideoError && error.code === 'cancelled');
  assert.equal(calls.commits.length, 0, 'a cancelled run leaves the project untouched');
  const early = new AbortController();
  early.abort();
  await assert.rejects(runScriptToVideo(options(), fakeDeps(), { signal: early.signal }), /cancelled/);
  await assert.rejects(runScriptToVideo(options({ topic: '  ' }), fakeDeps()), (error: unknown) => error instanceof ScriptToVideoError && error.code === 'empty_topic');
}

console.log('script-to-video orchestrator.verify: OK');
