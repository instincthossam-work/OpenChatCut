// Script → Video wizard markup: fields, capability gating, the Edge-ack notice
// with its Settings link, run progress/outcome, and the editor entry points.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ScriptToVideoPreflight } from './browserDeps';
import type { ScriptToVideoRunHandle, ScriptToVideoRunState } from './useScriptToVideoRun';

const { ScriptToVideoDialog } = await import(new URL('./ScriptToVideoDialog.tsx', import.meta.url).href);

const handle = (state: ScriptToVideoRunState): ScriptToVideoRunHandle => ({
  state, start: async () => {}, cancel: () => {}, reset: () => {},
});
const ready: ScriptToVideoPreflight = { caps: { stock: true, image: false, edgeVoice: true } };
const render = (state: ScriptToVideoRunState, preflight: ScriptToVideoPreflight = ready, topic = '') =>
  renderToStaticMarkup(<ScriptToVideoDialog run={handle(state)} onClose={() => {}} preflight={preflight} initialTopic={topic} />);

const idle = render({ phase: 'idle' });
assert.match(idle, /aria-label="从主题生成视频"/);
for (const label of ['主题', '时长', '画幅', '配音音色', '画面来源', '字幕样式', '背景音乐（低音量）']) {
  assert.ok(idle.includes(label), `field: ${label}`);
}
assert.match(idle, /<option value="9:16"[^>]*selected=""/, '9:16 is the default aspect');
assert.match(idle, /<option value="60" selected="">约 60 秒<\/option>/);
assert.match(idle, /<option value="ar-EG-SalmaNeural" selected="">ar-EG-SalmaNeural · 女声<\/option>/);
assert.match(idle, /<option value="ai-image" disabled="">AI 生成图片 （未配置）<\/option>/, 'unavailable visual sources are disabled');
assert.match(idle, /<option value="stock">素材库视频<\/option>/);
assert.match(idle, /كاريوكي/, 'Arabic caption presets are offered by their Arabic names');
assert.match(idle, /class="cc-genimg-primary" disabled=""/, 'no topic → cannot submit');
assert.doesNotMatch(idle, /打开 Edge TTS 设置/);

assert.doesNotMatch(render({ phase: 'idle' }, ready, 'القهوة'), /class="cc-genimg-primary" disabled=""/, 'topic + ready preflight → can submit');

const noAck = render({ phase: 'idle' }, { caps: { stock: false, image: false, edgeVoice: false } }, 'القهوة');
assert.match(noAck, /role="alert"/);
assert.match(noAck, /需要先在设置中确认风险提示/);
assert.match(noAck, /打开 Edge TTS 设置/, 'missing acknowledgement links to Settings');
assert.match(noAck, /不使用配音继续/);
assert.match(noAck, /class="cc-genimg-primary" disabled=""/, 'blocked until acknowledged or silent mode is chosen');

const running = render({ phase: 'running', startedAt: Date.now(), progress: { stage: 'voice', fraction: 0.3, current: 2, total: 6 } }, ready, 'القهوة');
assert.match(running, /正在生成配音（第 2\/6 段）…/);
assert.match(running, /width:30%/);
assert.match(running, /取消生成/, 'Cancel replaces the submit button while running');

const done = render({ phase: 'done', elapsedMs: 1000, result: {
  timelineId: 'tl', name: 'القهوة', plan: { title: 'القهوة', scenes: [{ narration: 'a', keywords: [] }] }, durationSeconds: 31.5,
  visuals: { stock: 1, image: 0, offline: 0 }, voiced: 1, captionTiming: 'tts', captionWordCount: 1, itemCount: 3,
  warnings: ['bgm_unavailable'],
} }, ready, 'القهوة');
// The sequence name and the seconds are wrapped in zero-width isolate marks so
// they keep their order inside an Arabic sentence. The marks are invisible, so
// the visible text is compared with them removed.
const visible = (html: string) => html.replace(/[\u2066\u2067\u2068\u2069]/g, '');
assert.match(visible(done), /已在新序列「القهوة」中生成 1 个场景（31.5 秒）。/);
assert.match(done, /没有可用的背景音乐。/);

const failed = render({ phase: 'error', code: 'voice_not_acknowledged', message: 'x' }, ready, 'القهوة');
assert.match(failed, /尚未确认 Edge TTS 风险提示/);
assert.match(failed, /打开 Edge TTS 设置/);

const toolbar = await readFile(new URL('../media/MediaPoolToolbar.tsx', import.meta.url), 'utf8');
assert.match(toolbar, /data-tip=\{t\('从主题生成视频'\)\} onClick=\{\(\) => requestScriptToVideo\(\)\}/, 'media toolbar opens the wizard');
assert.match(toolbar, /requestScriptToVideo\(\)\)\}><Icon name="film" size=\{15\} \/>\{t\('从主题生成视频…'\)\}/, 'actions menu entry');
const workspace = await readFile(new URL('../editor/EditorWorkspaceView.tsx', import.meta.url), 'utf8');
assert.match(workspace, /<ScriptToVideoHost ctx=\{props\.chatPanel\.ctx\} \/>/, 'the editor mounts the wizard host');

console.log('ScriptToVideoDialog.verify: OK');
