// Script → Video planner: prompt, JSON repair, scene split, layout math,
// per-scene caption word offsets, capability fallbacks and the one-batch assembly.
import assert from 'node:assert/strict';
import { CURRENT_PROJECT_VERSION } from '../../shared/project-version';
import { historyReduce } from '../editor/reduce';
import { buildCommands } from '../editor/storeCommandBuilder';
import type { MediaAsset, ProjectDoc } from '../editor/types';
import { buildAssemblyActions } from './assemble';
import {
  ASPECT_PRESETS, MIN_STRETCH_RATE, SCENE_TAIL_MS, estimateWordTimings, loopSegments,
  offsetSceneWords, planTimelineLayout, visualSegments,
} from './layout';
import { cleanKeywords, extractJsonCandidate, parseScriptReply, splitIntoScenes, verbatimPlan } from './parse';
import { buildScriptPrompt, estimateSpeechMs, sceneCountFor, targetWordCount } from './prompt';
import { imagePromptFor, offlineColor, offlineTitle, planVisualAttempts, rankStockResults } from './strategy';

// ── prompt + estimates ─────────────────────────────────────────────────────
assert.equal(sceneCountFor(30), 4);
assert.equal(sceneCountFor(60), 6);
assert.equal(sceneCountFor(90), 9);
assert.equal(sceneCountFor(60, 1), 2, 'requested scene count clamps to the minimum');
assert.equal(sceneCountFor(60, 40), 12, 'requested scene count clamps to the maximum');
assert.equal(targetWordCount(60), 138);
const prompt = buildScriptPrompt({ topic: 'ازاي تذاكر صح', durationSeconds: 30, sceneCount: 4 });
assert.match(prompt.system, /Egyptian Arabic/);
assert.match(prompt.system, /ONE JSON object/);
assert.match(prompt.prompt, /exactly 4 scenes/);
assert.match(prompt.prompt, /"keywords"/);
assert.match(prompt.prompt, /ازاي تذاكر صح/);
assert.ok(prompt.maxOutputTokens >= 1200 && prompt.maxOutputTokens <= 8000);
assert.equal(estimateSpeechMs(''), 0);
assert.ok(estimateSpeechMs('كلمة') >= 1200, 'short text has a minimum length');
assert.ok(estimateSpeechMs('واحد اتنين تلاتة اربعة خمسة ستة سبعة تمانية تسعة عشرة') > estimateSpeechMs('واحد اتنين'));
assert.ok(estimateSpeechMs('واحد اتنين تلاتة اربعة خمسة ستة', 2) < estimateSpeechMs('واحد اتنين تلاتة اربعة خمسة ستة', 1));

// ── JSON parsing + repair ──────────────────────────────────────────────────
const clean = parseScriptReply(JSON.stringify({
  title: 'المذاكرة', scenes: [
    { narration: 'أول حاجة لازم تنام كويس', keywords: ['student sleeping', 'bedroom night'], visual: 'A student asleep at a desk', title: 'النوم' },
    { narration: 'تاني حاجة اعمل جدول', keywords: ['study planner'] },
  ],
}), 'fallback');
assert.ok(clean.ok && !clean.repaired);
if (clean.ok) {
  assert.equal(clean.plan.title, 'المذاكرة');
  assert.equal(clean.plan.scenes.length, 2);
  assert.deepEqual(clean.plan.scenes[0]!.keywords, ['student sleeping', 'bedroom night']);
  assert.equal(clean.plan.scenes[0]!.title, 'النوم');
}

