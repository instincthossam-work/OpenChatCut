// Free Microsoft Edge "Read Aloud" TTS through the MIT `msedge-tts` client.
// The endpoint is unofficial (grey ToS), so nothing here opens a connection
// until the user ticked the risk warning (EDGE_TTS_RISK_ACK=1) in Settings.
// Word boundaries come back with the audio, so captions need no Whisper pass.
import type { Readable } from 'node:stream';

import { EDGE_DEFAULT_VOICE } from '../../shared/edge-tts-voices.ts';
import type { TranscriptWord } from '../../src/transcript/types.ts';
import { getKey } from '../keystore.ts';
import { outboundHttpAgent } from '../outbound-proxy.ts';

export { EDGE_ARABIC_VOICES, EDGE_DEFAULT_VOICE } from '../../shared/edge-tts-voices.ts';

export const EDGE_RISK_ACK_KEY = 'EDGE_TTS_RISK_ACK';
/** msedge-tts OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3 (string enum value). */
export const EDGE_OUTPUT_FORMAT = 'audio-24khz-48kbitrate-mono-mp3';
export const EDGE_SAMPLE_RATE = 24_000;
export const EDGE_TIMEOUT_MS = 60_000;
export const EDGE_MAX_TEXT_CHARS = 5_000;
/** Edge reports Offset/Duration in 100-nanosecond ticks. */
const TICKS_PER_MS = 10_000;
const VOICE_PATTERN = /^[a-z]{2,3}-[A-Z]{2,4}(?:-[A-Za-z]+)?-[A-Za-z]+Neural$/;

export type EdgeTtsErrorCode = 'risk_not_acknowledged' | 'invalid_request' | 'no_audio' | 'timeout' | 'edge_failed';

export class EdgeTtsError extends Error {
  readonly code: EdgeTtsErrorCode;
  constructor(code: EdgeTtsErrorCode, message: string) {
    super(message);
    this.name = 'EdgeTtsError';
    this.code = code;
  }
}

/** The subset of `MsEdgeTTS` this provider drives; verify swaps in a fake. */
export interface EdgeTtsClient {
  setMetadata(voice: string, outputFormat: string, options: { wordBoundaryEnabled: boolean }): Promise<void>;
  rawToStream(ssml: string): { audioStream: Readable; metadataStream: Readable | null };
  close(): void;
}
export type EdgeTtsClientFactory = () => Promise<EdgeTtsClient>;

export interface EdgeSynthesisRequest { text: string; voice?: string; speed?: number }
export interface EdgeSynthesisResult { audio: Buffer; words: TranscriptWord[]; voice: string; attempts: number }
export interface EdgeSynthesisDeps { createClient?: EdgeTtsClientFactory; timeoutMs?: number }

/** Refuse before any socket exists: the Edge endpoint is used without an official licence. */
export function assertEdgeRiskAcknowledged(): void {
  if (getKey(EDGE_RISK_ACK_KEY) !== '1') {
    throw new EdgeTtsError('risk_not_acknowledged',
      'Terms of service risk not acknowledged for Edge TTS. Please review and acknowledge in Settings.');
  }
}

export function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/** Request voice → Settings default → ar-EG-SalmaNeural; ids are pattern-checked (they land in SSML). */
export function resolveEdgeVoice(requested: string | undefined): string {
  const voice = (requested ?? '').trim() || getKey('EDGE_TTS_VOICE').trim() || EDGE_DEFAULT_VOICE;
  if (!VOICE_PATTERN.test(voice)) throw new EdgeTtsError('invalid_request', `unsupported Edge TTS voice: ${voice}`);
  return voice;
}

function ratePercent(speed: number | undefined): string {
  const percent = Math.round(((speed ?? 1) - 1) * 100);
  return `${percent >= 0 ? '+' : ''}${percent}%`;
}

/** SSML with exactly speak → voice → prosody; the user text is always escaped. */
export function edgeSsml(text: string, voice: string, speed?: number): string {
  const locale = voice.split('-').slice(0, 2).join('-');
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${locale}">`
    + `<voice name="${voice}"><prosody pitch="+0Hz" rate="${ratePercent(speed)}" volume="+0%">`
    + `${escapeXml(text)}</prosody></voice></speak>`;
}

/** Arabic comma "،" is the observed NoAudioReceived trigger; the retry sends ",". */
export function normalizeArabicComma(text: string): string {
  return text.replace(/،/g, ',');
}

interface BoundaryEntry {
  Type?: string;
  Data?: { Offset?: number; Duration?: number; text?: { Text?: string; BoundaryType?: string } };
}

function parseMetadataDocs(raw: string): BoundaryEntry[] {
  // Chunks are normally one JSON document each; tolerate two glued together.
  return raw.split(/(?<=\})\s*(?=\{"Metadata")/).flatMap((doc) => {
    try {
      const parsed = JSON.parse(doc) as { Metadata?: BoundaryEntry[] };
      return Array.isArray(parsed.Metadata) ? parsed.Metadata : [];
    } catch {
      return [];
    }
  });
}

