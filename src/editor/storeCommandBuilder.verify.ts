import assert from 'node:assert/strict';
import { CURRENT_PROJECT_VERSION } from '../../shared/project-version';
import { historyReduce } from './reduce';
import { buildCommands } from './storeCommandBuilder';
import type { ProjectDoc } from './types';

function project(kind: 'audio' | 'video'): ProjectDoc {
  return {
    version: CURRENT_PROJECT_VERSION,
    activeTimelineId: 'timeline',
    assets: [],
    mediaFolders: [],
    timelines: [{
      id: 'timeline', name: 'test', order: 0,
      fps: 30, width: 1920, height: 1080, items: [], selectedId: null,
      tracks: { existing: { kind } }, trackOrder: ['existing'],
    }],
  };
}

for (const overwrite of [false, true]) {
  for (const kind of ['audio', 'video'] as const) {
    const initial = project(kind === 'audio' ? 'video' : 'audio');
    let history = { past: [] as ProjectDoc[], present: initial, future: [] as ProjectDoc[] };
    const commands = buildCommands((action) => { history = historyReduce(history, action); }, () => history.present);
    if (kind === 'audio') {
      commands.addAudio({ id: 'sound', name: 'sound', category: 'voice', src: '/media/uploads/sound.mp3', durationInFrames: 30 }, { overwrite });
      assert.equal(history.present.assets.length, 1, 'audio preparation retains its asset');
    } else {
      commands.addMotionGraphic({
        id: 'graphic', name: 'graphic', category: 'test', code: 'return null;', props: {}, fps: 30, propSchema: [], thumb: null,
        width: 1920, height: 1080, durationInFrames: 30,
      }, { overwrite });
    }
    const timeline = history.present.timelines[0];
    assert.equal(timeline.items.length, 1);
    const track = timeline.items[0].track;
    assert.equal(timeline.tracks?.[track]?.kind, kind, 'new clip references a real track');
    assert.deepEqual(timeline.trackOrder?.map((id) => timeline.tracks?.[id]?.kind), ['video', 'audio'],
      'overwrite must use the normal reducer track order');
    assert.equal(history.past.length, 1, 'preparation and placement are one undo step');
    assert.deepEqual(historyReduce(history, { type: 'undo' }).present, initial);
  }
}
console.log('storeCommandBuilder.verify: overwrite and normal placement retain tracks, order, assets, and single-step undo');

// Default text/solid clip names and the text placeholder are stored content,
// so they are created in the UI language (Arabic first), not hardcoded Chinese.
{
  const { setLocale, ensureLocaleDict } = await import('../i18n/locale');
  const run = () => {
    let history = { past: [] as ProjectDoc[], present: project('video'), future: [] as ProjectDoc[] };
    const commands = buildCommands((action) => { history = historyReduce(history, action); }, () => history.present);
    commands.addTextClip();
    commands.addSolidItem();
    commands.addTextClip({ name: 'عنوان حسام', text: 'نص صريح' });
    return history.present.timelines[0].items;
  };
  setLocale('ar');
  await ensureLocaleDict('ar');
  const ar = run();
  assert.equal(ar[0].name, 'النص', 'Arabic default text clip name');
  assert.equal(ar[0].props?.text, 'انقر نقرًا مزدوجًا لتحرير النص', 'Arabic text placeholder');
  assert.equal(ar[1].name, 'موحّد', 'Arabic default solid clip name');
  assert.equal(ar[2].name, 'عنوان حسام', 'explicit name preserved');
  assert.equal(ar[2].props?.text, 'نص صريح', 'explicit text preserved');
  setLocale('en');
  await ensureLocaleDict('en');
  const en = run();
  assert.equal(en[0].name, 'Text', 'English default text clip name');
  assert.equal(en[0].props?.text, 'Double-click to edit text', 'English text placeholder');
  assert.equal(en[1].name, 'Solid', 'English default solid clip name');
  console.log('storeCommandBuilder.verify: default clip names/placeholder follow the UI language');
}