const messy = [
  'أكيد! ده السكريبت:',
  '```json',
  '{"title": "قهوة", "scenes": [',
  '  {"narration": "القهوة الصبح\nبتصحيك", "keywords": "coffee cup, morning light,", },',
  '  {"text": "[موسيقى] بس متكترش منها 😅 #قهوة", "search_terms": ["قهوة", "coffee beans"]},',
  ']}',
  '```',
  'بالتوفيق',
].join('\n');
const repaired = parseScriptReply(messy, 'fallback');
assert.ok(repaired.ok && repaired.repaired, 'fenced reply with trailing commas and a raw newline is repaired');
if (repaired.ok) {
  assert.equal(repaired.plan.scenes.length, 2);
  assert.equal(repaired.plan.scenes[0]!.narration, 'القهوة الصبح بتصحيك', 'raw newline inside a string becomes a space');
  assert.deepEqual(repaired.plan.scenes[0]!.keywords, ['coffee cup', 'morning light']);
  assert.equal(repaired.plan.scenes[1]!.narration, 'بس متكترش منها', 'stage directions, emoji and hashtags are stripped');
  assert.deepEqual(repaired.plan.scenes[1]!.keywords, ['coffee beans'], 'Arabic keywords are dropped (stock search needs English)');
}

const truncated = parseScriptReply('{"title":"سفر","scenes":[{"narration":"اول مشهد","keywords":["airport"]},{"narration":"تاني مشهد اتقط', 'fallback');
assert.ok(truncated.ok, 'a reply cut off by the token limit still yields the complete scenes');
if (truncated.ok) {
  assert.equal(truncated.plan.scenes.length, 2);
  assert.equal(truncated.plan.scenes[1]!.narration, 'تاني مشهد اتقط');
  assert.deepEqual(truncated.plan.scenes[1]!.keywords, ['airport'], 'missing keywords borrow from the plan');
}
assert.equal(extractJsonCandidate('{"a":[1,2,'), '{"a":[1,2]}');
const smart = parseScriptReply('{\u201Cscenes\u201D:[{\u201Cnarration\u201D:\u201Cاهلا\u201D}]}', 'عنوان');
assert.ok(smart.ok, 'smart quotes are normalised');
if (smart.ok) {
  assert.equal(smart.plan.title, 'عنوان', 'fallback title when the reply has none');
  assert.deepEqual(smart.plan.scenes[0]!.keywords, ['abstract background']);
}
const bare = parseScriptReply('[{"narration":"واحد"},"اتنين"]', 't');
assert.ok(bare.ok && bare.plan.scenes.length === 2, 'a bare scene array (objects or strings) is accepted');
assert.deepEqual(parseScriptReply('مفيش JSON هنا', 't'), { ok: false, reason: 'no_json' });
assert.deepEqual(parseScriptReply('{"scenes":[]}', 't'), { ok: false, reason: 'no_scenes' });
assert.deepEqual(cleanKeywords(['Cairo Street!', 'cairo street', 'a', 'x'.repeat(80), 'one', 'two', 'three']),
  ['cairo street', 'x'.repeat(60), 'one', 'two']);

// ── scene split (verbatim scripts) ─────────────────────────────────────────
const script = 'الجملة الأولى قصيرة. الجملة التانية أطول شوية من الأولى! هل دي التالتة؟ وده الرابعة.\nوالخامسة في سطر.';
const split = splitIntoScenes(script, 3);
assert.equal(split.length, 3);
assert.equal(split.join(' ').split(/\s+/u).length, script.split(/\s+/u).length, 'every word lands in exactly one scene');
assert.equal(splitIntoScenes('سطر واحد', 4).length, 1, 'never more scenes than words allow');
const unpunctuated = splitIntoScenes(Array.from({ length: 24 }, (_, i) => `كلمة${i}`).join(' '), 4);
assert.equal(unpunctuated.length, 4, 'one long unpunctuated sentence is cut into word chunks');
const verbatim = verbatimPlan('عنوان الفيديو\nالجملة الأولى. والتانية.', 2);
assert.equal(verbatim.title, 'عنوان الفيديو');
assert.ok(verbatim.scenes.every((scene) => scene.keywords.length === 1));

