// Fake-CLI checks for the agy (Google Antigravity) image provider:
//   npx tsx server/plugins/image-agy-provider.verify.ts
// A node script stands in for agy.exe (spawned through the provider's command
// seam), emits agy 1.4's real stream-json shape and writes the JPEG into a fake
// brain dir exactly where agy puts it: brain/<conversation_id>/<ImageName>_<ms>.jpg.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AGY_ASPECT_RATIOS, AgyImageError, agyImageArgs, agyImagePrompt, applyAgyStreamLine, callAgyImageProvider,
  imageDimensions, reportedImagePaths, type AgyImageOptions, type AgyRunTranscript,
} from './image-agy-provider.ts';
import { submitAgyImageJob } from './image-agy-job.ts';
import { validateImageRequest } from './image.ts';
import { computeCaps, seedKeystore } from '../keystore.ts';
import {
  ensureAgyImageStatusFresh, registerAgyImageStatusRefresher, resetAgyImageStatusForTest, setAgyImageStatus,
} from '../antigravity/image-status.ts';

const root = await mkdtemp(join(tmpdir(), 'occ-agy-image-verify-'));
const brainDir = join(root, 'brain');
const fakeCli = join(root, 'fake-agy.mjs');
const modeFile = join(root, 'mode.json');
const callsFile = join(root, 'calls.jsonl');

// Minimal JPEG: SOI, one SOF0 frame header (768×1376), EOI — enough for header parsing.
const jpeg = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00,
  0xff, 0xc0, 0x00, 0x11, 0x08, 0x05, 0x60, 0x03, 0x00, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  0xff, 0xd9,
]);
assert.deepEqual(imageDimensions(jpeg), { width: 768, height: 1376 }, 'JPEG SOF dimensions are read');

await writeFile(fakeCli, `
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
const brain = ${JSON.stringify(brainDir)};
const args = process.argv.slice(2);
const state = JSON.parse(readFileSync(${JSON.stringify(modeFile)}, 'utf8'));
const callIndex = existsSync(${JSON.stringify(callsFile)}) ? readFileSync(${JSON.stringify(callsFile)}, 'utf8').trim().split('\\n').filter(Boolean).length : 0;
const prompt = args[args.indexOf('--print') + 1] ?? '';
const refs = [...prompt.matchAll(/ImagePaths: (\\[.*\\])/g)].flatMap((m) => JSON.parse(m[1]));
const started = Date.now();
const record = (extra) => appendFileSync(${JSON.stringify(callsFile)}, JSON.stringify({ args, cwd: process.cwd(), refsExist: refs.map((r) => existsSync(r)), started, ...extra }) + '\\n');
const mode = Array.isArray(state.modes) ? (state.modes[callIndex] ?? state.modes.at(-1)) : state.mode;
const out = (line) => process.stdout.write(JSON.stringify(line) + '\\n');
if (mode === 'auth-fail') { record({ ended: Date.now() }); process.stderr.write('Error: not logged in. Run agy to sign in.\\n'); process.exit(1); }
const conv = randomUUID();
out({ event: 'init', conversation_id: conv, init: { cwd: process.cwd(), tools: ['invoke_subagent'], permission_mode: 'always-proceed' } });
if (mode === 'hang') { record({}); setInterval(() => {}, 1000); }
else {
  const imageName = (prompt.match(/ImageName: "([^"]+)"/) ?? [])[1];
  if (mode === 'ok') {
    const sub = randomUUID();
    out({ event: 'step_update', step_update: { conversation_id: conv, step_index: 2, state: 'DONE', step_type: 'subagent', tool_name: 'invoke_subagent', subagent_info: { subagents: [{ type_name: 'image-generator', conversation_id: sub }] } } });
    mkdirSync(join(brain, conv), { recursive: true });
    writeFileSync(join(brain, conv, imageName + '_' + Date.now() + '.jpg'), Buffer.from(${JSON.stringify(jpeg.toString('base64'))}, 'base64'));
  }
  setTimeout(() => {
    out({ event: 'result', result: { conversation_id: conv, status: 'SUCCESS', response: mode === 'ok' ? '{"path":"x"}' : 'NO_IMAGE_TOOL', duration_seconds: 1 } });
    record({ conv, ended: Date.now() });
  }, Number(state.delayMs ?? 30));
}
`);

