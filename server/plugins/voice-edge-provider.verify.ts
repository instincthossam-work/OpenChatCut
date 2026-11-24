// voice-edge-provider.verify.ts — Edge TTS provider with a fake msedge-tts client (no network):
// risk gate before any connection, SSML shape + escaping, WordBoundary → ms, no-audio retry,
// one connection at a time, timeout, and the route's 400 risk_not_acknowledged.
//   npx tsx server/plugins/voice-edge-provider.verify.ts
import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';

import { KEY_NAMES, seedKeystore } from '../keystore.ts';
import {
  EDGE_DEFAULT_VOICE, EDGE_OUTPUT_FORMAT, EdgeTtsError, edgeSsml, escapeXml, normalizeArabicComma,
  synthesizeEdgeSpeech, wordBoundariesToWords, type EdgeTtsClient, type EdgeTtsClientFactory,
} from './voice-edge-provider.ts';
import { voiceGenerationPlugin, validateVoiceRequest } from './voice.ts';
import type { VoiceOptions } from './voice-types.ts';

const isolatedSeed = Object.fromEntries(KEY_NAMES.map((name) => [name, '']));
const TICKS = 10_000; // 100 ns ticks per ms

function boundary(text: string, offsetMs: number, durationMs: number, boundaryType = 'WordBoundary') {
  return { Metadata: [{ Type: 'WordBoundary', Data: {
    Offset: offsetMs * TICKS, Duration: durationMs * TICKS,
    text: { Text: text, Length: text.length, BoundaryType: boundaryType },
  } }] };
}

interface Script { audio?: Buffer[]; metadata?: object[]; error?: string; hang?: boolean }
interface FakeLog { created: number; closed: number; active: number; maxActive: number; ssml: string[]; metadata: unknown[] }

function fakeClients(scripts: Script[]): { factory: EdgeTtsClientFactory; log: FakeLog } {
  const log: FakeLog = { created: 0, closed: 0, active: 0, maxActive: 0, ssml: [], metadata: [] };
  const factory: EdgeTtsClientFactory = async () => {
    const script = scripts[Math.min(log.created, scripts.length - 1)]!;
    log.created += 1;
    let open = false;
    const client: EdgeTtsClient = {
      async setMetadata(voice, outputFormat, options) {
        open = true;
        log.active += 1;
        log.maxActive = Math.max(log.maxActive, log.active);
        log.metadata.push({ voice, outputFormat, options });
        await new Promise((resolve) => setTimeout(resolve, 5));
      },
      rawToStream(ssml) {
        log.ssml.push(ssml);
        const audioStream = new Readable({ read() {} });
        const metadataStream = new Readable({ read() {} });
        setTimeout(() => {
          for (const doc of script.metadata ?? []) metadataStream.push(Buffer.from(JSON.stringify(doc)));
          if (script.error) { audioStream.destroy(new Error(script.error)); return; }
          for (const chunk of script.audio ?? []) audioStream.push(chunk);
          if (!script.hang) audioStream.push(null);
        }, 5);
        return { audioStream, metadataStream };
      },
      close() {
        log.closed += 1;
        if (open) { open = false; log.active -= 1; }
      },
    };
    return client;
  };
  return { factory, log };
}

const MP3 = Buffer.from([0xff, 0xf3, 0x44, 0xc4, 0x00, 0x01]);
const SENTENCE = 'أهلًا بيكم في القناة';
const SENTENCE_BOUNDARIES = [
  boundary('أهلًا', 100, 450), boundary('بيكم', 587.5, 300), boundary('في', 900, 120), boundary('القناة', 1_037.5, 512.5),
];

// ── 1. gate: without the acknowledgement nothing connects ──
seedKeystore({ ...isolatedSeed, EDGE_TTS_RISK_ACK: '0' });
{
  const { factory, log } = fakeClients([{ audio: [MP3] }]);
  await assert.rejects(synthesizeEdgeSpeech({ text: SENTENCE }, { createClient: factory }),
    (error: unknown) => error instanceof EdgeTtsError && error.code === 'risk_not_acknowledged');
  assert.equal(log.created, 0, 'gate rejects before any client/connection is created');
}