// ── layout math ────────────────────────────────────────────────────────────
assert.deepEqual([ASPECT_PRESETS['9:16'].width, ASPECT_PRESETS['9:16'].height], [1080, 1920]);
assert.deepEqual([ASPECT_PRESETS['16:9'].width, ASPECT_PRESETS['16:9'].height], [1920, 1080]);
assert.deepEqual([ASPECT_PRESETS['1:1'].width, ASPECT_PRESETS['1:1'].height], [1080, 1080]);

assert.deepEqual(visualSegments({ kind: 'video', sourceFrames: 300 }, 10, 90), [{ startFrame: 10, durationInFrames: 90, srcInFrame: 0, playbackRate: 1 }]);
const stretched = visualSegments({ kind: 'video', sourceFrames: 80 }, 0, 100);
assert.equal(stretched.length, 1);
assert.equal(stretched[0]!.playbackRate, 0.8);
assert.ok(stretched[0]!.durationInFrames * stretched[0]!.playbackRate <= 80, 'source span never exceeds the clip');
const looped = visualSegments({ kind: 'video', sourceFrames: 40 }, 0, 100);
assert.ok(40 / 100 < MIN_STRETCH_RATE);
assert.deepEqual(looped.map((s) => [s.startFrame, s.durationInFrames]), [[0, 40], [40, 40], [80, 20]]);
assert.deepEqual(loopSegments(600, 1500).map((s) => s.durationInFrames), [600, 600, 300]);

const fps = 30;
const layout = planTimelineLayout({
  fps, aspect: '9:16', bgmSourceFrames: 100,
  scenes: [
    { narration: 'اهلا بيكم', audio: { durationMs: 2000, words: [{ text: 'اهلا', start: 0, end: 600 }, { text: 'بيكم', start: 650, end: 1900 }] }, visual: { kind: 'image' } },
    { narration: 'تاني مشهد', audio: { durationMs: 3000, words: [{ text: 'تاني', start: 100, end: 700 }, { text: 'مشهد', start: 750, end: 2900 }] }, visual: { kind: 'video', sourceFrames: 30 } },
    { narration: 'من غير صوت خالص', title: 'الخلاصة', visual: { kind: 'solid', color: '#000' }, showTitle: true },
  ],
});
const firstFrames = Math.round(((2000 + SCENE_TAIL_MS) / 1000) * fps);
assert.equal(layout.scenes[0]!.durationInFrames, firstFrames);
assert.equal(layout.scenes[1]!.startFrame, firstFrames);
assert.equal(layout.scenes[0]!.voice?.durationInFrames, 60);
assert.equal(layout.scenes[2]!.voice, undefined, 'no audio → no voice clip');
assert.equal(layout.totalFrames, layout.scenes.reduce((sum, scene) => sum + scene.durationInFrames, 0));
assert.equal(layout.width, 1080);
assert.equal(layout.captionTiming, 'mixed');
const sceneTwoOffset = Math.round((firstFrames / fps) * 1000);
const second = layout.captionWords.filter((word) => word.id?.startsWith('s2v-1-'));
assert.deepEqual(second.map((word) => [word.start, word.end]), [[100 + sceneTwoOffset, 700 + sceneTwoOffset], [750 + sceneTwoOffset, 2900 + sceneTwoOffset]],
  'scene words are shifted by the scene start');
