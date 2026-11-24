// create_video_from_topic: registry, policy, routing, timeout, arg defaults,
// and the executor contract (progress notes, result shape, Edge-ack error).
import assert from 'node:assert/strict';
import { AGENT_TOOL_TIMEOUTS } from '../api-attempt';
import type { AgentContext } from '../context';
import { assertValidAgentToolSchemas, policyForTool } from '../execution-policy';
import { routedToolNames } from '../tool-routing';
import { TOOL_SCHEMAS } from '../tools';
import type { MediaAsset } from '../../editor/types';
import type { ScriptToVideoDeps } from '../../script-to-video/orchestrator';
import { execCreateVideoFromTopic, scriptToVideoOptionsFromArgs } from './script-to-video-tools';

const schema = TOOL_SCHEMAS.find((tool) => tool.name === 'create_video_from_topic');
assert.ok(schema, 'tool is registered in the catalog');
assertValidAgentToolSchemas([schema]);
assert.deepEqual(schema.input_schema.required, ['topic']);
assert.equal(policyForTool('create_video_from_topic').effect, 'irreversible_external', 'never replayed automatically');
assert.ok(AGENT_TOOL_TIMEOUTS.tools.create_video_from_topicMs >= 600_000, 'long-running tool gets its own timeout');
assert.equal(AGENT_TOOL_TIMEOUTS.toolMs, 30_000, 'the default tool timeout is unchanged');
for (const request of ['اعمل فيديو عن فوائد القهوة', 'make a faceless video about coffee', '帮我一键成片']) {
  assert.ok(routedToolNames(request, false).has('create_video_from_topic'), `routed: ${request}`);
}

const defaults = scriptToVideoOptionsFromArgs({ topic: '  القهوة ', voice: 'not a voice', aspect: '4:3', visualSource: 'x', captionStyle: 'plain' });
assert.deepEqual(defaults, {
  topic: 'القهوة', durationSeconds: 60, aspect: '9:16', voice: 'ar-EG-SalmaNeural', visualSource: 'auto',
  scriptMode: 'generate', captionTemplate: 'ar-karaoke', backgroundMusic: true, voiceover: true,
});
const explicit = scriptToVideoOptionsFromArgs({
  topic: 't', durationSeconds: 500, aspect: '1:1', voice: 'ar-EG-ShakirNeural', visualSource: 'offline', scriptMode: 'verbatim',
  captionStyle: 'ar-reels-pop', backgroundMusic: false, voiceover: false, speed: 1.2, name: 'n', sceneCount: 3,
  scenes: [{ narration: 'مشهد', keywords: ['nile', 3], title: ' عنوان ' }, { narration: '' }, 'junk'],
});
assert.equal(explicit.durationSeconds, 180);
assert.equal(explicit.voice, 'ar-EG-ShakirNeural');
assert.equal(explicit.captionTemplate, 'ar-reels-pop');
assert.deepEqual(explicit.scenes, [{ narration: 'مشهد', keywords: ['nile'], title: 'عنوان' }]);

const committed: unknown[] = [];
const notes: string[] = [];
const ctx = {
  commands: { batch: (actions: unknown[]) => committed.push(actions) },
  getState: () => ({ fps: 30, width: 1920, height: 1080, items: [], selectedId: null }),
  getDoc: () => ({ assets: [], mediaFolders: [], timelines: [], activeTimelineId: 'main' }),
  templates: [],
  onToolProgress: (note: string) => notes.push(note),
} as unknown as AgentContext;

const fakeDeps = (edgeVoice: boolean): ScriptToVideoDeps => ({
  fps: 30, caps: { stock: false, image: false, edgeVoice }, sequenceOrder: 1,
  async generateText() { return '{"title":"قهوة","scenes":[{"narration":"القهوة حلوة","keywords":["coffee"]},{"narration":"بس بالراحة","keywords":["cup"]}]}'; },
  async synthesizeVoice(request) {
    const asset: MediaAsset = { id: request.name, name: request.name, kind: 'audio', src: '/media/uploads/a.mp3', durationInFrames: 45 };
    return { asset, words: [{ text: 'x', start: 0, end: 500 }] };
  },
  async searchStock() { return []; },
  async importStock() { return null; },
  async generateImage() { return null; },
  commit: (actions, label) => ctx.commands.batch(actions, label),
});

const ok = await execCreateVideoFromTopic({ topic: 'القهوة', durationSeconds: 30 }, ctx, {
  preflight: async () => ({ caps: { stock: false, image: false, edgeVoice: true } }),
  createDeps: () => fakeDeps(true),
}) as Record<string, unknown>;
assert.equal(ok.ok, true);
assert.equal(ok.addedTo, 'new-sequence');
assert.equal(ok.scenes, 2);
assert.deepEqual(ok.visuals, { stock: 0, image: 0, offline: 2 });
assert.equal(ok.captionTiming, 'tts');
assert.equal(committed.length, 1, 'one batch reaches the editor commands');
assert.ok(notes.some((note) => note.includes('voice 1/2')), 'progress is streamed to the chat run status');
assert.ok(Array.isArray(ok.script) && (ok.script as unknown[]).length === 2);

const blocked = await execCreateVideoFromTopic({ topic: 'القهوة' }, ctx, {
  preflight: async () => ({ caps: { stock: false, image: false, edgeVoice: false } }),
  createDeps: () => fakeDeps(false),
}) as Record<string, unknown>;
assert.equal(blocked.code, 'voice_not_acknowledged');
assert.equal(blocked.settingsRoute, 'voice/edge');
assert.match(String(blocked.hint), /voiceover=false/);
assert.equal(committed.length, 1, 'nothing is committed when the acknowledgement is missing');
assert.deepEqual(await execCreateVideoFromTopic({ topic: ' ' }, ctx), { error: 'topic is required', code: 'empty_topic' });

console.log('script-to-video-tools.verify: OK');