// route: 400 + code risk_not_acknowledged, no network (the real client is never imported)
{
  const handlers = new Map<string, (req: IncomingMessage, res: ServerResponse) => Promise<void>>();
  const plugin = voiceGenerationPlugin({} as VoiceOptions);
  const configure = plugin.configureServer as (server: unknown) => void;
  configure({
    middlewares: { use: (path: string, handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>) => { handlers.set(path, handler); } },
    config: { logger: { error: () => undefined } },
  });
  for (const path of ['/generate/voice', '/generate/voice-preview/edge']) {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({ provider: 'edge', voice: 'ar-EG-SalmaNeural', text: SENTENCE }))]), { method: 'POST' });
    const sent: { status?: number; body?: string } = {};
    const res = { statusCode: 0, setHeader: () => undefined, end(body: string) { sent.status = this.statusCode; sent.body = body; } };
    await handlers.get(path)!(req as unknown as IncomingMessage, res as unknown as ServerResponse);
    assert.equal(sent.status, 400, `${path} refuses without acknowledgement`);
    assert.equal(JSON.parse(sent.body ?? '{}').code, 'risk_not_acknowledged', `${path} reports risk_not_acknowledged`);
  }
}

seedKeystore({ ...isolatedSeed, EDGE_TTS_RISK_ACK: '1' });

// ── 2. SSML: speak/voice/prosody only, text escaped ──
{
  const ssml = edgeSsml('<b>Tom & "Jerry"</b> \'x\'', 'ar-EG-SalmaNeural', 1.2);
  const elements = new Set([...ssml.matchAll(/<([A-Za-z:]+)[\s>]/g)].map((match) => match[1]));
  assert.deepEqual([...elements].sort(), ['prosody', 'speak', 'voice'], 'SSML holds only speak/voice/prosody');
  assert.ok(ssml.includes('&lt;b&gt;Tom &amp; &quot;Jerry&quot;&lt;/b&gt; &apos;x&apos;'), 'text is XML-escaped');
  assert.ok(!ssml.includes('<b>'), 'no raw user markup reaches the SSML');
  assert.ok(ssml.includes('<voice name="ar-EG-SalmaNeural">') && ssml.includes('xml:lang="ar-EG"'));
  assert.ok(ssml.includes('rate="+20%"'), 'speed 1.2 → prosody rate +20%');
  assert.equal(escapeXml('a<b'), 'a&lt;b');
  assert.equal(normalizeArabicComma('أهلًا، بيكم'), 'أهلًا, بيكم');
}

// ── 3. WordBoundary (100 ns) → TranscriptWord ms; punctuation dropped ──
{
  const glued = Buffer.from(JSON.stringify(boundary('في', 900, 120)) + JSON.stringify(boundary('القناة', 1_037.5, 512.5)));
  const words = wordBoundariesToWords([
    Buffer.from(JSON.stringify(SENTENCE_BOUNDARIES[0])), Buffer.from(JSON.stringify(SENTENCE_BOUNDARIES[1])),
    Buffer.from(JSON.stringify(boundary('،', 890, 10, 'PunctuationBoundary'))), glued,
    JSON.stringify({ Metadata: [{ Type: 'SessionEnd', Data: { Offset: 20_000_000 } }] }),
  ]);
  assert.deepEqual(words, [
    { text: 'أهلًا', start: 100, end: 550 }, { text: 'بيكم', start: 588, end: 888 },
    { text: 'في', start: 900, end: 1_020 }, { text: 'القناة', start: 1_038, end: 1_550 },
  ]);
}

// ── 4. full synthesis through the fake client ──
{
  const { factory, log } = fakeClients([{ audio: [MP3.subarray(0, 3), MP3.subarray(3)], metadata: SENTENCE_BOUNDARIES }]);
  const result = await synthesizeEdgeSpeech({ text: SENTENCE }, { createClient: factory });
  assert.deepEqual(result.audio, MP3, 'audio chunks are concatenated');
  assert.equal(result.voice, EDGE_DEFAULT_VOICE, 'default voice is ar-EG-SalmaNeural');
  assert.equal(result.words.length, 4, '4 word timings for the 4-word sentence');
  assert.equal(result.attempts, 1);
  assert.deepEqual(log.metadata[0], { voice: 'ar-EG-SalmaNeural', outputFormat: EDGE_OUTPUT_FORMAT, options: { wordBoundaryEnabled: true } });
  assert.equal(log.closed, 1, 'connection closed after synthesis');
}