assert.equal(layout.captionWords.filter((word) => word.id?.startsWith('s2v-0-'))[0]!.start, 0);
const third = layout.captionWords.filter((word) => word.id?.startsWith('s2v-2-'));
assert.equal(third.length, 4, 'estimated words for the silent scene');
assert.ok(third[0]!.start >= Math.round((layout.scenes[2]!.startFrame / fps) * 1000));
assert.ok(layout.captionWords.every((word, i, all) => i === 0 || word.start >= all[i - 1]!.start), 'caption words stay time-ordered');
assert.equal(layout.scenes[1]!.visualSegments.length, Math.ceil(layout.scenes[1]!.durationInFrames / 30), 'short stock clip loops');
assert.equal(layout.scenes[2]!.title?.text, 'الخلاصة');
assert.equal(layout.scenes[0]!.title, undefined, 'titles are opt-in for media scenes');
assert.equal(layout.bgmSegments.reduce((sum, seg) => sum + seg.durationInFrames, 0), layout.totalFrames, 'BGM covers the whole video');
assert.deepEqual(offsetSceneWords([{ text: ' ', start: 0, end: 1 }, { text: 'x', start: 5, end: 5 }], 30, 30, 7),
  [{ id: 's2v-7-0', text: 'x', start: 1005, end: 1006 }], 'blank words dropped, zero-length words get 1 ms');
const est = estimateWordTimings('واحد اتنين تلاتة.', 3000);
assert.equal(est.length, 3);
assert.equal(est[2]!.text, 'تلاتة', 'trailing punctuation removed from estimated words');
assert.ok(Math.abs(est[2]!.end - 3000) <= 1);

// ── capability fallbacks ───────────────────────────────────────────────────
assert.deepEqual(planVisualAttempts('auto', { stock: true, image: true }), { attempts: ['stock', 'ai-image', 'offline'], warnings: [] });
assert.deepEqual(planVisualAttempts('auto', { stock: false, image: false }), { attempts: ['offline'], warnings: [] });
assert.deepEqual(planVisualAttempts('stock', { stock: false, image: true }), { attempts: ['offline'], warnings: ['stock_unavailable'] });
assert.deepEqual(planVisualAttempts('ai-image', { stock: true, image: false }), { attempts: ['offline'], warnings: ['image_unavailable'] });
assert.deepEqual(planVisualAttempts('ai-image', { stock: true, image: true }).attempts, ['ai-image', 'offline']);
assert.deepEqual(planVisualAttempts('offline', { stock: true, image: true }).attempts, ['offline']);
assert.notEqual(offlineColor(0), offlineColor(1));
assert.equal(offlineColor(8), offlineColor(0));
assert.equal(offlineTitle({ narration: 'واحد اتنين تلاتة اربعة خمسة ستة سبعة' }), 'واحد اتنين تلاتة اربعة خمسة ستة…');
assert.equal(offlineTitle({ narration: 'x', title: 'عنوان' }), 'عنوان');
const ranked = rankStockResults([
  { kind: 'video', importUrl: 'https://a/land.mp4', width: 1920, height: 1080, durationSeconds: 20 },
  { kind: 'image', importUrl: 'https://a/img.jpg', width: 1080, height: 1920 },
  { kind: 'video', importUrl: 'https://a/short.mp4', width: 1080, height: 1920, durationSeconds: 2 },
  { kind: 'video', importUrl: 'https://a/long.mp4', width: 1080, height: 1920, durationSeconds: 12 },
  { kind: 'video', importUrl: 'https://a/used.mp4', width: 1080, height: 1920, durationSeconds: 30 },
], '9:16', 6, new Set(['https://a/used.mp4']));
assert.deepEqual(ranked.map((r) => r.importUrl), ['https://a/long.mp4', 'https://a/short.mp4', 'https://a/land.mp4']);
assert.match(imagePromptFor({ keywords: ['nile'], visual: 'Felucca on the Nile' }, 'x', '9:16'), /^Felucca on the Nile\. .*vertical 9:16.*no text/);

// ── assembly: one batch, one undo step ─────────────────────────────────────
const base: ProjectDoc = {
  version: CURRENT_PROJECT_VERSION, activeTimelineId: 'main', assets: [], mediaFolders: [],
  timelines: [{ id: 'main', name: 'main', order: 0, fps, width: 1920, height: 1080, items: [], selectedId: null }],
};
let history = { past: [] as ProjectDoc[], present: base, future: [] as ProjectDoc[] };
const commands = buildCommands((action) => { history = historyReduce(history, action); }, () => history.present);
const asset = (id: string, kind: MediaAsset['kind'], durationInFrames: number, extra: Partial<MediaAsset> = {}): MediaAsset => (
  { id, name: id, kind, src: `/media/uploads/${id}`, durationInFrames, ...extra });