/** Edge `audio.metadata` chunks → caption words in milliseconds (punctuation dropped). */
export function wordBoundariesToWords(chunks: ReadonlyArray<Buffer | string>): TranscriptWord[] {
  const words: TranscriptWord[] = [];
  for (const entry of chunks.flatMap((chunk) => parseMetadataDocs(chunk.toString()))) {
    if (entry.Type !== 'WordBoundary' || !entry.Data) continue;
    const text = entry.Data.text?.Text?.trim() ?? '';
    if (!text || entry.Data.text?.BoundaryType === 'PunctuationBoundary' || !/[\p{L}\p{N}]/u.test(text)) continue;
    const offset = Number(entry.Data.Offset);
    const duration = Number(entry.Data.Duration);
    if (!Number.isFinite(offset) || offset < 0) continue;
    const start = Math.round(offset / TICKS_PER_MS);
    const end = Math.round((offset + (Number.isFinite(duration) && duration > 0 ? duration : 0)) / TICKS_PER_MS);
    words.push({ text, start, end: Math.max(end, start + 1) });
  }
  return words.sort((a, b) => a.start - b.start);
}

async function defaultClient(): Promise<EdgeTtsClient> {
  const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
  const client = new MsEdgeTTS({
    agent: outboundHttpAgent(), connectionTimeoutMs: 15_000, synthesisTimeoutMs: EDGE_TIMEOUT_MS,
  });
  return {
    // EDGE_OUTPUT_FORMAT is the wire value of this enum member; the real client takes the enum.
    setMetadata: (voice, _format, options) => client.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, options),
    rawToStream: (ssml) => client.rawToStream(ssml),
    close: () => client.close(),
  };
}

// One Edge connection at a time: every synthesis waits for the previous one.
let queueTail: Promise<unknown> = Promise.resolve();
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const run = queueTail.then(task, task);
  queueTail = run.catch(() => undefined);
  return run;
}

function collectStreams(client: EdgeTtsClient, ssml: string): Promise<{ audio: Buffer; metadata: Buffer[] }> {
  const { audioStream, metadataStream } = client.rawToStream(ssml);
  const metadata: Buffer[] = [];
  metadataStream?.on('data', (chunk: Buffer | string) => { metadata.push(Buffer.from(chunk)); });
  metadataStream?.on('error', () => undefined);
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    audioStream.on('data', (chunk: Buffer | string) => { parts.push(Buffer.from(chunk)); });
    audioStream.once('error', reject);
    // Metadata frames arrive before turn.end; one tick lets the last ones flush.
    audioStream.once('end', () => { setImmediate(() => resolve({ audio: Buffer.concat(parts), metadata })); });
  });
}

function asEdgeError(error: unknown): EdgeTtsError {
  if (error instanceof EdgeTtsError) return error;
  const message = error instanceof Error ? error.message : String(error);
  if (/no audio|NoAudioReceived/i.test(message)) return new EdgeTtsError('no_audio', `Edge TTS returned no audio: ${message}`);
  return new EdgeTtsError('edge_failed', `Edge TTS failed: ${message}`);
}

async function attempt(createClient: EdgeTtsClientFactory, ssml: string, voice: string, timeoutMs: number) {
  const client = await createClient();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new EdgeTtsError('timeout', `Edge TTS timed out after ${timeoutMs} ms`)), timeoutMs);
  });
  try {
    const work = (async () => {
      await client.setMetadata(voice, EDGE_OUTPUT_FORMAT, { wordBoundaryEnabled: true });
      return collectStreams(client, ssml);
    })();
    work.catch(() => undefined);
    const result = await Promise.race([work, timeout]);
    if (!result.audio.length) throw new EdgeTtsError('no_audio', 'Edge TTS returned no audio (NoAudioReceived)');
    return result;
  } catch (error) {
    throw asEdgeError(error);
  } finally {
    clearTimeout(timer);
    client.close();
  }
}

/** Gate → serialize → synthesize; one retry with "،" → "," when Edge sends no audio. */
export async function synthesizeEdgeSpeech(
  request: EdgeSynthesisRequest,
  deps: EdgeSynthesisDeps = {},
): Promise<EdgeSynthesisResult> {
  assertEdgeRiskAcknowledged();
  const text = request.text.trim();
  if (!text) throw new EdgeTtsError('invalid_request', 'text is required');
  if (text.length > EDGE_MAX_TEXT_CHARS) {
    throw new EdgeTtsError('invalid_request', `Edge TTS text must be at most ${EDGE_MAX_TEXT_CHARS} characters`);
  }
  const voice = resolveEdgeVoice(request.voice);
  const createClient = deps.createClient ?? defaultClient;
  const timeoutMs = deps.timeoutMs ?? EDGE_TIMEOUT_MS;
  return serialized(async () => {
    let attempts = 1;
    let result: { audio: Buffer; metadata: Buffer[] };
    try {
      result = await attempt(createClient, edgeSsml(text, voice, request.speed), voice, timeoutMs);
    } catch (error) {
      if (!(error instanceof EdgeTtsError) || error.code !== 'no_audio') throw error;
      attempts = 2;
      result = await attempt(createClient, edgeSsml(normalizeArabicComma(text), voice, request.speed), voice, timeoutMs);
    }
    return { audio: result.audio, words: wordBoundariesToWords(result.metadata), voice, attempts };
  });
}