// ── 5. retry once on NoAudio with "،" → "," (empty stream and library error) ──
for (const first of [{ audio: [] }, { error: 'No audio data received' }] satisfies Script[]) {
  const { factory, log } = fakeClients([first, { audio: [MP3], metadata: SENTENCE_BOUNDARIES }]);
  const result = await synthesizeEdgeSpeech({ text: 'أهلًا، بيكم في القناة', voice: 'ar-EG-ShakirNeural' }, { createClient: factory });
  assert.equal(result.attempts, 2, 'one retry after no audio');
  assert.ok(log.ssml[0]!.includes('،') && !log.ssml[1]!.includes('،') && log.ssml[1]!.includes('أهلًا, بيكم'), 'retry normalises the Arabic comma');
  assert.equal(log.closed, 2, 'both connections closed');
}
{
  const { factory, log } = fakeClients([{ audio: [] }]);
  await assert.rejects(synthesizeEdgeSpeech({ text: SENTENCE }, { createClient: factory }),
    (error: unknown) => error instanceof EdgeTtsError && error.code === 'no_audio');
  assert.equal(log.created, 2, 'exactly one retry, then a no_audio error');
}
{
  const { factory, log } = fakeClients([{ error: 'Unexpected server response: 403' }]);
  await assert.rejects(synthesizeEdgeSpeech({ text: SENTENCE }, { createClient: factory }),
    (error: unknown) => error instanceof EdgeTtsError && error.code === 'edge_failed');
  assert.equal(log.created, 1, 'other failures are not retried');
}

// ── 6. serialization: concurrent requests never share or overlap connections ──
{
  const { factory, log } = fakeClients([{ audio: [MP3], metadata: SENTENCE_BOUNDARIES }]);
  const results = await Promise.all([1, 2, 3].map(() => synthesizeEdgeSpeech({ text: SENTENCE }, { createClient: factory })));
  assert.equal(results.length, 3);
  assert.equal(log.maxActive, 1, 'one Edge connection at a time');
  assert.equal(log.created, 3);
}

// ── 7. timeout closes the connection; the queue keeps working afterwards ──
{
  const { factory, log } = fakeClients([{ audio: [MP3], hang: true }]);
  await assert.rejects(synthesizeEdgeSpeech({ text: SENTENCE }, { createClient: factory, timeoutMs: 40 }),
    (error: unknown) => error instanceof EdgeTtsError && error.code === 'timeout');
  assert.equal(log.closed, 1, 'timed-out connection is closed');
  const { factory: next } = fakeClients([{ audio: [MP3] }]);
  assert.equal((await synthesizeEdgeSpeech({ text: SENTENCE }, { createClient: next })).audio.length, MP3.length);
}

// ── 8. request validation: voice alias, rejected params, unsafe voice ids never connect ──
{
  const viaAlias = validateVoiceRequest({ provider: 'edge', text: SENTENCE, voice: 'ar-EG-ShakirNeural' });
  assert.equal(viaAlias.voiceId, 'ar-EG-ShakirNeural', '"voice" is an alias of voiceId for edge');
  assert.equal(validateVoiceRequest({ provider: 'edge', text: SENTENCE }).voiceId, '', 'voice may be omitted');
  assert.throws(() => validateVoiceRequest({ provider: 'edge', text: SENTENCE, pitch: 2 }), /Edge TTS only accepts/);
  assert.throws(() => validateVoiceRequest({ provider: 'edge', text: SENTENCE, speed: 3 }), /speed must be between 0.5 and 2/);
  const { factory, log } = fakeClients([{ audio: [MP3] }]);
  await assert.rejects(synthesizeEdgeSpeech({ text: SENTENCE, voice: 'x"><evil/>' }, { createClient: factory }),
    (error: unknown) => error instanceof EdgeTtsError && error.code === 'invalid_request');
  assert.equal(log.created, 0, 'an unsafe voice id is rejected before connecting');
}

console.log('voice-edge-provider.verify: ok (gate, SSML escaping, WordBoundary → ms, NoAudio retry, serialization, timeout)');