let n = 0;
const plan = buildAssemblyActions({
  layout, name: 'سكريبت', order: 1, captionTemplate: 'ar-karaoke', newId: (prefix) => `${prefix}_${++n}`,
  bgmAsset: asset('bgm', 'audio', 100),
  scenes: [
    { voiceAsset: asset('v1', 'audio', 60), visual: { kind: 'image', asset: asset('img', 'image', 90, { width: 1080, height: 1920 }) } },
    { voiceAsset: asset('v2', 'audio', 90), visual: { kind: 'video', asset: asset('clip', 'video', 30, { width: 1920, height: 1080 }) } },
    { visual: { kind: 'solid', color: '#123456' } },
  ],
});
commands.batch(plan.actions, 'Script to video');
assert.equal(history.past.length, 1, 'the whole assembly is ONE history entry');
const doc = history.present;
assert.equal(doc.activeTimelineId, plan.timelineId, 'the new sequence becomes active');
const tl = doc.timelines.find((t) => t.id === plan.timelineId)!;
assert.deepEqual([tl.width, tl.height, tl.fps], [1080, 1920, 30]);
assert.equal(tl.items.length, plan.itemCount, 'every planned clip was accepted by the reducer');
assert.deepEqual(tl.trackOrder, [plan.tracks.captions, plan.tracks.titles, plan.tracks.visuals, plan.tracks.voice, plan.tracks.music]);
assert.equal(tl.tracks?.[plan.tracks.voice]?.role, 'anchor');
assert.equal(tl.tracks?.[plan.tracks.music!]?.role, 'follower');
const visualsOnTrack = tl.items.filter((item) => item.track === plan.tracks.visuals).sort((a, b) => a.startFrame - b.startFrame);
assert.equal(visualsOnTrack[0]!.kind, 'image');
assert.equal(visualsOnTrack[0]!.backgroundFill, undefined, 'matching orientation needs no background fill');
const clip = visualsOnTrack.find((item) => item.kind === 'video')!;
assert.equal(clip.backgroundFill, true, 'landscape clip on a 9:16 canvas gets the blurred fill');
assert.equal(clip.volume, 0, 'stock clip audio is muted under the voiceover');
assert.equal(visualsOnTrack.at(-1)!.kind, 'solid');
assert.equal(visualsOnTrack.at(-1)!.startFrame + visualsOnTrack.at(-1)!.durationInFrames, layout.totalFrames);
const voices = tl.items.filter((item) => item.track === plan.tracks.voice).sort((a, b) => a.startFrame - b.startFrame);
assert.deepEqual(voices.map((item) => [item.src, item.startFrame]), [['/media/uploads/v1', 0], ['/media/uploads/v2', firstFrames]]);
const title = tl.items.find((item) => item.track === plan.tracks.titles)!;
assert.equal(title.kind, 'text');
assert.equal(title.props?.text, 'الخلاصة');
const music = tl.items.filter((item) => item.track === plan.tracks.music);
assert.ok(music.every((item) => item.volume === 0.12));
assert.ok(music[0]!.fadeInFrames! > 0 && music.at(-1)!.fadeOutFrames! > 0);
const captions = tl.tracks?.[plan.tracks.captions]?.captions;
assert.equal(captions?.template, 'ar-karaoke');
assert.equal(captions?.words?.length, layout.captionWords.length);
assert.deepEqual(new Set(doc.assets.map((a) => a.id)), new Set(['img', 'clip', 'v1', 'v2', 'bgm']));
commands.undo();
assert.deepEqual(history.present, base, 'one undo removes the sequence, clips, captions and pool assets');

console.log('script-to-video planner.verify: OK');