const setMode = (state: Record<string, unknown>) => writeFile(modeFile, JSON.stringify(state));
const resetCalls = () => rm(callsFile, { force: true });
const calls = async () => existsSync(callsFile)
  ? (await readFile(callsFile, 'utf8')).trim().split('\n').filter(Boolean).map((line) => JSON.parse(line) as {
    args: string[]; cwd: string; refsExist: boolean[]; started: number; ended?: number; conv?: string;
  })
  : [];
const fakeOptions = (extra: Partial<AgyImageOptions> = {}): AgyImageOptions => ({
  resolveCli: async () => 'fake-agy',
  checkAuth: async () => true,
  command: (_agy, args) => ({ executable: process.execPath, args: [fakeCli, ...args] }),
  brainDir,
  ...extra,
});
const request = { prompt: 'تفاحة حمراء مكتوب تحتها "تفاحة"', aspectRatio: '9:16' as const, referenceFiles: [], count: 1 };
const rejectsWithCode = async (promise: Promise<unknown>, code: string) => {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof AgyImageError, `expected AgyImageError, got ${String(error)}`);
    assert.equal(error.code, code);
    return true;
  });
};

try {
  // ── risk gate: no acknowledgement → refused before any process starts ─────
  await setMode({ mode: 'ok' });
  await rejectsWithCode(callAgyImageProvider(request, fakeOptions()), 'risk_not_acknowledged');
  await assert.rejects(submitAgyImageJob({ prompt: 'x', count: 1, referencePaths: [] }, async () => '/media/uploads/x.jpg'),
    /Terms of service risk not acknowledged for Antigravity/);
  assert.equal((await calls()).length, 0, 'risk gate runs before agy is spawned');
  setAgyImageStatus({ installed: true, loggedIn: true, version: '1.4.10' });
  assert.equal(computeCaps().image, false, 'agy alone does not enable image caps without the risk acknowledgement');

  seedKeystore({ ANTIGRAVITY_RISK_ACK: '1' });
  assert.equal(computeCaps().image, true, 'acknowledged + installed + logged-in agy enables the image capability');
  setAgyImageStatus({ installed: true, loggedIn: false, version: '1.4.10' });
  assert.equal(computeCaps().image, false, 'logged-out agy does not enable image caps');

  // ── CLI missing / not logged in ───────────────────────────────────────────
  await rejectsWithCode(callAgyImageProvider(request, fakeOptions({ resolveCli: async () => null })), 'cli_missing');
  await assert.rejects(callAgyImageProvider(request, fakeOptions({ resolveCli: async () => null })), /not installed/);
  await rejectsWithCode(callAgyImageProvider(request, fakeOptions({ checkAuth: async () => false })), 'not_logged_in');
  await setMode({ mode: 'auth-fail' });
  await rejectsWithCode(callAgyImageProvider(request, fakeOptions()), 'not_logged_in');
  await resetCalls();

  // ── happy path: args, conversation id, artifact pickup + cleanup ──────────
  await setMode({ mode: 'ok' });
  const progress: number[] = [];
  const [image] = await callAgyImageProvider(request, fakeOptions({ onProgress: (p) => progress.push(p.progress) }));
  const [call] = await calls();
  assert.ok(call, 'fake agy was spawned');
  assert.ok(call.args.includes('--print'), 'args include --print');
  assert.equal(call.args[call.args.indexOf('--output-format') + 1], 'stream-json', 'args include --output-format stream-json');
  assert.ok(call.args.includes('--sandbox'), 'args include --sandbox');
  assert.ok(call.args.includes('--dangerously-skip-permissions') && call.args.includes('--disable-slash-commands'));
  assert.equal(call.args[call.args.indexOf('--print-timeout') + 1], '240s');
  const prompt = call.args[call.args.indexOf('--print') + 1]!;
  assert.match(prompt, /TypeName "image-generator"/, 'prompt names the image-generator subagent');
  assert.match(prompt, /AspectRatio: "9:16"/);
  assert.ok(prompt.includes(JSON.stringify(request.prompt)), 'user prompt (Arabic + quotes) is embedded verbatim as JSON');
  assert.ok(call.cwd.includes('openchatcut-agy-image-'), 'agy runs inside a scratch dir');
  assert.ok(!existsSync(call.cwd), 'scratch dir is removed afterwards');
  assert.equal(image?.conversationId, call.conv, 'conversation id parsed from the init event');
  assert.equal(image?.width, 768);
  assert.equal(image?.height, 1376);
  assert.deepEqual(Buffer.from(image!.b64_json, 'base64'), jpeg, 'artifact bytes are returned');
  assert.deepEqual(await readdir(join(brainDir, call.conv!)), [], 'brain artifact is deleted after copying');
  assert.ok(progress.length > 0 && progress.every((value) => value >= 0 && value <= 100));
  await resetCalls();

  // ── edit: references are copied into the scratch dir and passed as ImagePaths ─
  const refFile = join(root, 'ref.jpg');
  await writeFile(refFile, jpeg);
  await callAgyImageProvider({ ...request, referenceFiles: [refFile] }, fakeOptions());
  const [editCall] = await calls();
  const editPrompt = editCall!.args[editCall!.args.indexOf('--print') + 1]!;
  assert.match(editPrompt, /ImagePaths: \[".*reference-1\.jpg"\]/, 'reference copied as reference-1.jpg');
  assert.deepEqual(editCall!.refsExist, [true], 'reference exists inside the scratch dir while agy runs');
  await resetCalls();

  // ── retry once when the first run produced no image ──────────────────────
  await setMode({ modes: ['no-image', 'ok'] });
  const [retried] = await callAgyImageProvider(request, fakeOptions());
  const retryCalls = await calls();
  assert.equal(retryCalls.length, 2, 'one retry after a run without an image');
  assert.match(retryCalls[1]!.args[retryCalls[1]!.args.indexOf('--print') + 1]!, /previous attempt ended without generating an image/);
  assert.equal(retried?.width, 768);
  await resetCalls();

  await setMode({ mode: 'no-image' });
  await rejectsWithCode(callAgyImageProvider(request, fakeOptions()), 'no_image');
  assert.equal((await calls()).length, 2, 'gives up after exactly one retry');
  await resetCalls();

  // ── count runs sequentially; concurrent requests are serialized ──────────
  await setMode({ mode: 'ok', delayMs: 250 });
  const [first, second] = await Promise.all([
    callAgyImageProvider({ ...request, count: 2 }, fakeOptions()),
    callAgyImageProvider(request, fakeOptions()),
  ]);
  assert.equal(first.length, 2);
  assert.equal(second.length, 1);
  const serial = (await calls()).sort((a, b) => a.started - b.started);
  assert.equal(serial.length, 3);
  for (let index = 1; index < serial.length; index += 1) {
    assert.ok(serial[index]!.started >= serial[index - 1]!.ended!, 'agy image runs never overlap (concurrency 1)');
  }
  await resetCalls();

  // ── timeout and cancel kill the process with clear codes ─────────────────
  await setMode({ mode: 'hang' });
  await rejectsWithCode(callAgyImageProvider(request, fakeOptions({ runTimeoutMs: 400 })), 'timeout');
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 300);
  await rejectsWithCode(callAgyImageProvider(request, fakeOptions({ signal: controller.signal })), 'cancelled');
  await resetCalls();

  // ── request validation through /generate/image ───────────────────────────
  assert.throws(() => validateImageRequest({ model: 'agy', prompt: 'x', aspectRatio: '21:9' }), /agy does not support aspect ratio 21:9/);
  assert.throws(() => validateImageRequest({ model: 'agy', prompt: 'x', aspectRatio: '4:5' }), /agy does not support aspect ratio 4:5/);
  assert.throws(() => validateImageRequest({ model: 'agy', prompt: 'x', width: 1024, height: 1024 }), /width\/height are not supported by agy/);
  assert.throws(() => validateImageRequest({ model: 'agy', prompt: 'x', count: 5 }), /at most 4 images/);
  assert.throws(() => validateImageRequest({ model: 'agy', prompt: 'x', quality: 'high' }), /GPT Image options are not supported by agy/);
  assert.throws(() => validateImageRequest({ model: 'agy', prompt: 'x', imageSize: '4K' }), /does not support imageSize/);
  for (const aspectRatio of AGY_ASPECT_RATIOS) {
    assert.equal(validateImageRequest({ model: 'agy', prompt: 'x', aspectRatio }).aspectRatio, aspectRatio);
  }
  assert.equal(validateImageRequest({ model: 'agy', prompt: 'x', referencePaths: ['/media/uploads/a.jpg'] }).referencePaths.length, 1);
  await assert.rejects(submitAgyImageJob({ prompt: 'x', aspectRatio: '21:9', count: 1, referencePaths: [] }, async () => ''), /21:9/);

  // ── stream parsing on agy 1.4's real event shape ─────────────────────────
  const transcript: AgyRunTranscript = { conversationId: null, subagentIds: [], invokedImageSubagent: false, resultStatus: null, response: '' };
  applyAgyStreamLine(transcript, { event: 'init', conversation_id: 'conv-1', init: { cwd: 'x' } });
  applyAgyStreamLine(transcript, { event: 'step_update', step_update: { conversation_id: 'conv-1', step_type: 'subagent', subagent_info: { subagents: [{ type_name: 'image-generator', conversation_id: 'sub-1' }] } } });
  applyAgyStreamLine(transcript, { event: 'result', result: { conversation_id: 'conv-1', status: 'SUCCESS', response: '{"path":"C:\\\\x\\\\a.jpg"}' } });
  assert.deepEqual(transcript, { conversationId: 'conv-1', subagentIds: ['sub-1'], invokedImageSubagent: true, resultStatus: 'SUCCESS', response: '{"path":"C:\\\\x\\\\a.jpg"}' });
  assert.ok(reportedImagePaths(transcript.response).includes('C:\\x\\a.jpg'), 'fallback reads the {path} JSON reply');
  assert.ok(agyImageArgs('p', 240_000).includes('--sandbox'));
  assert.match(agyImagePrompt({ prompt: 'p', aspectRatio: '1:1', imageName: 'occ_x', imagePaths: [], strict: false }), /ImageName: "occ_x"/);

  // ── caps right after the risk warning is accepted: the settings route awaits a probe ─
  resetAgyImageStatusForTest();
  let probes = 0;
  registerAgyImageStatusRefresher(async () => { probes += 1; return { installed: true, loggedIn: true, version: '1.4.10' }; });
  assert.equal((await ensureAgyImageStatusFresh(2000)).loggedIn, true, 'a never-filled cache is probed before answering');
  assert.equal(computeCaps().image, true, 'caps include agy immediately after the probe');
  await ensureAgyImageStatusFresh(2000);
  assert.equal(probes, 1, 'a fresh cache is not probed again');
  resetAgyImageStatusForTest();
  registerAgyImageStatusRefresher(() => new Promise(() => undefined));
  const started = Date.now();
  assert.equal((await ensureAgyImageStatusFresh(150)).loggedIn, false, 'a hung probe falls back to the cache');
  assert.ok(Date.now() - started < 2000, 'the probe wait is bounded');
  resetAgyImageStatusForTest();
} finally {
  await rm(root, { recursive: true, force: true });
}
console.log('image-agy-provider.verify: risk gate, CLI/login errors, args, conversation id, artifact pickup, retry, serialization, timeout/cancel, validation OK');
